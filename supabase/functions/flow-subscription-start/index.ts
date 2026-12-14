import { adminClient, callerId, CORS, FLOW_QA_ORGANIZATION_ID, flowRequest, isFlowQaPlan, json, safeReturnUrl, sha256 } from "../_shared/flow.ts";

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  if (error && typeof error === "object" && "message" in error) {
    const message = String(error.message || "").trim();
    if (message) return message;
  }
  return "No se pudo iniciar el checkout de Flow.";
}

// Flow no permite crear dos clientes con el mismo externalId (501). Si el cliente
// ya existe en Flow pero no quedó guardado localmente, lo recuperamos por externalId.
async function findFlowCustomerByExternalId(externalId: string) {
  for (let start = 0; start < 1000; start += 100) {
    const page = await flowRequest("customer/list", "GET", { start, limit: 100 });
    const customers: Record<string, unknown>[] = Array.isArray(page.data) ? page.data : [];
    const match = customers.find((customer) => String(customer.externalId || "") === externalId);
    if (match?.customerId) return String(match.customerId);
    if (customers.length < 100) break;
  }
  return "";
}

// Evita crear una segunda suscripción sobre un cliente que ya tiene una activa o morosa en Flow.
async function findBlockingFlowSubscription(customerId: string) {
  const result = await flowRequest("customer/getSubscriptions", "GET", { customerId, start: 0, limit: 100 });
  const subscriptions: Record<string, unknown>[] = Array.isArray(result.data) ? result.data : [];
  return subscriptions.find((subscription) => Number(subscription.status) === 1 || Number(subscription.morose) === 1) || null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
  try {
    const sb = adminClient();
    const userId = await callerId(req, sb);
    if (!userId) return json({ error: "Debes iniciar sesión." }, 401);
    const body = await req.json().catch(() => ({}));
    const planId = String(body.planId || "").trim();
    if (!planId) return json({ error: "Selecciona un plan de Flow." }, 400);

    const [{ data: staff, error: staffError }, { data: authData }] = await Promise.all([
      sb.from("staff").select("organization_id, role, is_active, organizations(name)").eq("id", userId).maybeSingle(),
      sb.auth.getUser((req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "")),
    ]);
    if (staffError) throw staffError;
    if (!staff?.organization_id || staff.is_active === false || !["owner", "admin", "manager"].includes(staff.role)) {
      return json({ error: "Solo el dueño o un administrador puede iniciar una suscripción." }, 403);
    }
    const organizationId = staff.organization_id;
    const { data: organization, error: organizationError } = await sb.from("organizations")
      .select("id, name")
      .eq("id", organizationId)
      .maybeSingle();
    if (organizationError) throw organizationError;
    if (!organization) return json({ error: "La organización seleccionada no existe." }, 404);
    const email = authData.user?.email;
    if (!email) return json({ error: "La cuenta no tiene un email válido para Flow." }, 400);

    // Always resolve the plan from Flow. No local plan catalog is used.
    const plan = await flowRequest("plans/get", "GET", { planId });
    if (String(plan.planId) !== planId || Number(plan.status) !== 1) return json({ error: "Ese plan ya no está disponible en Flow." }, 409);
    if (isFlowQaPlan(plan) && organizationId !== FLOW_QA_ORGANIZATION_ID) {
      return json({ error: "Este plan está reservado para las pruebas internas de FoodHub." }, 403);
    }

    const { data: current, error: readError } = await sb.from("organization_subscriptions")
      .select("flow_customer_id, flow_plan_id, flow_registration_token, flow_checkout_url, status, free_access, free_access_starts_at, free_access_ends_at")
      .eq("organization_id", organizationId).maybeSingle();
    if (readError) throw readError;
    if (current?.status === "active") return json({ error: "Esta organización ya tiene una suscripción activa." }, 409);
    if (current?.status === "pending_payment") {
      return json({ error: "El pago anterior todavía está pendiente de confirmación. Verifica su estado antes de iniciar otro intento." }, 409);
    }
    if (
      current?.status === "pending_card" &&
      current.flow_plan_id === planId &&
      current.flow_registration_token &&
      current.flow_checkout_url
    ) {
      return json({
        url: `${current.flow_checkout_url}?token=${encodeURIComponent(String(current.flow_registration_token))}`,
        resumed: true,
      });
    }

    let customerId = current?.flow_customer_id;
    if (!customerId) {
      try {
        const customer = await flowRequest("customer/create", "POST", {
          name: String(organization.name || "FoodHub").slice(0, 80), email, externalId: organizationId,
        });
        customerId = String(customer.customerId || "");
      } catch (createError) {
        if (!/externalId/i.test(errorMessage(createError))) throw createError;
        customerId = await findFlowCustomerByExternalId(organizationId);
      }
      if (!customerId) throw new Error("Flow ya tiene un cliente para esta organización, pero no pudimos recuperarlo. Contacta a soporte.");
    }
    const blocking = await findBlockingFlowSubscription(customerId);
    if (blocking) {
      return json({
        error: Number(blocking.morose) === 1
          ? "Este negocio tiene pagos vencidos en Flow. Regulariza la suscripción antes de contratar un plan nuevo."
          : "Este negocio ya tiene una suscripción activa en Flow. Revisa su estado antes de contratar otro plan.",
      }, 409);
    }

    const redirectUrl = safeReturnUrl(req.headers.get("origin"));
    const { error: saveError } = await sb.from("organization_subscriptions").upsert({
      organization_id: organizationId,
      status: "pending_card",
      // Un alta nueva no es una suscripción retomada.
      resumed_first_charge_at: null,
      flow_customer_id: customerId,
      flow_plan_id: planId,
      flow_plan_name: String(plan.name || ""),
      flow_plan_amount: Math.round(Number(plan.amount) || 0),
      flow_plan_currency: String(plan.currency || "CLP"),
      flow_plan_interval: Number(plan.interval) || null,
      flow_plan_interval_count: Number(plan.interval_count) || 1,
      redirect_url: redirectUrl,
    }, { onConflict: "organization_id" });
    if (saveError) throw saveError;

    const registration = await flowRequest("customer/register", "POST", {
      customerId, url_return: `${Deno.env.get("SUPABASE_URL")?.replace(/\/$/, "")}/functions/v1/flow-subscription-callback`,
    });
    if (!registration.token || !registration.url) throw new Error("Flow no devolvió el enlace para registrar la tarjeta.");
    const { error: tokenError } = await sb.from("organization_subscriptions")
      .update({
        flow_registration_token: String(registration.token),
        flow_registration_token_hash: await sha256(String(registration.token)),
        flow_checkout_url: String(registration.url),
      })
      .eq("organization_id", organizationId);
    if (tokenError) throw tokenError;
    return json({ url: `${registration.url}?token=${encodeURIComponent(String(registration.token))}` });
  } catch (error) {
    console.error("flow-subscription-start failed", error);
    return json({ error: errorMessage(error) }, 400);
  }
});
