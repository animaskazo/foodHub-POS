import { adminClient, CORS, json } from "../_shared/flow.ts";

const TOKEN_RE = /^[0-9a-f]{64}$/;

// Público, protegido por el token del enlace del correo.
// action "info": datos básicos del pedido. action "submit": guarda la reseña con el snapshot del pedido.
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const token = String(body.token || "");
    if (!TOKEN_RE.test(token)) return json({ error: "Enlace no válido." }, 404);

    const sb = adminClient();
    const { data: request } = await sb.from("order_review_requests")
      .select("id, order_id, organization_id")
      .eq("token", token)
      .maybeSingle();
    if (!request) return json({ error: "Enlace no válido." }, 404);

    const [{ data: org }, { data: order }, { data: existing }] = await Promise.all([
      sb.from("organizations").select("name, logo_url").eq("id", request.organization_id).maybeSingle(),
      sb.from("orders").select("*").eq("id", request.order_id).maybeSingle(),
      sb.from("order_reviews").select("id").eq("order_id", request.order_id).maybeSingle(),
    ]);
    if (!order) return json({ error: "Pedido no encontrado." }, 404);

    if (body.action === "info") {
      return json({
        organizationName: org?.name || "",
        logoUrl: org?.logo_url || null,
        orderNumber: order.order_number,
        customerName: order.customer_name || null,
        alreadyReviewed: Boolean(existing),
      });
    }

    if (body.action !== "submit") return json({ error: "Acción no válida." }, 400);
    if (existing) return json({ error: "Ya enviaste una reseña para este pedido." }, 409);

    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return json({ error: "Elige entre 1 y 5 estrellas." }, 400);
    }
    const comment = String(body.comment || "").trim().slice(0, 1000) || null;

    const [{ data: items }, { data: customer }] = await Promise.all([
      sb.from("order_items").select("*").eq("order_id", order.id),
      order.customer_id
        ? sb.from("customers").select("*").eq("id", order.customer_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    const itemIds = (items || []).map((item: { id: string }) => item.id);
    const { data: variants } = itemIds.length
      ? await sb.from("order_item_variants").select("*").in("order_item_id", itemIds)
      : { data: [] };
    const itemsSnapshot = (items || []).map((item: { id: string }) => ({
      ...item,
      variants: (variants || []).filter((variant: { order_item_id: string }) => variant.order_item_id === item.id),
    }));

    const { error: insertError } = await sb.from("order_reviews").insert({
      order_id: order.id,
      organization_id: request.organization_id,
      review_request_id: request.id,
      rating,
      comment,
      order_number: order.order_number,
      customer_id: order.customer_id || null,
      customer_name: customer?.name || order.customer_name || null,
      customer_email: customer?.email || null,
      customer_phone: customer?.phone || order.customer_phone || null,
      order_snapshot: order,
      items: itemsSnapshot,
    });
    if (insertError) {
      if (insertError.code === "23505") return json({ error: "Ya enviaste una reseña para este pedido." }, 409);
      throw insertError;
    }

    await sb.from("order_review_requests")
      .update({ status: "completed", completed_at: new Date().toISOString() })
      .eq("id", request.id);
    return json({ ok: true });
  } catch (error) {
    console.error("order-review failed", error);
    return json({ error: "No se pudo guardar la reseña. Intenta nuevamente." }, 400);
  }
});
