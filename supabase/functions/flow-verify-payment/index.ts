import { adminClient, CORS, json } from "../_shared/flow.ts";
import { confirmFlowOrderPayment, UUID_RE } from "../_shared/flow-payments.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const token = String(body.token || "");
    const orderId = String(body.orderId || "");
    if (!token || token.length > 256 || !UUID_RE.test(orderId)) return json({ error: "Solicitud no válida." }, 400);
    const result = await confirmFlowOrderPayment(adminClient(), token, orderId);
    return json({ isApproved: result.isApproved, reason: result.reason ?? null });
  } catch (error) {
    console.error("flow-verify-payment failed", error);
    return json({ isApproved: false, error: error instanceof Error ? error.message : "No se pudo verificar el pago." }, 200);
  }
});
