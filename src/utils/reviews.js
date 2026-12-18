// Resumen de reseñas y solicitudes de reseña (panel de superadministrador).

export const REVIEW_REQUEST_STATUS = {
  scheduled: { label: 'Programada', className: 'bg-gray-100 text-gray-700' },
  sent: { label: 'Enviada', className: 'bg-blue-50 text-blue-700' },
  completed: { label: 'Respondida', className: 'bg-emerald-50 text-emerald-700' },
  skipped: { label: 'Omitida', className: 'bg-amber-50 text-amber-800' },
  failed: { label: 'Falló', className: 'bg-red-50 text-red-700' },
};

export const SKIP_REASONS = {
  no_email: 'El cliente no tiene correo',
  order_cancelled: 'Pedido cancelado',
  disabled: 'Reseñas desactivadas',
  not_found: 'Pedido no encontrado',
};

const DAY = 24 * 60 * 60 * 1000;
const average = (list) => (list.length ? list.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / list.length : null);

export function summarizeReviews(reviews = [], now = new Date()) {
  const t = now.getTime();
  const inRange = (from, to) => reviews.filter((r) => {
    const at = new Date(r.submitted_at).getTime();
    return at > t - from * DAY && at <= t - to * DAY;
  });
  const last30 = inRange(30, 0);
  const prev30 = inRange(60, 30);
  const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  reviews.forEach((r) => { if (distribution[r.rating] != null) distribution[r.rating] += 1; });
  return {
    count: reviews.length,
    average: average(reviews),
    distribution,
    withComment: reviews.filter((r) => String(r.comment || '').trim()).length,
    low: reviews.filter((r) => r.rating <= 2).length,
    last30: { count: last30.length, average: average(last30) },
    prev30: { count: prev30.length, average: average(prev30) },
    lastAt: reviews.map((r) => r.submitted_at).filter(Boolean).sort().pop() || null,
  };
}

export function summarizeReviewRequests(requests = []) {
  const counts = { total: requests.length, scheduled: 0, sent: 0, completed: 0, skipped: 0, failed: 0 };
  const skipReasons = {};
  requests.forEach((r) => {
    if (counts[r.status] != null) counts[r.status] += 1;
    if (r.status === 'skipped') skipReasons[r.skip_reason || 'otro'] = (skipReasons[r.skip_reason || 'otro'] || 0) + 1;
  });
  const delivered = counts.sent + counts.completed;
  return { ...counts, delivered, responseRate: delivered ? counts.completed / delivered : null, skipReasons };
}

const csvCell = (value) => {
  const text = value == null ? '' : String(value);
  return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const toCsv = (header, rows) => [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');

export const itemsSummary = (items = []) => items
  .filter((item) => !item.parent_item_id)
  .map((item) => `${item.quantity}× ${item.product_name}`)
  .join(', ');

export function reviewsToCsv(reviews = []) {
  return toCsv(
    ['fecha', 'estrellas', 'comentario', 'pedido', 'cliente', 'correo', 'telefono', 'productos', 'total'],
    reviews.map((r) => [r.submitted_at, r.rating, r.comment, r.order_number, r.customer_name, r.customer_email, r.customer_phone,
      itemsSummary(r.items), r.order_snapshot?.total]),
  );
}

export function reviewRequestsToCsv(requests = [], customers = {}) {
  return toCsv(
    ['creada', 'pedido', 'cliente', 'correo', 'estado', 'programada', 'enviada', 'respondida', 'intentos', 'motivo_omision', 'error'],
    requests.map((r) => {
      const customer = customers[r.orders?.customer_id];
      return [r.created_at, r.orders?.order_number, r.orders?.customer_name || customer?.full_name, customer?.email, r.status,
        r.scheduled_for, r.sent_at, r.completed_at, r.attempts, r.skip_reason, r.last_error];
    }),
  );
}
