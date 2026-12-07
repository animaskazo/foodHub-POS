import { adminClient, callerId, CORS, flowBaseUrl, flowRequest, json } from "../_shared/flow.ts";

const ENVIRONMENTS = ["sandbox", "production"];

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
      return json({ error: "Solo el dueño o un administrador puede gestionar las credenciales de Flow." }, 403);
    }
    const organizationId = staff.organization_id;
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "status");

    if (action === "status") {
      const { data } = await sb.from("organization_flow_credentials")
        .select("api_key, environment")
        .eq("organization_id", organizationId)
        .maybeSingle();
      return json({
        configured: Boolean(data),
        environment: data?.environment || null,
        apiKeyLast4: data?.api_key ? String(data.api_key).slice(-4) : null,
      });
    }

    if (action === "remove") {
      const { error } = await sb.from("organization_flow_credentials").delete().eq("organization_id", organizationId);
      if (error) throw error;
      return json({ configured: false, environment: null, apiKeyLast4: null });
    }

    if (action === "save") {
      const apiKey = String(body.apiKey || "").trim();
      const secretKey = String(body.secretKey || "").trim();
      const environment = String(body.environment || "sandbox");
      if (!apiKey || !secretKey) return json({ error: "Ingresa la API Key y el Secret Key de Flow." }, 400);
      if (!ENVIRONMENTS.includes(environment)) return json({ error: "Ambiente no válido." }, 400);

      // Validamos con Flow antes de guardar: si las credenciales no sirven, no se guardan.
      try {
        await flowRequest("plans/list", "GET", { start: 0, limit: 1 }, {
          apiKey, secretKey, baseUrl: flowBaseUrl(environment),
        });
      } catch (validationError) {
        console.error("Flow credential validation failed", validationError);
        return json({ error: "Flow rechazó estas credenciales. Revisa la API Key, el Secret Key y el ambiente." }, 400);
      }

      const { error } = await sb.from("organization_flow_credentials").upsert({
        organization_id: organizationId,
        api_key: apiKey,
        secret_key: secretKey,
        environment,
        updated_at: new Date().toISOString(),
      }, { onConflict: "organization_id" });
      if (error) throw error;
      return json({ configured: true, environment, apiKeyLast4: apiKey.slice(-4) });
    }

    return json({ error: "Acción no válida." }, 400);
  } catch (error) {
    console.error("flow-credentials failed", error);
    return json({ error: "No se pudieron guardar las credenciales de Flow." }, 400);
  }
});
