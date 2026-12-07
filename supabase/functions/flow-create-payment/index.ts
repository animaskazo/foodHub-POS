import { adminClient, CORS, flowRequest, json } from "../_shared/flow.ts";
import { resolveFlowCredentials, UUID_RE } from "../_shared/flow-payments.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const orderId = String(body.orderId || "");
    const email = String(body.email || "").trim();
    const returnUrl = String(body.returnUrl || "");
    if (!UUID_RE.test(orderId)) return json({ error: "Pedido no válido." }, 400);
    if (!email) return json({ error: "Flow requiere el correo del cliente." }, 400);
    if (!/^https:\/\//.test(returnUrl)) return json({ error: "URL de retorno no válida." }, 400);

    const sb = adminClient();
    const { data: order, error } = await sb.from("orders")
      .select("id, order_number, total, status, organization_id")
      .eq("id", orderId)
      .maybeSingle();
    if (error) throw error;
    if (!order) return json({ error: "Pedido no encontrado." }, 404);

    // El monto sale siempre de la base, nunca del cliente.
    const amount = Math.round(Number(order.total) || 0);
    if (amount <= 0) return json({ error: "El monto del pedido no es válido." }, 400);
    if (amount < 1000) return json({ error: "Flow solo acepta pagos desde $1.000 CLP." }, 400);

    const creds = await resolveFlowCredentials(sb, order.organization_id);
    const commerceOrder = `${order.id}-${Date.now().toString(36).slice(-6)}`;
    const base = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
    const payment = await flowRequest("payment/create", "POST", {
      commerceOrder,
      subject: `Pedido ${order.order_number}`.slice(0, 100),
      currency: "CLP",
      amount,
      email,
      urlConfirmation: `${base}/functions/v1/flow-payment-webhook?orderId=${order.id}`,
      urlReturn: `${base}/functions/v1/flow-payment-return?returnTo=${encodeURIComponent(returnUrl)}`,
    }, creds);
    if (!payment.url || !payment.token) throw new Error("Flow no devolvió la URL de pago.");

    const token = String(payment.token);
    return json({
      token,
      redirect_url: `${String(payment.url)}?token=${encodeURIComponent(token)}`,
    });
  } catch (error) {
    console.error("flow-create-payment failed", error);
    return json({ error: error instanceof Error ? error.message : "No se pudo iniciar el pago con Flow." }, 400);
  }
});
