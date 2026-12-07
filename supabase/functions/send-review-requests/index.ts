import { adminClient, CORS, json } from "../_shared/flow.ts";

const TENANT_DOMAIN = "foodhub.work";
const MAX_ATTEMPTS = 3;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Lo llama pg_cron cada 5 minutos. Envía las solicitudes vencidas usando la plantilla review_request de send-email.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const sb = adminClient();
    const { data: due, error } = await sb.from("order_review_requests")
      .select("id, token, order_id, organization_id, attempts")
      .eq("status", "scheduled")
      .lte("scheduled_for", new Date().toISOString())
      .order("scheduled_for", { ascending: true })
      .limit(50);
    if (error) throw error;

    const results = { sent: 0, skipped: 0, failed: 0 };
    for (const request of due || []) {
      const [{ data: order }, { data: org }] = await Promise.all([
        sb.from("orders").select("id, order_number, status, customer_id, customer_name").eq("id", request.order_id).maybeSingle(),
        sb.from("organizations").select("name, slug, logo_url, review_request_enabled").eq("id", request.organization_id).maybeSingle(),
      ]);

      const skip = async (reason: string) => {
        await sb.from("order_review_requests").update({ status: "skipped", skip_reason: reason }).eq("id", request.id);
        results.skipped++;
      };

      if (!order || !org) { await skip("not_found"); continue; }
      if (!org.review_request_enabled) { await skip("disabled"); continue; }
      if (["cancelled", "refunded"].includes(order.status)) { await skip("order_cancelled"); continue; }

      let email = "";
      if (order.customer_id) {
        const { data: customer } = await sb.from("customers").select("email").eq("id", order.customer_id).maybeSingle();
        email = String(customer?.email || "").trim();
      }
      if (!email || !EMAIL_RE.test(email)) { await skip("no_email"); continue; }

      const reviewUrl = `https://${org.slug}.${TENANT_DOMAIN}/review/${request.token}`;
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
            organization: { name: org.name, logo_url: org.logo_url },
            order_number: order.order_number,
            customer_name: order.customer_name,
            review_url: reviewUrl,
          },
        }),
      });

      const attempts = (request.attempts || 0) + 1;
      if (response.ok) {
        await sb.from("order_review_requests").update({
          status: "sent", sent_at: new Date().toISOString(), attempts, last_error: null,
        }).eq("id", request.id);
        results.sent++;
      } else {
        const text = (await response.text()).slice(0, 500);
        await sb.from("order_review_requests").update({
          attempts,
          last_error: text,
          status: attempts >= MAX_ATTEMPTS ? "failed" : "scheduled",
          scheduled_for: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        }).eq("id", request.id);
        results.failed++;
      }
    }
    return json({ ok: true, ...results });
  } catch (error) {
    console.error("send-review-requests failed", error);
    return json({ ok: false }, 500);
  }
});
