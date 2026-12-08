import { defaultFlowCreds, flowBaseUrl, flowRequest, type FlowCreds } from "./flow.ts";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Credenciales del negocio si configuró las suyas; si no, la cuenta predeterminada de FoodHub.
export async function resolveFlowCredentials(sb: any, organizationId: string): Promise<FlowCreds> {
  const { data, error } = await sb.from("organization_flow_credentials")
    .select("api_key, secret_key, environment")
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) throw error;
  if (data?.api_key && data?.secret_key) {
    return { apiKey: data.api_key, secretKey: data.secret_key, baseUrl: flowBaseUrl(data.environment) };
  }
  return defaultFlowCreds();
}

// Confirma con Flow que el token corresponde a un pago aprobado de este pedido y por el monto correcto.
export async function confirmFlowOrderPayment(sb: any, token: string, orderId: string) {
  const { data: order, error } = await sb.from("orders")
    .select("id, total, organization_id")
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw error;
  if (!order) return { isApproved: false, reason: "order_not_found" };

  const creds = await resolveFlowCredentials(sb, order.organization_id);
  const payment = await flowRequest("payment/getStatus", "GET", { token }, creds);
  const commerceOrder = String(payment.commerceOrder || "");
  const amount = Math.round(Number(payment.amount) || 0);
  const status = Number(payment.status);
  if (!commerceOrder.startsWith(orderId)) return { isApproved: false, reason: "order_mismatch" };
  if (Math.round(Number(order.total) || 0) !== amount) return { isApproved: false, reason: "amount_mismatch" };

  return { isApproved: status === 2, status, commerceOrder, flowOrder: payment.flowOrder ?? null, amount };
}

