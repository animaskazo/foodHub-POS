import { flowRequest } from "./flow.ts";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Consulta el token a Flow y confirma que sea un pago aprobado de este pedido y por el monto correcto.
export async function confirmFlowOrderPayment(sb: any, token: string, orderId: string) {
  const payment = await flowRequest("payment/getStatus", "GET", { token });
  const commerceOrder = String(payment.commerceOrder || "");
  const amount = Math.round(Number(payment.amount) || 0);
  const status = Number(payment.status);
  if (!commerceOrder.startsWith(orderId)) return { isApproved: false, reason: "order_mismatch" };

  const { data: order, error } = await sb.from("orders").select("id, total").eq("id", orderId).maybeSingle();
  if (error) throw error;
  if (!order) return { isApproved: false, reason: "order_not_found" };
  if (Math.round(Number(order.total) || 0) !== amount) return { isApproved: false, reason: "amount_mismatch" };

  return { isApproved: status === 2, status, commerceOrder, flowOrder: payment.flowOrder ?? null, amount };
}
