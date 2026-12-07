import { adminClient, CORS, json } from "../_shared/flow.ts";
import { confirmFlowOrderPayment, UUID_RE } from "../_shared/flow-payments.ts";

// Flow envía el token por POST. El pedido viene en la URL de confirmación.
// Respondemos 200 siempre para que Flow no reintente sin fin; la confirmación real se hace con Flow.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: CORS });
  try {
    const orderId = new URL(req.url).searchParams.get("orderId") || "";
    const form = await req.formData().catch(() => null);
    const token = String(form?.get("token") || "");
    if (!UUID_RE.test(orderId) || !token || token.length > 256) return json({ status: "ignored" }, 200);

    const sb = adminClient();
    const result = await confirmFlowOrderPayment(sb, token, orderId);
    if (result.isApproved) {
      await sb.from("payments").update({ status: "paid", reference_code: token, method: "online_gateway", payment_details: { provider: "flow" } })
        .eq("order_id", orderId).eq("status", "pending");
      await sb.from("orders").update({ status: "confirmed" }).eq("id", orderId).eq("status", "pending");
    }
    return json({ status: "ok" }, 200);
  } catch (error) {
    console.error("flow-payment-webhook failed", error);
    return json({ status: "error" }, 200);
  }
});
