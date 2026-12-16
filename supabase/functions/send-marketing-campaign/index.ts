import { adminClient, callerId, CORS, json } from "../_shared/flow.ts";
import {
  firstName,
  hasContent,
  isValidEmail,
  MAX_PREHEADER_LENGTH,
  MAX_SUBJECT_LENGTH,
  renderCampaignEmail,
} from "../_shared/marketing-email.js";

// Envía las campañas de email marketing de cada negocio.
// Acciones: test (al correo de quien la arma), start (congela destinatarios y empieza),
// process (sigue con los pendientes), retry (reintenta los fallidos).
// Resend acepta hasta 100 correos por llamada a /emails/batch; cada llamada a process envía
// hasta BATCHES_PER_CALL lotes y el dashboard vuelve a llamar mientras queden pendientes.

const TENANT_DOMAIN = "foodhub.work";
const FROM_EMAIL = "hola@digital-solutions.work";
const BATCH_SIZE = 100;
const BATCHES_PER_CALL = 5;
const MAX_RECIPIENTS = 5000;
const MAX_ATTEMPTS = 3;
const MANAGER_ROLES = ["owner", "admin", "manager"];

type Sb = ReturnType<typeof adminClient>;
type Campaign = Record<string, any>;

class HttpError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const clean = (value: unknown) => String(value ?? "").replace(/[\r\n<>"]/g, " ").replace(/\s+/g, " ").trim();
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function loadCampaign(sb: Sb, userId: string, campaignId: string) {
  if (!campaignId) throw new HttpError("Falta identificar la campaña.", 422);
  const { data: campaign, error } = await sb.from("marketing_campaigns").select("*").eq("id", campaignId).maybeSingle();
  if (error) throw error;
  if (!campaign) throw new HttpError("No encontramos la campaña.", 404);
  const { data: staff } = await sb.from("staff").select("role, is_active")
    .eq("id", userId).eq("organization_id", campaign.organization_id).maybeSingle();
  if (!staff?.is_active || !MANAGER_ROLES.includes(String(staff.role))) {
    throw new HttpError("No tienes permiso para enviar campañas de este negocio.", 403);
  }
  return campaign as Campaign;
}

async function loadBrand(sb: Sb, organizationId: string) {
  const { data: org, error } = await sb.from("organizations")
    .select("name, slug, logo_url, primary_color, address, email").eq("id", organizationId).maybeSingle();
  if (error) throw error;
  if (!org) throw new HttpError("No encontramos el negocio.", 404);
  return {
    name: clean(org.name) || "Tu negocio",
    logoUrl: org.logo_url,
    color: org.primary_color,
    address: clean(org.address),
    storeUrl: org.slug ? `https://${org.slug}.${TENANT_DOMAIN}` : "",
    slug: org.slug as string | null,
    replyTo: isValidEmail(org.email) ? String(org.email).trim() : FROM_EMAIL,
  };
}

function assertReady(campaign: Campaign) {
  const subject = String(campaign.subject || "").trim();
  if (!subject) throw new HttpError("Escribe el asunto antes de enviar.", 422);
  if (subject.length > MAX_SUBJECT_LENGTH) throw new HttpError("El asunto es demasiado largo.", 422);
  if (String(campaign.preheader || "").length > MAX_PREHEADER_LENGTH) throw new HttpError("El texto de vista previa es demasiado largo.", 422);
  if (!hasContent(campaign.content)) throw new HttpError("El correo está vacío. Agrega contenido antes de enviar.", 422);
}

function unsubscribeUrl(brand: Awaited<ReturnType<typeof loadBrand>>, token: string) {
  return brand.slug ? `https://${brand.slug}.${TENANT_DOMAIN}/unsubscribe/${token}` : "";
}

function buildMessage(campaign: Campaign, brand: Awaited<ReturnType<typeof loadBrand>>, to: string, name: string, token: string, isTest = false) {
  const unsubscribe = token ? unsubscribeUrl(brand, token) : "";
  const email = renderCampaignEmail({
    doc: campaign.content,
    subject: campaign.subject,
    preheader: campaign.preheader,
    brand,
    vars: { nombre: firstName(name) },
    unsubscribeUrl: unsubscribe,
    isTest,
  });
  return {
    from: `${brand.name} <${FROM_EMAIL}>`,
    reply_to: brand.replyTo,
    to: [to],
    subject: `${isTest ? "[Prueba] " : ""}${email.subject}`,
    html: email.html,
    text: email.text,
    ...(unsubscribe ? { headers: { "List-Unsubscribe": `<${unsubscribe}>` } } : {}),
  };
}

async function resend(path: string, payload: unknown) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) throw new HttpError("No está configurado el servicio de correo.", 500);
  const response = await fetch(`https://api.resend.com${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result?.message || `Resend respondió ${response.status}.`);
  return result;
}

// Clientes del negocio que pueden recibir la campaña: correo válido, sin baja y sin repetir dirección.
async function resolveRecipients(sb: Sb, campaign: Campaign) {
  const audience = campaign.audience || {};
  const selectedIds = audience.mode === "selected" && Array.isArray(audience.customer_ids)
    ? new Set(audience.customer_ids.map(String))
    : null;
  if (selectedIds && !selectedIds.size) throw new HttpError("Elige al menos un cliente.", 422);

  const rows: Record<string, any>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from("customers")
      .select("id, full_name, email, email_marketing_unsubscribed_at")
      .eq("organization_id", campaign.organization_id)
      .not("email", "is", null)
      .order("created_at", { ascending: true })
      .range(from, from + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }

  const unsubscribed = new Set(rows.filter((row) => row.email_marketing_unsubscribed_at).map((row) => String(row.email).trim().toLowerCase()));
  const seen = new Set<string>();
  const recipients = [];
  for (const row of rows) {
    if (selectedIds && !selectedIds.has(row.id)) continue;
    const email = String(row.email || "").trim().toLowerCase();
    if (!isValidEmail(email) || unsubscribed.has(email) || seen.has(email)) continue;
    seen.add(email);
    recipients.push({
      campaign_id: campaign.id,
      organization_id: campaign.organization_id,
      customer_id: row.id,
      email,
      recipient_name: clean(row.full_name) || null,
    });
  }
  return recipients;
}

async function refreshCounts(sb: Sb, campaignId: string) {
  const count = async (status: string) => {
    const { count: value, error } = await sb.from("marketing_campaign_recipients")
      .select("id", { count: "exact", head: true }).eq("campaign_id", campaignId).eq("status", status);
    if (error) throw error;
    return value || 0;
  };
  const [sent, failed, pending, processing] = await Promise.all([count("sent"), count("failed"), count("pending"), count("processing")]);
  const remaining = pending + processing;
  const status = remaining ? "sending" : failed ? (sent ? "partial_failed" : "failed") : "sent";
  const { data, error } = await sb.from("marketing_campaigns").update({
    status,
    sent_count: sent,
    failed_count: failed,
    sent_at: remaining ? null : new Date().toISOString(),
  }).eq("id", campaignId).select("*").single();
  if (error) throw error;
  return { campaign: data, remaining };
}

async function processBatches(sb: Sb, campaign: Campaign) {
  const brand = await loadBrand(sb, campaign.organization_id);
  // Un lote que quedó tomado por una llamada que se cortó vuelve a la cola después de 10 minutos.
  await sb.from("marketing_campaign_recipients").update({ status: "pending" })
    .eq("campaign_id", campaign.id).eq("status", "processing")
    .lt("updated_at", new Date(Date.now() - 10 * 60 * 1000).toISOString());
  for (let round = 0; round < BATCHES_PER_CALL; round += 1) {
    const { data: candidates, error } = await sb.from("marketing_campaign_recipients")
      .select("id").eq("campaign_id", campaign.id).eq("status", "pending")
      .order("created_at", { ascending: true }).limit(BATCH_SIZE);
    if (error) throw error;
    if (!candidates?.length) break;

    // Reclama el lote: si otra llamada ya lo tomó, no se envía dos veces.
    const { data: claimed, error: claimError } = await sb.from("marketing_campaign_recipients")
      .update({ status: "processing" })
      .in("id", candidates.map((row) => row.id)).eq("status", "pending")
      .select("id, email, recipient_name, unsubscribe_token, attempts");
    if (claimError) throw claimError;
    if (!claimed?.length) break;

    try {
      const result = await resend("/emails/batch", claimed.map((row) => buildMessage(campaign, brand, row.email, row.recipient_name || "", row.unsubscribe_token)));
      const ids: { id?: string }[] = Array.isArray(result?.data) ? result.data : [];
      const now = new Date().toISOString();
      await Promise.all(claimed.map((row, index) => sb.from("marketing_campaign_recipients").update({
        status: "sent",
        attempts: row.attempts + 1,
        provider_message_id: ids[index]?.id || null,
        last_error: null,
        sent_at: now,
      }).eq("id", row.id)));
    } catch (sendError) {
      const message = sendError instanceof Error ? sendError.message.slice(0, 500) : "Error de envío";
      await Promise.all(claimed.map((row) => sb.from("marketing_campaign_recipients").update({
        status: row.attempts + 1 >= MAX_ATTEMPTS ? "failed" : "pending",
        attempts: row.attempts + 1,
        last_error: message,
      }).eq("id", row.id)));
      // Un error de Resend corta esta llamada; el dashboard reintenta en la siguiente.
      break;
    }
    // Resend permite 2 llamadas por segundo.
    await sleep(600);
  }
  return refreshCounts(sb, campaign.id);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
  try {
    const sb = adminClient();
    const userId = await callerId(req, sb);
    if (!userId) return json({ error: "Inicia sesión para enviar campañas." }, 401);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");
    const campaign = await loadCampaign(sb, userId, String(body.campaignId || ""));

    if (action === "test") {
      assertReady(campaign);
      const { data, error } = await sb.auth.admin.getUserById(userId);
      if (error || !data.user?.email) throw new HttpError("Tu cuenta no tiene un correo configurado.", 422);
      const brand = await loadBrand(sb, campaign.organization_id);
      const name = String(data.user.user_metadata?.full_name || "");
      await resend("/emails", buildMessage(campaign, brand, data.user.email, name, "", true));
      return json({ sent: true, recipient: data.user.email });
    }

    if (action === "start") {
      if (campaign.status !== "draft") throw new HttpError("Esta campaña ya se envió.", 409);
      assertReady(campaign);
      const recipients = await resolveRecipients(sb, campaign);
      if (!recipients.length) throw new HttpError("Ninguno de los clientes elegidos tiene un correo válido o todos se dieron de baja.", 422);
      if (recipients.length > MAX_RECIPIENTS) throw new HttpError(`Por ahora una campaña puede llegar a ${MAX_RECIPIENTS} clientes como máximo.`, 422);

      // Bloquea la campaña antes de crear destinatarios: dos clics no generan dos envíos.
      const { data: locked, error: lockError } = await sb.from("marketing_campaigns")
        .update({ status: "sending", recipient_count: recipients.length, sending_started_at: new Date().toISOString() })
        .eq("id", campaign.id).eq("status", "draft").select("*").maybeSingle();
      if (lockError) throw lockError;
      if (!locked) throw new HttpError("Esta campaña ya se está enviando.", 409);

      for (let index = 0; index < recipients.length; index += 500) {
        const { error } = await sb.from("marketing_campaign_recipients").insert(recipients.slice(index, index + 500));
        if (error) {
          await sb.from("marketing_campaign_recipients").delete().eq("campaign_id", campaign.id);
          await sb.from("marketing_campaigns").update({ status: "draft", recipient_count: 0, sending_started_at: null }).eq("id", campaign.id);
          throw error;
        }
      }
      return json(await processBatches(sb, locked));
    }

    if (action === "process") {
      if (campaign.status !== "sending") return json({ campaign, remaining: 0 });
      return json(await processBatches(sb, campaign));
    }

    if (action === "retry") {
      if (!["partial_failed", "failed"].includes(campaign.status)) throw new HttpError("No hay envíos fallidos para reintentar.", 409);
      const { error } = await sb.from("marketing_campaign_recipients")
        .update({ status: "pending", attempts: 0, last_error: null })
        .eq("campaign_id", campaign.id).eq("status", "failed");
      if (error) throw error;
      const { data: reopened, error: reopenError } = await sb.from("marketing_campaigns")
        .update({ status: "sending", sent_at: null }).eq("id", campaign.id).select("*").single();
      if (reopenError) throw reopenError;
      return json(await processBatches(sb, reopened));
    }

    return json({ error: "Acción no reconocida." }, 422);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 400;
    if (!(error instanceof HttpError)) console.error("send-marketing-campaign failed", error);
    return json({ error: error instanceof Error ? error.message : "No se pudo enviar la campaña." }, status);
  }
});
