import { adminClient, callerId, CORS, json } from "../_shared/flow.ts";

// Envía una plantilla de reseña de prueba al correo del administrador que la pide.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
  try {
    const sb = adminClient();
    const userId = await callerId(req, sb);
    if (!userId) return json({ error: "Debes iniciar sesión." }, 401);

    const { data: staff } = await sb.from("staff")
      .select("organization_id, role, is_active")
      .eq("id", userId)
      .maybeSingle();
    if (!staff?.organization_id || staff.is_active === false || !["owner", "admin"].includes(staff.role)) {
      return json({ error: "Solo el dueño o un administrador puede enviar la prueba." }, 403);
    }

    const { data: userData } = await sb.auth.admin.getUserById(userId);
    const email = userData?.user?.email;
    if (!email) return json({ error: "Tu cuenta no tiene un correo asociado." }, 400);

    const { data: org } = await sb.from("organizations")
      .select("name, slug, logo_url")
      .eq("id", staff.organization_id)
      .maybeSingle();

    const response = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
      },
      body: JSON.stringify({
        type: "review_request",
        email,
        data: {
          test: true,
          organization: { name: org?.name, logo_url: org?.logo_url },
          order_number: "PRUEBA",
          customer_name: null,
          review_url: `https://${org?.slug}.foodhub.work`,
        },
      }),
    });
    if (!response.ok) {
      console.error("send-review-test failed", await response.text());
      return json({ error: "No se pudo enviar el correo de prueba. Revisa la configuración de envío de correos." }, 502);
    }
    return json({ ok: true, email });
  } catch (error) {
    console.error("send-review-test failed", error);
    return json({ error: "No se pudo enviar el correo de prueba." }, 400);
  }
});
