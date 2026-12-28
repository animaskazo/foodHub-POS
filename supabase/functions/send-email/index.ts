import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0"
import { emailLine, emailMoney, emailSummary } from '../_shared/emailAmounts.js'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY')

const EMAIL_PREF_DEFAULTS: Record<string, unknown> = {
  sale_notification_channels: ['delivery', 'pickup', 'local'],
  sale_notification_to: null,
  customer_receipt_channels: ['delivery', 'pickup'],
  order_ready_channels: ['delivery', 'pickup'],
  order_on_the_way_channels: ['delivery'],
}

const CHANNEL_PREF_KEY: Record<string, string> = {
  sale_notification: 'sale_notification_channels',
  order_confirmed: 'customer_receipt_channels',
  order_ready: 'order_ready_channels',
  order_on_the_way: 'order_on_the_way_channels',
}

// Misma regla que pos_receipts.order_channel.
function orderChannel(data: Record<string, any>) {
  if (data?.delivery_type === 'delivery') return 'delivery'
  if (data?.delivery_type === 'local' || data?.order_type === 'table') return 'local'
  return 'pickup'
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    let { type, email, data } = await req.json()

    // Preferencias de correo por canal (organizations.settings->'emails').
    // Sin organization_id no se filtra: se envía como antes.
    let overrideRecipient: string | null = null
    const prefKey = CHANNEL_PREF_KEY[type]
    const prefOrgId = data?.organization_id ?? data?.organization?.id
    const prefUrl = Deno.env.get('SUPABASE_URL')
    const prefServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (prefKey && prefOrgId && prefUrl && prefServiceKey) {
      const prefAdmin = createClient(prefUrl, prefServiceKey)
      const { data: prefOrg } = await prefAdmin
        .from('organizations')
        .select('settings')
        .eq('id', prefOrgId)
        .maybeSingle()
      const prefs: Record<string, any> = { ...EMAIL_PREF_DEFAULTS, ...((prefOrg?.settings as any)?.emails || {}) }
      const allowed = Array.isArray(prefs[prefKey]) ? prefs[prefKey] : []
      if (!allowed.includes(orderChannel(data))) {
        return new Response(JSON.stringify({ skipped: true, reason: 'channel_disabled' }), {
          status: 200,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        })
      }
      if (type === 'sale_notification' && typeof prefs.sale_notification_to === 'string' && prefs.sale_notification_to.trim()) {
        overrideRecipient = prefs.sale_notification_to.trim()
      }
    }
    
    // Para el aviso de bienvenida se permite invocar solo con organization_id:
    // se resuelve el email y nombre del dueño más el nombre del negocio.
    if (type === 'welcome' && !email && data?.organization_id) {
      const supabaseUrl = Deno.env.get('SUPABASE_URL')
      const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
      if (supabaseUrl && supabaseServiceKey) {
        const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)

        const { data: orgData } = await supabaseAdmin
          .from('organizations')
          .select('name')
          .eq('id', data.organization_id)
          .maybeSingle()

        const { data: ownerData } = await supabaseAdmin
          .from('staff')
          .select('id, full_name')
          .eq('organization_id', data.organization_id)
          .eq('role', 'owner')
          .limit(1)
          .maybeSingle()

        if (ownerData?.id) {
          const { data: userData } = await supabaseAdmin.auth.admin.getUserById(ownerData.id)
          if (userData?.user?.email) {
            email = userData.user.email
          }
          if (!data.user_name && ownerData.full_name) {
            data.user_name = ownerData.full_name
          }
        }
        if (!data.organization_name && orgData?.name) {
          data.organization_name = orgData.name
        }
      }
    }
    // Always use the administrator's email for business notifications
    if (type === 'sale_notification' && data?.organization?.id) {
      const supabaseUrl = Deno.env.get('SUPABASE_URL')
      const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
      if (supabaseUrl && supabaseServiceKey) {
        const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)
        
        // Find the owner of the organization
        const { data: staffData } = await supabaseAdmin
          .from('staff')
          .select('id')
          .eq('organization_id', data.organization.id)
          .eq('role', 'owner')
          .limit(1)
          .single()
          
        if (staffData?.id) {
          const { data: userData } = await supabaseAdmin.auth.admin.getUserById(staffData.id)
          if (userData?.user?.email) {
            email = userData.user.email
          }
        }
      }
    }

    if (overrideRecipient) {
      email = overrideRecipient
    }

    if (!email) {
      throw new Error('Email is required and could not be resolved')
    }

    if (!RESEND_API_KEY) {
      throw new Error('RESEND_API_KEY is not set')
    }

    let subject = ''
    let html = ''

    const fromEmail = 'hola@digital-solutions.work'

    if (type === 'welcome') {
      const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
      const userName = esc(data.user_name || 'Cliente')
      const orgName = esc(data.organization_name || 'tu negocio')
      const appUrl = String(data.app_url || '').replace(/\/$/, '')
      const link = (path: string) => appUrl ? `${appUrl}${path}` : '#'
      subject = `Bienvenido a FoodHub — ${data.organization_name || 'tu negocio'} ya puede empezar a vender`
      html = `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Bienvenido a FoodHub</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f5;-webkit-font-smoothing:antialiased;">
<table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f5;padding:32px 16px;">
<tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:20px;overflow:hidden;">
<tr><td style="padding:28px 32px 0 32px;text-align:right;">
<p style="margin:0;font-size:14px;font-weight:800;letter-spacing:3px;color:#0a0a0a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">FOODHUB</p>
</td></tr>
<tr><td style="padding:28px 40px 0 40px;text-align:left;">
<h1 style="margin:0 0 12px 0;font-size:30px;font-weight:400;line-height:1.25;color:#0a0a0a;font-family:Georgia,'Times New Roman',serif;">Hola ${userName}, ${orgName} ya puede empezar a vender</h1>
<p style="margin:0;font-size:16px;line-height:1.7;color:#444444;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">Tu punto de venta para el local, tu tienda online y tu delivery, todo en un solo panel. Sin apps extra, sin integraciones complicadas.</p>
</td></tr>
<tr><td style="padding:28px 40px 0 40px;">
<table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f7f7f8;border-radius:14px;">
<tr><td style="padding:20px 22px;">
<p style="margin:0 0 4px 0;font-size:14px;line-height:1.6;color:#111111;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background-color:#059669;margin-right:10px;"></span><strong>Vende en el local</strong> con el POS y recibe pedidos online y por delivery en el mismo lugar.</p>
<p style="margin:12px 0 4px 0;font-size:14px;line-height:1.6;color:#111111;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background-color:#059669;margin-right:10px;"></span><strong>Reparte por zonas</strong> con tarifa por sector y validaci&oacute;n autom&aacute;tica de direcciones.</p>
<p style="margin:12px 0 0 0;font-size:14px;line-height:1.6;color:#111111;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background-color:#059669;margin-right:10px;"></span><strong>Sigue cada venta</strong> en el dashboard y manda pedidos a cocina en tiempo real.</p>
</td></tr>
</table>
</td></tr>
<tr><td style="padding:32px 40px 0 40px;text-align:left;">
<a href="${link('/')}" style="display:inline-block;background-color:#0a0a0a;color:#ffffff;font-size:15px;font-weight:700;padding:15px 38px;border-radius:999px;text-decoration:none;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">Completar mi tienda</a>
</td></tr>
<tr><td style="padding:40px 40px 0 40px;">
<p style="margin:0 0 6px 0;font-size:22px;font-weight:400;color:#0a0a0a;font-family:Georgia,'Times New Roman',serif;">Tus primeros 3 pasos</p>
<p style="margin:0 0 20px 0;font-size:14px;line-height:1.6;color:#666666;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">En este orden tu tienda queda lista para vender.</p>
<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:22px;">
<tr>
<td width="36" valign="top"><div style="background-color:#059669;color:#ffffff;width:28px;height:28px;border-radius:50%;text-align:center;line-height:28px;font-size:14px;font-weight:800;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">1</div></td>
<td valign="top">
<p style="margin:0;font-size:16px;font-weight:700;color:#0a0a0a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">Agrega la informaci&oacute;n de tu negocio</p>
<p style="margin:6px 0 8px 0;font-size:14px;line-height:1.65;color:#666666;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">Sube tu logo y cuenta qu&eacute; vende tu negocio para que tus clientes te reconozcan.</p>
<a href="${link('/settings?tab=general')}" style="font-size:13px;font-weight:700;color:#059669;text-decoration:none;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">Ir a mi informaci&oacute;n</a>
</td>
</tr>
</table>
<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:22px;">
<tr>
<td width="36" valign="top"><div style="background-color:#059669;color:#ffffff;width:28px;height:28px;border-radius:50%;text-align:center;line-height:28px;font-size:14px;font-weight:800;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">2</div></td>
<td valign="top">
<p style="margin:0;font-size:16px;font-weight:700;color:#0a0a0a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">Define tus horarios de atenci&oacute;n</p>
<p style="margin:6px 0 8px 0;font-size:14px;line-height:1.65;color:#666666;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">Indica d&oacute;nde est&aacute;s y cu&aacute;ndo atiendes para recibir pedidos dentro de tu horario.</p>
<a href="${link('/settings?tab=hours')}" style="font-size:13px;font-weight:700;color:#059669;text-decoration:none;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">Definir horarios</a>
</td>
</tr>
</table>
<table width="100%" cellpadding="0" cellspacing="0">
<tr>
<td width="36" valign="top"><div style="background-color:#059669;color:#ffffff;width:28px;height:28px;border-radius:50%;text-align:center;line-height:28px;font-size:14px;font-weight:800;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">3</div></td>
<td valign="top">
<p style="margin:0;font-size:16px;font-weight:700;color:#0a0a0a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">Sube tu primer producto</p>
<p style="margin:6px 0 8px 0;font-size:14px;line-height:1.65;color:#666666;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">Crea el primer plato o producto de tu carta y queda visible para vender de inmediato.</p>
<a href="${link('/products/new?type=physical')}" style="font-size:13px;font-weight:700;color:#059669;text-decoration:none;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">Crear producto</a>
</td>
</tr>
</table>
</td></tr>
<tr><td style="padding:28px 40px 0 40px;">
<table width="100%" cellpadding="0" cellspacing="0" style="background-color:#f7f7f8;border-radius:14px;">
<tr><td style="padding:16px 20px;text-align:center;">
<p style="margin:0;font-size:13px;color:#555555;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">&iquest;Necesitas ayuda para configurar tu tienda? <a href="https://wa.me/56995355996?text=Hola%2C%20me%20registr%C3%A9%20en%20FoodHub%20y%20necesito%20ayuda" style="font-weight:700;color:#0a0a0a;text-decoration:underline;">Escr&iacute;benos por WhatsApp</a></p>
</td></tr>
</table>
</td></tr>
<tr><td style="padding:32px 40px 40px 40px;text-align:center;">
<p style="margin:0;font-size:12px;color:#aaaaaa;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">Impulsado por <strong style="color:#888888;">FoodHub</strong> &middot; POS &amp; Ecommerce</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>
      `
    } else if (type === 'order_on_the_way') {
      // El repartidor propio tomó el pedido y salió a entregarlo.
      const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
      const money = (v: unknown) => `$${Math.round(Number(v) || 0).toLocaleString('es-CL')}`
      const font = "font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;"
      const orgName = esc(data.organization?.name || 'FoodHub')
      const orgLogo = data.organization?.logo_url || null
      const firstName = esc(String(data.customer_name || '').trim().split(/\s+/)[0] || '')
      const driver = esc(String(data.driver_name || '').trim().split(/\s+/)[0] || 'Nuestro repartidor')
      const orderNumber = esc(data.order_number || '')
      const address = esc(data.delivery_address || '')
      const leftAt = data.picked_up_at
        ? new Date(data.picked_up_at).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Santiago' })
        : ''
      const due = Math.round(Number(data.amount_due) || 0)
      subject = `Tu pedido ${data.order_number || ''} va en camino`

      const row = (label: string, value: string, strong = false) => value ? `
                <tr>
                  <td style="padding: 12px 0; border-top: 1px solid #f0f0f0; ${font} font-size: 14px; color: #6e6e73;">${label}</td>
                  <td style="padding: 12px 0; border-top: 1px solid #f0f0f0; ${font} font-size: 14px; color: #111111; text-align: right; ${strong ? 'font-weight: 700;' : 'font-weight: 600;'}">${value}</td>
                </tr>` : ''
      const items = (data.items || []).map((item: any) => `
                <tr>
                  <td style="padding: 6px 0; ${font} font-size: 14px; color: #111111;"><span style="color: #6e6e73;">${Math.round(Number(item.quantity) || 1)} ×</span> ${esc(item.product_name)}</td>
                </tr>`).join('')

      html = `
<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${esc(subject)}</title></head>
<body style="margin: 0; padding: 0; background-color: #f5f5f7;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f7; padding: 24px 12px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width: 480px; background-color: #ffffff; border-radius: 20px; overflow: hidden;">
        <tr>
          <td style="padding: 28px 24px 0 24px; text-align: center;">
            ${orgLogo ? `<img src="${esc(orgLogo)}" alt="${orgName}" width="56" height="56" style="width: 56px; height: 56px; border-radius: 14px; object-fit: cover; display: inline-block;" />`
              : `<p style="margin: 0; ${font} font-size: 15px; font-weight: 700; color: #111111;">${orgName}</p>`}
          </td>
        </tr>
        <tr>
          <td style="padding: 24px 24px 8px 24px; text-align: center;">
            <div style="display: inline-block; width: 64px; height: 64px; line-height: 64px; border-radius: 32px; background-color: #e8f0fe; font-size: 30px;">🛵</div>
            <h1 style="margin: 16px 0 6px 0; ${font} font-size: 26px; line-height: 1.2; font-weight: 700; letter-spacing: -0.5px; color: #000000;">Tu pedido va en camino</h1>
            <p style="margin: 0; ${font} font-size: 15px; line-height: 1.5; color: #3a3a3c;">
              ${firstName ? `Hola ${firstName}, ` : ''}${driver} salió${leftAt ? ` a las ${leftAt}` : ''} con tu pedido <strong style="white-space: nowrap;">${orderNumber}</strong> de ${orgName}. Llegará pronto.
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding: 20px 24px 4px 24px;">
            <table width="100%" cellpadding="0" cellspacing="0">
              ${row('Entrega en', address)}
              ${row('Repartidor', driver)}
              ${row('Total del pedido', money(data.total))}
              ${due > 0 ? row('Por pagar al recibir', money(due), true) : row('Pago', 'Pagado')}
            </table>
          </td>
        </tr>
        ${due > 0 ? `
        <tr>
          <td style="padding: 8px 24px 0 24px;">
            <p style="margin: 0; padding: 12px 14px; border-radius: 12px; background-color: #fff4e5; ${font} font-size: 13px; line-height: 1.45; color: #8a4b00;">
              Ten listo el pago de <strong>${money(due)}</strong> para recibir tu pedido.
            </p>
          </td>
        </tr>` : ''}
        ${items ? `
        <tr>
          <td style="padding: 20px 24px 0 24px;">
            <p style="margin: 0 0 4px 0; ${font} font-size: 12px; font-weight: 700; letter-spacing: 0.4px; text-transform: uppercase; color: #8e8e93;">Tu pedido</p>
            <table width="100%" cellpadding="0" cellspacing="0">${items}</table>
          </td>
        </tr>` : ''}
        <tr>
          <td style="padding: 24px; text-align: center;">
            <p style="margin: 0; ${font} font-size: 12px; line-height: 1.5; color: #8e8e93;">
              Recibes este correo porque hiciste un pedido en ${orgName}.
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
      `
    } else if (type === 'order_ready') {
      const isDelivery = data.delivery_type === 'delivery'
      subject = isDelivery 
        ? `Tu pedido ${data.order_number || ''} saldrá a reparto`
        : `Tu pedido ${data.order_number || ''} está listo para retirar`
      
      const pickupMethod = data.order_type === 'table' ? 'Servicio a la mesa'
        : data.order_type === 'takeaway' ? 'Llevar'
        : isDelivery ? 'Despacho a Domicilio'
        : 'Retiro en local'
      const paymentMethod = data.payment_method || 'En local'
      const total = data.total ? `$${data.total.toLocaleString('es-CL')}` : ''

      const branchName = data.branch?.name || 'Tu Local'
      const branchAddress = data.branch?.address || ''
      const orgName = data.organization?.name || 'FoodHub'
      const orgLogo = data.organization?.logo_url || null
      const customerName = data.customer_name || 'Cliente'
      const deliveryAddress = data.delivery_address || ''

      const paymentMethodMap: Record<string, string> = {
        cash: 'Efectivo',
        card: 'Tarjeta de Crédito / Débito',
        transfer: 'Transferencia',
        online: 'Pago Online',
        online_gateway: 'Pago Online',
        pending: 'Pago pendiente',
      }
      const paymentLabel = paymentMethodMap[data.payment_method] || data.payment_method || 'En local'

      const isKlapPayment = data.payment_method === 'online_gateway' && data.payment_reference
      const klapBlock = isKlapPayment ? `
          <tr>
            <td style="padding: 0 16px 24px 16px; text-align: center;">
              <p style="margin: 0 0 8px 0; font-size: 11px; color: #888888; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                Pago procesado a través de
              </p>
              <img src="https://www.alcaplus.cl/media/2024/08/logotipo-klap.webp" alt="Klap" width="48" style="width: 48px; max-width: 56px; display: inline-block; margin: 0 auto 6px auto; opacity: 0.7;" />
              <p style="margin: 0; font-size: 11px; color: #999999; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                N° de transacción: <span style="color: #666666; font-weight: 600; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;">${data.payment_reference}</span>
              </p>
            </td>
          </tr>` : ''

      const totalFormatted = data.total
        ? `$${Number(data.total).toLocaleString('es-CL')}`
        : ''
      const summary = emailSummary(data)
      const subtotalFormatted = emailMoney(summary.subtotal)
      const deliveryFeeFormatted = data.delivery_fee
        ? `$${Number(data.delivery_fee).toLocaleString('es-CL')}`
        : 'Gratis'

      const scheduledBlock = data.scheduled_at ? (() => {
        const d = new Date(data.scheduled_at)
        const dateStr = d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Santiago' })
        const timeStr = d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' })
        return `
          <tr>
            <td style="padding: 16px 16px 0 16px;">
              <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f3e8ff; border: 1px solid #e9d5ff; border-radius: 12px; overflow: hidden;">
                <tr>
                  <td style="padding: 14px 18px;">
                    <p style="margin: 0; font-size: 14px; font-weight: 700; color: #581c87; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      Programado: ${dateStr.charAt(0).toUpperCase() + dateStr.slice(1)} a las ${timeStr} hrs
                    </p>
                    <p style="margin: 4px 0 0 0; font-size: 13px; color: #6d28d9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      Tu pedido programado ya se encuentra listo.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>`
      })() : ''

      const itemsHtml = (data.items || []).map((item: any) => {
        const line = emailLine(item)
        const itemTotal = item.total_price != null ? emailMoney(line.total) : ''
        const itemBefore = line.original
          ? `<span style="display: block; font-size: 12px; color: #9a9a9a; text-decoration: line-through; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${emailMoney(line.original)}</span>`
          : ''
        const desc = item.description || item.product_description || item.products?.description || null
        const subParts: string[] = []
        if (desc) subParts.push(desc)
        if (item.variant_name) subParts.push(item.variant_name)
        if (Array.isArray(item.selectedOptions)) {
          item.selectedOptions.forEach((opt: any) => { if (opt.name) subParts.push(opt.name) })
        }
        if (Array.isArray(item.selectedIngredients)) {
          item.selectedIngredients.forEach((ing: any) => { if (ing.name) subParts.push(ing.name) })
        }
        if (Array.isArray(item.order_item_variants)) {
          item.order_item_variants.forEach((v: any) => { if (v.variant_option_name) subParts.push(v.variant_option_name) })
        }
        if (Array.isArray(item.order_item_ingredients)) {
          item.order_item_ingredients.forEach((i: any) => { if (i.ingredient_name) subParts.push(i.ingredient_name) })
        }
        const subText = subParts.join(' · ')
        return `
          <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 0;">
            <tr>
              <td valign="top" style="padding: 14px 0; border-bottom: 1px solid #f0f0f0;">
                <p style="margin: 0 0 3px 0; font-size: 15px; color: #111111; font-weight: 700; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${item.quantity} x ${item.product_name || item.name}</p>
                ${subText ? `<p style="margin: 0; font-size: 13px; color: #888888; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${subText}</p>` : ''}
              </td>
              <td width="90" valign="top" align="right" style="padding: 14px 0; border-bottom: 1px solid #f0f0f0; white-space: nowrap;">
                ${itemBefore}<span style="font-size: 15px; color: #111111; font-weight: 600; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${itemTotal}</span>
              </td>
            </tr>
          </table>`
      }).join('')

      html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>${isDelivery ? 'Tu pedido saldrá a reparto' : 'Tu pedido está listo para retirar'}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #ffffff; -webkit-font-smoothing: antialiased;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #ffffff; padding: 0;">
    <tr>
      <td align="center" style="padding: 0;">
        <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #ffffff; overflow: hidden;">

          <!-- BRAND HEADER -->
          <tr>
            <td style="background-color: #ffffff; padding: 40px 24px 24px 24px; text-align: center;">
              ${orgLogo
                ? `<img src="${orgLogo}" alt="${orgName}" style="width: 80px; height: 80px; object-fit: cover; display: inline-block; border-radius: 20px; margin-bottom: 24px; box-shadow: 0 4px 16px rgba(0,0,0,0.10);" />`
                : `<div style="display: inline-block; margin-bottom: 24px; background-color: #0a0a0a; width: 80px; height: 80px; border-radius: 20px; text-align: center; line-height: 80px;"><span style="font-size: 28px; font-weight: 900; color: #ffffff; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${orgName.charAt(0)}</span></div>`
              }
              <br/>
              <h1 style="margin: 0 0 6px 0; font-size: 26px; font-weight: 800; color: #0a0a0a; letter-spacing: -0.5px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                ¡Hola ${customerName}!
              </h1>
              <p style="margin: 0; font-size: 18px; font-weight: 700; color: #111111; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                ${isDelivery ? 'Tu pedido está listo para ser despachado' : 'Tu pedido está listo para ser retirado'}
              </p>
            </td>
          </tr>

          <!-- ORDER HEADLINE -->
          <tr>
            <td style="padding: 0 16px 0 16px; text-align: center; border-bottom: 1px solid #f0f0f0;">
              <p style="margin: 0 0 6px 0; font-size: 13px; font-weight: 600; letter-spacing: 1.2px; text-transform: uppercase; color: #aaaaaa; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                Número de Pedido
              </p>
              <h2 style="margin: 0 0 8px 0; font-size: 36px; font-weight: 800; color: #0a0a0a; letter-spacing: -1px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                ${data.order_number || ''}
              </h2>
              <p style="margin: 0 0 24px 0; font-size: 11px; color: #999999; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;">
                ID Order ${data.order_id || data.id || ''}
              </p>
            </td>
          </tr>

          ${scheduledBlock}

          <!-- PICKUP/DELIVERY LOCATION -->
          <tr>
            <td style="padding: 24px 16px;">
              <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f7f7f8; border-radius: 12px; overflow: hidden;">
                <tr>
                  <td style="padding: 20px 20px 4px 20px;">
                    <p style="margin: 0; font-size: 11px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; color: #999999; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      ${isDelivery ? 'Dirección de Despacho' : 'Punto de Retiro'}
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 6px 20px 6px 20px;">
                    <p style="margin: 0; font-size: 16px; font-weight: 700; color: #0a0a0a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      ${isDelivery ? customerName : `${orgName} — ${branchName}`}
                    </p>
                  </td>
                </tr>
                ${(isDelivery ? deliveryAddress : branchAddress) ? `<tr>
                  <td style="padding: 0 20px 20px 20px;">
                    <p style="margin: 0; font-size: 14px; color: #666666; line-height: 1.5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      ${isDelivery ? deliveryAddress : branchAddress}
                    </p>
                  </td>
                </tr>` : `<tr><td style="padding-bottom: 16px;"></td></tr>`}
                ${data.uber_tracking_url ? `<tr>
                  <td style="padding: 0 20px 20px 20px;">
                    <a href="${data.uber_tracking_url}" target="_blank" style="display: inline-block; background-color: #16a34a; color: #ffffff; font-size: 13px; font-weight: 700; padding: 10px 24px; border-radius: 8px; text-decoration: none;">
                      Seguir delivery en vivo
                    </a>
                  </td>
                </tr>` : ''}
              </table>
            </td>
          </tr>

          <!-- ORDER SUMMARY -->
          <tr>
            <td style="padding: 24px 24px 8px 24px;">
              <p style="margin: 0 0 20px 0; font-size: 22px; font-weight: 800; color: #0a0a0a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Detalle del pedido</p>
              ${itemsHtml}

              <!-- Totals -->
              <table width="100%" cellpadding="0" cellspacing="0" style="margin-top: 28px;">
                <tr>
                  <td style="font-size: 15px; color: #333333; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Subtotal</td>
                  <td align="right" style="font-size: 15px; color: #333333; font-weight: 500; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${subtotalFormatted}</td>
                </tr>
                ${summary.savings > 0 ? `
                <tr>
                  <td colspan="2" style="font-size: 13px; color: #16a34a; padding: 0 0 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Ahorraste ${emailMoney(summary.savings)} con productos en oferta.</td>
                </tr>` : ''}
                ${summary.coupon > 0 ? `
                <tr>
                  <td style="font-size: 15px; color: #16a34a; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Cupón</td>
                  <td align="right" style="font-size: 15px; color: #16a34a; font-weight: 500; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">−${emailMoney(summary.coupon)}</td>
                </tr>` : ''}
                <tr>
                  <td style="font-size: 15px; color: #333333; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Envío</td>
                  <td align="right" style="font-size: 15px; color: #333333; font-weight: 500; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${isDelivery && data.delivery_fee ? deliveryFeeFormatted : '$0'}</td>
                </tr>

              </table>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 24px 28px 24px; border-bottom: 1px solid #e8e8e8;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="font-size: 28px; font-weight: 800; color: #0a0a0a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Total</td>
                  <td align="right" style="font-size: 28px; font-weight: 800; color: #0a0a0a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${totalFormatted}</td>
                </tr>
              </table>
            </td>
          </tr>

          ${klapBlock}

          <!-- FOOTER -->
          <tr>
            <td style="background-color: #f7f7f8; padding: 20px 24px; border-top: 1px solid #eeeeee;">
              <p style="margin: 0 0 6px 0; font-size: 13px; color: #888888; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                ID: <span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace;">${data.order_id || data.order_number || ''}</span> se ha empezado el ${new Date().toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Santiago' })} ${new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' })}
              </p>
              <p style="margin: 0; font-size: 12px; color: #aaaaaa; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                Impulsado por <strong style="color: #888888;">FoodHub</strong>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
    } else if (type === 'order_confirmed') {
      const isDelivery2 = data.delivery_type === 'delivery'
      subject = `Pedido ${data.order_number || ''} recibido — ¡Lo estamos preparando!`
      const uberTracking2 = data.uber_tracking_url

      const orgName2 = data.organization?.name || 'FoodHub'
      const orgLogo2 = data.organization?.logo_url || null
      const branchName2 = data.branch?.name || 'Tu Local'
      const branchAddress2 = data.branch?.address || ''
      const totalFormatted2 = data.total
        ? `$${Number(data.total).toLocaleString('es-CL')}`
        : ''
      const summary = emailSummary(data)
      const subtotalFormatted2 = emailMoney(summary.subtotal)
      const deliveryFeeFormatted2 = data.delivery_fee
        ? `$${Number(data.delivery_fee).toLocaleString('es-CL')}`
        : 'Gratis'

      const paymentMethodMap: Record<string, string> = {
        cash: 'Efectivo',
        card: 'Tarjeta de Crédito / Débito',
        transfer: 'Transferencia',
        online: 'Pago Online',
        online_gateway: 'Pago Online',
        pending: 'Pago pendiente',
      }
      const paymentLabel2 = paymentMethodMap[data.payment_method] || data.payment_method || 'En local'

      const isKlapPayment2 = data.payment_method === 'online_gateway' && data.payment_reference
      const klapBlock2 = isKlapPayment2 ? `
          <tr>
            <td style="padding: 0 16px 24px 16px; text-align: center;">
              <p style="margin: 0 0 8px 0; font-size: 11px; color: #888888; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                Pago procesado a través de
              </p>
              <img src="https://www.alcaplus.cl/media/2024/08/logotipo-klap.webp" alt="Klap" width="48" style="width: 48px; max-width: 56px; display: inline-block; margin: 0 auto 6px auto; opacity: 0.7;" />
              <p style="margin: 0; font-size: 11px; color: #999999; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                N° de transacción: <span style="color: #666666; font-weight: 600; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;">${data.payment_reference}</span>
              </p>
            </td>
          </tr>` : ''

      const pickupMethod2 = data.order_type === 'table' ? 'Servicio a la mesa'
        : data.order_type === 'takeaway' ? 'Llevar'
        : isDelivery2 ? 'Despacho a Domicilio'
        : 'Retiro en local'

      const scheduledBlock2 = data.scheduled_at ? (() => {
        const d = new Date(data.scheduled_at)
        const dateStr = d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Santiago' })
        const timeStr = d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' })
        return `
          <tr>
            <td style="padding: 16px 16px 0 16px;">
              <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f3e8ff; border: 1px solid #e9d5ff; border-radius: 12px; overflow: hidden;">
                <tr>
                  <td style="padding: 14px 18px;">
                    <p style="margin: 0; font-size: 14px; font-weight: 700; color: #581c87; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      Programado: ${dateStr.charAt(0).toUpperCase() + dateStr.slice(1)} a las ${timeStr} hrs
                    </p>
                    <p style="margin: 4px 0 0 0; font-size: 13px; color: #6d28d9; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      Tu pedido se preparará para esa fecha y hora.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>`
      })() : ''

      const itemsHtml2 = (data.items || []).map((item: any) => {
        const line = emailLine(item)
        const itemTotal = item.total_price != null ? emailMoney(line.total) : ''
        const itemBefore = line.original
          ? `<span style="display: block; font-size: 12px; color: #9a9a9a; text-decoration: line-through; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${emailMoney(line.original)}</span>`
          : ''
        const desc2 = item.description || item.product_description || item.products?.description || null
        const subParts2: string[] = []
        if (desc2) subParts2.push(desc2)
        if (item.variant_name) subParts2.push(item.variant_name)
        if (Array.isArray(item.selectedOptions)) {
          item.selectedOptions.forEach((opt: any) => { if (opt.name) subParts2.push(opt.name) })
        }
        if (Array.isArray(item.selectedIngredients)) {
          item.selectedIngredients.forEach((ing: any) => { if (ing.name) subParts2.push(ing.name) })
        }
        if (Array.isArray(item.order_item_variants)) {
          item.order_item_variants.forEach((v: any) => { if (v.variant_option_name) subParts2.push(v.variant_option_name) })
        }
        if (Array.isArray(item.order_item_ingredients)) {
          item.order_item_ingredients.forEach((i: any) => { if (i.ingredient_name) subParts2.push(i.ingredient_name) })
        }
        const subText2 = subParts2.join(' · ')
        return `
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td valign="top" style="padding: 14px 0; border-bottom: 1px solid #f0f0f0;">
                <p style="margin: 0 0 3px 0; font-size: 15px; color: #111111; font-weight: 700; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${item.quantity} x ${item.product_name || item.name}</p>
                ${subText2 ? `<p style="margin: 0; font-size: 13px; color: #888888; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${subText2}</p>` : ''}
              </td>
              <td width="90" valign="top" align="right" style="padding: 14px 0; border-bottom: 1px solid #f0f0f0; white-space: nowrap;">
                ${itemBefore}<span style="font-size: 15px; color: #111111; font-weight: 600; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${itemTotal}</span>
              </td>
            </tr>
          </table>`
      }).join('')

      html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Pedido confirmado</title>
</head>
<body style="margin: 0; padding: 0; background-color: #ffffff; -webkit-font-smoothing: antialiased;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #ffffff; padding: 0;">
    <tr>
      <td align="center" style="padding: 0;">
        <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #ffffff; overflow: hidden;">

          <!-- HEADER -->
          <tr>
            <td style="background-color: #ffffff; padding: 40px 24px 24px 24px; text-align: center;">
              ${orgLogo2
                ? `<img src="${orgLogo2}" alt="${orgName2}" style="width: 80px; height: 80px; object-fit: cover; display: inline-block; border-radius: 20px; margin-bottom: 24px; box-shadow: 0 4px 16px rgba(0,0,0,0.10);" />`
                : `<div style="display: inline-block; margin-bottom: 24px; background-color: #0a0a0a; width: 80px; height: 80px; border-radius: 20px; text-align: center; line-height: 80px;"><span style="font-size: 28px; font-weight: 900; color: #ffffff; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${orgName2.charAt(0)}</span></div>`
              }
              <br/>
              <h1 style="margin: 0 0 6px 0; font-size: 26px; font-weight: 800; color: #0a0a0a; letter-spacing: -0.5px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                ¡Gracias ${data.customer_name || 'Cliente'}!
              </h1>
              <p style="margin: 0; font-size: 18px; font-weight: 700; color: #111111; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                Tu pedido fue confirmado
              </p>
            </td>
          </tr>

          <!-- HEADLINE -->
          <tr>
            <td style="padding: 0 16px 0 16px; text-align: center; border-bottom: 1px solid #f0f0f0;">
              <p style="margin: 0 0 6px 0; font-size: 13px; font-weight: 600; letter-spacing: 1.2px; text-transform: uppercase; color: #aaaaaa; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                Número de Pedido
              </p>
              <h2 style="margin: 0 0 8px 0; font-size: 36px; font-weight: 800; color: #0a0a0a; letter-spacing: -1px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                ${data.order_number || ''}
              </h2>
              <p style="margin: 0 0 24px 0; font-size: 11px; color: #999999; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;">
                ID Order ${data.order_id || data.id || ''}
              </p>
            </td>
          </tr>

          ${scheduledBlock2}

          <!-- PICKUP/DELIVERY LOCATION -->
          <tr>
            <td style="padding: 24px 16px;">
              <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f7f7f8; border-radius: 12px; overflow: hidden;">
                <tr>
                  <td style="padding: 20px 20px 4px 20px;">
                    <p style="margin: 0; font-size: 11px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; color: #999999; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      ${isDelivery2 ? 'Dirección de Despacho' : 'Punto de Retiro'}
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 6px 20px 6px 20px;">
                    <p style="margin: 0; font-size: 16px; font-weight: 700; color: #0a0a0a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      ${isDelivery2 ? (data.customer_name || 'Cliente') : `${orgName2} — ${branchName2}`}
                    </p>
                  </td>
                </tr>
                ${(isDelivery2 ? (data.delivery_address || '') : branchAddress2) ? `<tr>
                  <td style="padding: 0 20px 20px 20px;">
                    <p style="margin: 0; font-size: 14px; color: #666666; line-height: 1.5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      ${isDelivery2 ? data.delivery_address : branchAddress2}
                    </p>
                  </td>
                </tr>` : `<tr><td style="padding-bottom: 16px;"></td></tr>`}
                ${uberTracking2 && isDelivery2 ? `<tr>
                  <td style="padding: 0 20px 20px 20px;">
                    <a href="${uberTracking2}" target="_blank" style="color: #16a34a; font-size: 13px; font-weight: 600; text-decoration: underline; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      Seguir delivery en vivo
                    </a>
                  </td>
                </tr>` : ''}
              </table>
            </td>
          </tr>

          <!-- ORDER ITEMS -->
          <tr>
            <td style="padding: 24px 24px 8px 24px;">
              <p style="margin: 0 0 20px 0; font-size: 22px; font-weight: 800; color: #0a0a0a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Detalle del pedido</p>
              ${itemsHtml2}

              <!-- Totals -->
              <table width="100%" cellpadding="0" cellspacing="0" style="margin-top: 28px;">
                <tr>
                  <td style="font-size: 15px; color: #333333; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Subtotal</td>
                  <td align="right" style="font-size: 15px; color: #333333; font-weight: 500; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${subtotalFormatted2}</td>
                </tr>
                ${summary.savings > 0 ? `
                <tr>
                  <td colspan="2" style="font-size: 13px; color: #16a34a; padding: 0 0 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Ahorraste ${emailMoney(summary.savings)} con productos en oferta.</td>
                </tr>` : ''}
                ${summary.coupon > 0 ? `
                <tr>
                  <td style="font-size: 15px; color: #16a34a; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Cupón</td>
                  <td align="right" style="font-size: 15px; color: #16a34a; font-weight: 500; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">−${emailMoney(summary.coupon)}</td>
                </tr>` : ''}
                <tr>
                  <td style="font-size: 15px; color: #333333; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Envío</td>
                  <td align="right" style="font-size: 15px; color: #333333; font-weight: 500; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${isDelivery2 && data.delivery_fee ? deliveryFeeFormatted2 : '$0'}</td>
                </tr>

              </table>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 24px 28px 24px; border-bottom: 1px solid #e8e8e8;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="font-size: 28px; font-weight: 800; color: #0a0a0a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Total</td>
                  <td align="right" style="font-size: 28px; font-weight: 800; color: #0a0a0a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${totalFormatted2}</td>
                </tr>
              </table>
            </td>
          </tr>

          ${klapBlock2}

          <!-- FOOTER -->
          <tr>
            <td style="background-color: #f7f7f8; padding: 20px 24px; border-top: 1px solid #eeeeee;">
              <p style="margin: 0 0 6px 0; font-size: 13px; color: #888888; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                ID: <span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace;">${data.order_id || data.order_number || ''}</span> se ha empezado el ${new Date().toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Santiago' })} ${new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' })}
              </p>
              <p style="margin: 0; font-size: 12px; color: #aaaaaa; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                Impulsado por <strong style="color: #888888;">FoodHub</strong>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
    } else if (type === 'review_request') {
      const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
      const orgName = esc(data.organization?.name || 'FoodHub')
      const orderNumber = esc(data.order_number || '')
      const customerName = esc(data.customer_name || '')
      const reviewUrl = String(data.review_url || '')
      subject = `${data.test ? '[Prueba] ' : ''}¿Cómo estuvo tu pedido ${data.order_number || ''}?`
      html = `<!DOCTYPE html><html><body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px;"><table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:16px;padding:32px;" cellpadding="0" cellspacing="0"><tr><td><p style="margin:0 0 8px;color:#6b7280;font-size:13px;">${orgName}</p><h1 style="margin:0 0 16px;font-size:22px;color:#111827;">${customerName ? `Hola ${customerName}, ` : ''}¿cómo estuvo tu pedido ${orderNumber}?</h1><p style="margin:0 0 24px;color:#374151;font-size:15px;line-height:1.5;">Tu opinión nos ayuda a mejorar. Toma un minuto para calificarnos.</p><a href="${reviewUrl}" style="display:inline-block;background:#000000;color:#ffffff;text-decoration:none;font-weight:bold;padding:14px 24px;border-radius:999px;font-size:15px;">Dejar mi reseña</a></td></tr></table></td></tr></table></body></html>`
    } else if (type === 'new_user_signup') {
      // Aviso interno al administrador cuando se registra un usuario nuevo
      const userName = data.user_name || 'Sin nombre'
      const userEmail = data.user_email || 'Sin email'
      const orgName = data.organization_name || 'Sin negocio'
      const dateStr = new Date().toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Santiago' })
      const timeStr = new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' })
      subject = `Nuevo registro: ${userName} — ${orgName}`
      html = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f9f9f9; padding: 40px 20px;">
          <div style="max-width: 500px; margin: 0 auto; background-color: #ffffff; padding: 40px; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.05);">
            <h1 style="color: #000000; font-size: 22px; font-weight: bold; margin-top: 0;">Nuevo usuario registrado</h1>
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td style="padding: 8px 0; font-size: 14px; color: #666666;">Nombre</td>
                <td style="padding: 8px 0; font-size: 14px; color: #000000; font-weight: 600;" align="right">${userName}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; font-size: 14px; color: #666666; border-top: 1px solid #eeeeee;">Email</td>
                <td style="padding: 8px 0; font-size: 14px; color: #000000; font-weight: 600; border-top: 1px solid #eeeeee;" align="right">${userEmail}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; font-size: 14px; color: #666666; border-top: 1px solid #eeeeee;">Negocio</td>
                <td style="padding: 8px 0; font-size: 14px; color: #000000; font-weight: 600; border-top: 1px solid #eeeeee;" align="right">${orgName}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; font-size: 14px; color: #666666; border-top: 1px solid #eeeeee;">Fecha</td>
                <td style="padding: 8px 0; font-size: 14px; color: #000000; font-weight: 600; border-top: 1px solid #eeeeee;" align="right">${dateStr} ${timeStr}</td>
              </tr>
            </table>
            <div style="margin-top: 32px; padding-top: 20px; border-top: 1px solid #eeeeee; text-align: center;">
              <p style="color: #999999; font-size: 12px; margin: 0;">FoodHub POS & Ecommerce</p>
            </div>
          </div>
        </div>
      `
    } else if (type === 'send_whatsapp') {
      const { phone, organization_id, message, from_number } = data
      if (!phone) throw new Error('Phone is required')

      const KAPSO_API_KEY = Deno.env.get('KAPSO_API_KEY')
      if (!KAPSO_API_KEY) throw new Error('KAPSO_API_KEY not set')

      let phoneNumberId = from_number
      if (!phoneNumberId) {
        const supabaseUrl = Deno.env.get('SUPABASE_URL')!
        const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
        const orgRes = await fetch(`${supabaseUrl}/rest/v1/organizations?id=eq.${organization_id}&select=whatsapp_phone_number_id`, {
          headers: { 'apikey': supabaseKey, 'Authorization': `Bearer ${supabaseKey}` },
        })
        const [org] = await orgRes.json()
        phoneNumberId = org?.whatsapp_phone_number_id
      }
      if (!phoneNumberId) throw new Error('WhatsApp phone number not configured')

      const res = await fetch(`https://api.kapso.ai/meta/whatsapp/v24.0/${phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': KAPSO_API_KEY,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: phone.startsWith('+') ? phone : `+${phone}`,
          type: 'text',
          text: { body: message },
        }),
      })

      if (!res.ok) {
        const txt = await res.text()
        throw new Error(`Kapso error: ${txt}`)
      }

      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    } else if (type === 'sale_notification') {
      // Internal notification to the business when a new online/WhatsApp sale arrives
      const orderNumber = data.order_number || ''
      const orgName = data.organization?.name || 'FoodHub'
      const orgLogo = data.organization?.logo_url || null
      const channel = data.channel || data.order_type || 'online'
      const channelLabelMap: Record<string, string> = {
        whatsapp: 'WhatsApp',
        online: 'Tienda online',
      }
      const channelLabel = channelLabelMap[channel] || channel

      const deliveryType = data.delivery_type || 'pickup'
      const isDelivery = deliveryType === 'delivery'
      const customerName = data.customer_name || 'Cliente'
      const customerPhone = data.customer_phone || null
      const deliveryAddress = data.delivery_address || ''
      const notes = data.notes || ''

      const totalFormatted = data.total
        ? `$${Number(data.total).toLocaleString('es-CL')}`
        : ''
      const summary = emailSummary(data)
      const subtotalFormatted = emailMoney(summary.subtotal)
      const deliveryFeeFormatted = data.delivery_fee && data.delivery_fee > 0
        ? `$${Number(data.delivery_fee).toLocaleString('es-CL')}`
        : 'Sin costo'

      const paymentMethodMap: Record<string, string> = {
        cash: 'Efectivo',
        card: 'Tarjeta',
        transfer: 'Transferencia',
        online: 'Pago Online',
        online_gateway: 'Klap (Online)',
        pending: 'Pendiente',
      }
      const paymentLabel = paymentMethodMap[data.payment_method] || data.payment_method || 'Por definir'

      const itemsHtml = (data.items || []).map((item: any) => {
        const line = emailLine(item)
        const itemTotal = item.total_price != null ? emailMoney(line.total) : ''
        const itemBefore = line.original
          ? `<span style="display: block; font-size: 12px; color: #9a9a9a; text-decoration: line-through; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${emailMoney(line.original)}</span>`
          : ''
        const subParts: string[] = []
        if (Array.isArray(item.order_item_variants)) {
          item.order_item_variants.forEach((v: any) => { if (v.variant_option_name) subParts.push(v.variant_option_name) })
        }
        if (Array.isArray(item.order_item_ingredients)) {
          item.order_item_ingredients.forEach((i: any) => { if (i.ingredient_name) subParts.push(i.ingredient_name) })
        }
        const subText = subParts.join(' · ')
        return `
          <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 0;">
            <tr>
              <td valign="top" style="padding: 12px 0; border-bottom: 1px solid #f0f0f0;">
                <p style="margin: 0 0 2px 0; font-size: 14px; color: #111111; font-weight: 700; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${item.quantity} × ${item.product_name || item.name}</p>
                ${subText ? `<p style="margin: 0; font-size: 12px; color: #888888; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${subText}</p>` : ''}
              </td>
              <td width="90" valign="top" align="right" style="padding: 12px 0; border-bottom: 1px solid #f0f0f0; white-space: nowrap;">
                ${itemBefore}<span style="font-size: 14px; color: #111111; font-weight: 600; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${itemTotal}</span>
              </td>
            </tr>
          </table>`
      }).join('')

      subject = `Nueva venta a través de ${channelLabel} — ${orderNumber}`

      html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Nueva venta recibida</title>
</head>
<body style="margin: 0; padding: 0; background-color: #ffffff; -webkit-font-smoothing: antialiased;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #ffffff; padding: 0;">
    <tr>
      <td align="center" style="padding: 0;">
        <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #ffffff; overflow: hidden;">

          <!-- BRAND HEADER -->
          <tr>
            <td style="background-color: #ffffff; padding: 40px 24px 24px 24px; text-align: center;">
              ${orgLogo
                ? `<img src="${orgLogo}" alt="${orgName}" style="width: 80px; height: 80px; object-fit: cover; display: inline-block; border-radius: 20px; margin-bottom: 24px; box-shadow: 0 4px 16px rgba(0,0,0,0.10);" />`
                : `<div style="display: inline-block; margin-bottom: 24px; background-color: #0a0a0a; width: 80px; height: 80px; border-radius: 20px; text-align: center; line-height: 80px;"><span style="font-size: 28px; font-weight: 900; color: #ffffff; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${orgName.charAt(0)}</span></div>`
              }
              <br/>
              <h1 style="margin: 0 0 6px 0; font-size: 26px; font-weight: 800; color: #0a0a0a; letter-spacing: -0.5px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                Nueva venta recibida
              </h1>
              <p style="margin: 0; font-size: 16px; font-weight: 600; color: #555555; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                Vía ${channelLabel}
              </p>
            </td>
          </tr>

          <!-- ORDER HEADLINE -->
          <tr>
            <td style="padding: 0 16px 0 16px; text-align: center; border-bottom: 1px solid #f0f0f0;">
              <p style="margin: 0 0 6px 0; font-size: 13px; font-weight: 600; letter-spacing: 1.2px; text-transform: uppercase; color: #aaaaaa; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                Número de Pedido
              </p>
              <h2 style="margin: 0 0 24px 0; font-size: 36px; font-weight: 800; color: #0a0a0a; letter-spacing: -1px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                ${orderNumber}
              </h2>
            </td>
          </tr>

          <!-- CUSTOMER / DELIVERY LOCATION -->
          <tr>
            <td style="padding: 24px 16px;">
              <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f7f7f8; border-radius: 12px; overflow: hidden;">
                <tr>
                  <td style="padding: 20px 20px 4px 20px;">
                    <p style="margin: 0; font-size: 11px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; color: #999999; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      ${isDelivery ? 'Cliente y despacho' : 'Cliente y retiro'}
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 6px 20px 4px 20px;">
                    <p style="margin: 0; font-size: 16px; font-weight: 700; color: #0a0a0a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      ${customerName}
                    </p>
                  </td>
                </tr>
                ${customerPhone ? `<tr>
                  <td style="padding: 2px 20px 4px 20px;">
                    <p style="margin: 0; font-size: 14px; color: #666666; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      ${customerPhone}
                    </p>
                  </td>
                </tr>` : ''}
                ${(isDelivery && deliveryAddress) ? `<tr>
                  <td style="padding: 2px 20px 20px 20px;">
                    <p style="margin: 0; font-size: 14px; color: #666666; line-height: 1.5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      ${deliveryAddress}
                    </p>
                  </td>
                </tr>` : `<tr><td style="padding-bottom: 16px;"></td></tr>`}
                ${(!isDelivery && notes) ? `<tr>
                  <td style="padding: 2px 20px 20px 20px;">
                    <p style="margin: 0; font-size: 13px; color: #888888; font-style: italic; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      📝 ${notes}
                    </p>
                  </td>
                </tr>` : ''}
                ${(isDelivery && notes) ? `<tr>
                  <td style="padding: 2px 20px 20px 20px;">
                    <p style="margin: 0; font-size: 13px; color: #888888; font-style: italic; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                      📝 ${notes}
                    </p>
                  </td>
                </tr>` : ''}
              </table>
            </td>
          </tr>

          <!-- ORDER ITEMS -->
          <tr>
            <td style="padding: 24px 24px 8px 24px;">
              <p style="margin: 0 0 20px 0; font-size: 22px; font-weight: 800; color: #0a0a0a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Detalle del pedido</p>
              ${itemsHtml}

              <!-- Totals -->
              <table width="100%" cellpadding="0" cellspacing="0" style="margin-top: 28px;">
                <tr>
                  <td style="font-size: 15px; color: #333333; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Subtotal</td>
                  <td align="right" style="font-size: 15px; color: #333333; font-weight: 500; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${subtotalFormatted}</td>
                </tr>
                ${summary.savings > 0 ? `
                <tr>
                  <td colspan="2" style="font-size: 13px; color: #16a34a; padding: 0 0 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Incluye ${emailMoney(summary.savings)} de descuento en productos.</td>
                </tr>` : ''}
                ${summary.coupon > 0 ? `
                <tr>
                  <td style="font-size: 15px; color: #16a34a; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Cupón</td>
                  <td align="right" style="font-size: 15px; color: #16a34a; font-weight: 500; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">−${emailMoney(summary.coupon)}</td>
                </tr>` : ''}
                <tr>
                  <td style="font-size: 15px; color: #333333; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Envío</td>
                  <td align="right" style="font-size: 15px; color: #333333; font-weight: 500; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${isDelivery && data.delivery_fee ? deliveryFeeFormatted : '$0'}</td>
                </tr>
                <tr>
                  <td style="font-size: 15px; color: #333333; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Método de pago</td>
                  <td align="right" style="font-size: 15px; color: #333333; font-weight: 500; padding: 6px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${paymentLabel}</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding: 16px 24px 28px 24px; border-bottom: 1px solid #e8e8e8;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="font-size: 28px; font-weight: 800; color: #0a0a0a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">Total</td>
                  <td align="right" style="font-size: 28px; font-weight: 800; color: #0a0a0a; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">${totalFormatted}</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- FOOTER -->
          <tr>
            <td style="background-color: #f7f7f8; padding: 20px 24px; border-top: 1px solid #eeeeee;">
              <p style="margin: 0 0 6px 0; font-size: 13px; color: #888888; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                Recibido el ${new Date().toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Santiago' })} ${new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' })}
              </p>
              <p style="margin: 0; font-size: 12px; color: #aaaaaa; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
                Impulsado por <strong style="color: #888888;">FoodHub</strong>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
    } else {
      throw new Error('Invalid email type')
    }

    const senderName = (type === 'welcome')
      ? (data?.organization_name || 'FoodHub')
      : (data?.organization?.name || 'FoodHub')

    // Generate a simple plain text fallback to prevent spam filters from flagging HTML-only emails
    const plainText = html
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${RESEND_API_KEY}`
      },
      body: JSON.stringify({
        from: `${senderName} <${fromEmail}>`,
        reply_to: data?.organization?.email || fromEmail,
        to: email,
        subject: subject,
        html: html,
        text: plainText
      })
    })

    if (!res.ok) {
      const errorText = await res.text()
      console.error('Resend API error:', errorText)
      throw new Error(`Failed to send email: ${errorText}`)
    }

    const resData = await res.json()

    return new Response(
      JSON.stringify(resData),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    )
  } catch (error) {
    console.error('Edge function error:', error.message)
    return new Response(
      JSON.stringify({ error: error.message }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
    )
  }
})
