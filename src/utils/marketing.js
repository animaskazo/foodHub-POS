// Plantillas, segmentos y estados de las campañas de email marketing.
import { isValidEmail } from '../../supabase/functions/_shared/marketing-email.js';

const text = (value, marks) => ({ type: 'text', text: value, ...(marks ? { marks } : {}) });
const paragraph = (...content) => ({ type: 'paragraph', content });
const heading = (level, value, textAlign = 'left') => ({ type: 'heading', attrs: { level, textAlign }, content: [text(value)] });
const button = (label, href) => ({ type: 'emailButton', attrs: { label, href, align: 'center' } });

export const CAMPAIGN_TEMPLATES = [
  {
    id: 'promo',
    name: 'Promoción',
    description: 'Un descuento o una oferta con fecha de término.',
    subject: '{{nombre}}, esta semana tienes 20% de descuento',
    preheader: 'Válido hasta el domingo en pedidos por nuestra tienda online.',
    content: (storeUrl) => ({
      type: 'doc',
      content: [
        heading(1, '20% de descuento en tu próximo pedido', 'center'),
        paragraph(text('Hola {{nombre}},')),
        paragraph(text('Queremos agradecerte por preferirnos. Hasta el domingo, todos los pedidos de nuestra tienda online tienen '), text('20% de descuento', [{ type: 'bold' }]), text('.')),
        paragraph(text('Usa el código '), text('GRACIAS20', [{ type: 'bold' }]), text(' al pagar.')),
        button('Pedir ahora', storeUrl),
        paragraph(text('¡Te esperamos!')),
      ],
    }),
  },
  {
    id: 'news',
    name: 'Novedad',
    description: 'Un producto nuevo, un horario o un local nuevo.',
    subject: 'Tenemos algo nuevo para ti',
    preheader: 'Conoce lo último que preparamos.',
    content: (storeUrl) => ({
      type: 'doc',
      content: [
        heading(1, 'Llegó algo nuevo a nuestra carta'),
        paragraph(text('Hola {{nombre}},')),
        paragraph(text('Cuéntale a tus clientes qué hay de nuevo: un producto, un horario extendido o un local nuevo. Agrega una foto o inserta un producto de tu catálogo para mostrarlo.')),
        button('Ver la carta', storeUrl),
      ],
    }),
  },
  {
    id: 'blank',
    name: 'En blanco',
    description: 'Empieza desde cero.',
    subject: '',
    preheader: '',
    content: () => ({ type: 'doc', content: [paragraph()] }),
  },
];

export const CAMPAIGN_STATUS = {
  draft: { label: 'Borrador', className: 'bg-gray-100 text-gray-700' },
  sending: { label: 'Enviando', className: 'bg-blue-50 text-blue-700' },
  sent: { label: 'Enviada', className: 'bg-emerald-50 text-emerald-700' },
  partial_failed: { label: 'Enviada con errores', className: 'bg-amber-50 text-amber-800' },
  failed: { label: 'No se envió', className: 'bg-red-50 text-red-700' },
};

export const AUDIENCE_SEGMENTS = [
  { value: 'all', label: 'Todos', description: 'Todos los clientes con correo' },
  { value: 'frequent', label: 'Frecuentes', description: '3 pedidos o más' },
  { value: 'one_order', label: 'Un solo pedido', description: 'Compraron una vez' },
  { value: 'new', label: 'Nuevos', description: 'Registrados en los últimos 30 días' },
];

const DAY = 24 * 60 * 60 * 1000;

// Separa a quienes pueden recibir correos de quienes no (sin correo válido o dados de baja).
export function splitAudience(customers = []) {
  const reachable = [];
  let withoutEmail = 0;
  let unsubscribed = 0;
  for (const customer of customers) {
    if (!isValidEmail(customer.email)) withoutEmail += 1;
    else if (customer.email_marketing_unsubscribed_at) unsubscribed += 1;
    else reachable.push(customer);
  }
  return { reachable, withoutEmail, unsubscribed };
}

export function matchesSegment(customer, segment, now = Date.now()) {
  const orders = Number(customer.total_orders) || 0;
  if (segment === 'frequent') return orders >= 3;
  if (segment === 'one_order') return orders === 1;
  if (segment === 'new') return now - new Date(customer.created_at).getTime() <= 30 * DAY;
  return true;
}

