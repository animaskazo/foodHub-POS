import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const { token, returnUrl } = await req.json();
    if (!token || !UUID_RE.test(String(token))) {
      return json({ success: false, error: "Código de mesa inválido" });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") || "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || ""
    );

    // ── Mesa → sucursal → organización ───────────────────────────────────────
    const { data: table } = await supabase
      .from('restaurant_tables')
      .select('id, name, branch_id, branches!inner(organization_id)')
      .eq('qr_token', token)
      .maybeSingle();
    if (!table) return json({ success: false, error: "La mesa no existe" });
    const organizationId = (table as any).branches?.organization_id;

    // ── Pedidos abiertos sin pagos (mismo criterio que get_table_account) ─────
    const { data: openOrders, error: ordersErr } = await supabase
      .from('orders')
      .select('id, total, status, payments(status)')
      .eq('table_id', table.id)
      .eq('order_type', 'table')
      .in('status', ['pending', 'confirmed', 'preparing', 'ready']);
    if (ordersErr) throw ordersErr;

    const hasPaid = (openOrders || []).some((o: any) =>
      (o.payments || []).some((p: any) => ['paid', 'completed'].includes(p.status))
    );
    if (hasPaid) {
      return json({ success: false, error: "Esta cuenta ya tiene pagos registrados. Consulta con el personal." });
    }

    const pending = (openOrders || []).filter((o: any) =>
      !(o.payments || []).some((p: any) => ['paid', 'completed'].includes(p.status))
    );
    const amount = pending.reduce((sum: number, o: any) => sum + Number(o.total || 0), 0);
    if (pending.length === 0 || amount <= 0) {
      return json({ success: false, error: "No hay pedidos pendientes de pago en esta mesa" });
    }

    // ── Registrar el cobro antes de llamar a Klap ────────────────────────────
    const { data: accountPayment, error: insertErr } = await supabase
      .from('table_account_payments')
      .insert({
        table_id: table.id,
        order_ids: pending.map((o: any) => o.id),
        amount,
      })
      .select('id')
      .single();
    if (insertErr || !accountPayment) throw insertErr || new Error("No se pudo registrar el cobro");

    // ── URLs de retorno (mismo criterio que klap-create-payment) ─────────────
    const rawReturnUrl = (returnUrl || "").trim();
    let slug = "";
    let returnOrigin = "";
    try {
      const urlObj = new URL(rawReturnUrl);
      const match = urlObj.pathname.match(/\/order\/([^/?]+)/);
      if (match) slug = match[1];
      if (urlObj.protocol === "https:" && !/localhost|127\.0\.0\.1|\.vercel\.app$/i.test(urlObj.hostname)) {
        returnOrigin = urlObj.origin;
      }
    } catch { /* ignore */ }
    const appBaseUrl = (returnOrigin || Deno.env.get("APP_URL") || "https://food-admin.digital-solutions.work").replace(/\/$/, "");
    const basePath = slug ? `${appBaseUrl}/order/${slug}` : appBaseUrl;
    const validReturnUrl = `${basePath}?mesa=${token}&accountPayment=${accountPayment.id}&payment=klap`;
    const cancelUrl = `${basePath}?mesa=${token}&accountPayment=${accountPayment.id}&status=cancelled`;

    // ── API key de la organización ───────────────────────────────────────────
    let apiKey = Deno.env.get("KLAP_API_KEY") || "mKaTZ4yBm3rVFapqNctziKCvXsjD6fDO";
    if (organizationId) {
      const { data: orgData } = await supabase
        .from('organizations')
        .select('klap_api_key')
        .eq('id', organizationId)
        .single();
      if (orgData?.klap_api_key) apiKey = orgData.klap_api_key;
    }

    // reference_id empieza con el id del cobro: el webhook lo usa para reconocer la cuenta
    const referenceId = `${accountPayment.id}-${Date.now()}`;
    const klapResponse = await fetch("https://api.pasarela.multicaja.cl/payment-gateway/v1/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json", "apikey": apiKey },
      body: JSON.stringify({
        reference_id: referenceId,
        description: `Cuenta mesa ${table.name}`,
        amount: { currency: "CLP", total: Math.round(amount) },
        methods: ["tarjetas"],
        urls: { return_url: validReturnUrl, cancel_url: cancelUrl },
        webhooks: {
          webhook_confirm: "https://fgvhbniauzjvzeuespmf.supabase.co/functions/v1/klap-webhook",
          webhook_reject: "https://fgvhbniauzjvzeuespmf.supabase.co/functions/v1/klap-webhook",
        },
        customs: [{ key: "tarjetas_expiration_minutes", value: "30" }],
      }),
    });

    const responseText = await klapResponse.text();
    let data: any;
    try { data = JSON.parse(responseText); } catch { data = { raw: responseText }; }

    const redirectUrl = data.payment_url || data.url || data.redirect_url;
    if (!klapResponse.ok || !redirectUrl) {
      console.error("[Klap cuenta] Error:", klapResponse.status, responseText);
      await supabase.from('table_account_payments')
        .update({ status: 'failed' })
        .eq('id', accountPayment.id);
      return json({ success: false, error: "Error al crear el pago en Klap", details: data }, 200);
    }

    await supabase.from('table_account_payments')
      .update({ klap_order_id: data.order_id || null })
      .eq('id', accountPayment.id);

    return json({ success: true, redirect_url: redirectUrl, account_payment_id: accountPayment.id, amount: Math.round(amount) });
  } catch (error) {
    console.error("[Klap cuenta] Error interno:", (error as Error).message);
    return json({ success: false, error: (error as Error).message }, 500);
  }
});