export function filterAudience(customers, { segment = 'all', search = '' } = {}, now = Date.now()) {
  const query = search.trim().toLowerCase();
  return customers.filter((customer) => matchesSegment(customer, segment, now)
    && (!query || [customer.full_name, customer.email, customer.phone].some((value) => String(value || '').toLowerCase().includes(query))));
}

// Cuántos recibirían la campaña según su audiencia guardada. Cuenta direcciones distintas, como el servidor.
export function audienceRecipientCount(audience, reachable) {
  const pool = audience?.mode === 'selected'
    ? reachable.filter((customer) => (audience.customer_ids || []).includes(customer.id))
    : reachable;
  return new Set(pool.map((customer) => String(customer.email).trim().toLowerCase())).size;
}

export function storeUrlFor(slug) {
  return slug ? `https://${slug}.foodhub.work` : '';
}

// Acepta "mitienda.cl" y la completa con https://.
// Si ya trae un esquema (ftp://, javascript:…) no lo toca, para que safeHref lo rechace.
export function normalizeUrl(value) {
  const url = String(value || '').trim();
  if (!url) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(url) || /^(mailto|tel|javascript|data|vbscript|file):/i.test(url)) return url;
  return `https://${url}`;
}

// ── Panel de superadministrador ──

const isValidEmailAddress = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());

// Resumen de email marketing de un negocio: campañas, correos enviados y estado de su base.
export function summarizeMarketing(campaigns = [], customers = [], now = new Date()) {
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const launched = campaigns.filter((c) => c.status !== 'draft');
  const sum = (list, key) => list.reduce((total, item) => total + (Number(item[key]) || 0), 0);
  const thisMonth = launched.filter((c) => new Date(c.sending_started_at || c.sent_at || c.created_at).getTime() >= monthStart);
  const sent = sum(launched, 'sent_count');
  const failed = sum(launched, 'failed_count');
  const lastSent = launched
    .map((c) => c.sent_at || c.sending_started_at)
    .filter(Boolean)
    .sort()
    .pop() || null;
  const withEmail = customers.filter((c) => isValidEmailAddress(c.email));
  return {
    campaigns: campaigns.length,
    drafts: campaigns.length - launched.length,
    launched: launched.length,
    sent,
    failed,
    sentThisMonth: sum(thisMonth, 'sent_count'),
    deliveryRate: sent + failed > 0 ? sent / (sent + failed) : null,
    lastSentAt: lastSent,
    customersWithEmail: withEmail.length,
    unsubscribed: withEmail.filter((c) => c.email_marketing_unsubscribed_at).length,
  };
}

// Conteos de los envíos de una campaña, bajas posteriores y errores más repetidos.
export function summarizeDeliveries(deliveries = [], unsubscribedAt = {}, campaign = {}) {
  const counts = { total: deliveries.length, sent: 0, failed: 0, pending: 0, retried: 0, unsubscribed: 0 };
  const errors = new Map();
  const since = campaign.sending_started_at ? new Date(campaign.sending_started_at).getTime() : null;
  for (const delivery of deliveries) {
    if (delivery.status === 'sent') counts.sent += 1;
    else if (delivery.status === 'failed') counts.failed += 1;
    else counts.pending += 1;
    if ((delivery.attempts || 0) > 1) counts.retried += 1;
    const leftAt = unsubscribedAt[delivery.customer_id];
    if (leftAt && (since === null || new Date(leftAt).getTime() >= since)) counts.unsubscribed += 1;
    if (delivery.status === 'failed' && delivery.last_error) {
      const key = String(delivery.last_error).trim().slice(0, 160);
      errors.set(key, (errors.get(key) || 0) + 1);
    }
  }
  const topErrors = [...errors.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([message, count]) => ({ message, count }));
  return { ...counts, topErrors };
}

const csvCell = (value) => {
  const text = value == null ? '' : String(value);
  return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function deliveriesToCsv(deliveries = [], unsubscribedAt = {}) {
  const header = ['correo', 'nombre', 'estado', 'intentos', 'enviado', 'id_resend', 'error', 'dado_de_baja'];
  const rows = deliveries.map((d) => [
    d.email, d.recipient_name, d.status, d.attempts, d.sent_at, d.provider_message_id, d.last_error,
    unsubscribedAt[d.customer_id] || '',
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
}
