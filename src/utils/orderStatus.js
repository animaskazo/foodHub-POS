// Textos y progreso del estado de un pedido, tal como los ve el cliente en "Seguir mi pedido".

export const ORDER_PROGRESS_STEPS = ['Recibido', 'Preparando', 'Listo', 'Entregado'];

// Estados en que el pedido ya no cambia: no hace falta seguir consultando.
export const FINAL_ORDER_STATUSES = ['delivered', 'cancelled'];

const STEP_BY_STATUS = { scheduled: 0, pending: 0, confirmed: 0, preparing: 1, ready: 2, delivered: 3 };

export function formatScheduledAt(iso, locale = 'es-CL') {
  if (!iso) return '';
  const date = new Date(iso);
  const day = date.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const time = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  return `${day}, ${time}`;
}

// { title, detail, step (0–3, o -1 si está cancelado), final }
export function describeOrderStatus(order, { storeName = 'el local', prepTime } = {}) {
  const status = order?.status || 'pending';
  const delivery = order?.delivery_type === 'delivery';
  const final = FINAL_ORDER_STATUSES.includes(status);
  const step = status === 'cancelled' ? -1 : (STEP_BY_STATUS[status] ?? 0);

  const copy = {
    scheduled: ['Pedido agendado', order?.scheduled_at ? `Lo prepararemos para el ${formatScheduledAt(order.scheduled_at)}.` : 'Lo prepararemos a la hora que elegiste.'],
    pending: ['Recibimos tu pedido', `${storeName} lo confirmará en unos minutos.`],
    confirmed: ['Pedido confirmado', 'Ya fue aceptado y pronto empezarán a prepararlo.'],
    preparing: ['Preparando tu pedido', prepTime > 0 ? `Suele estar listo en unos ${prepTime} minutos.` : 'Está en la cocina.'],
    ready: delivery
      ? ['Listo para despacho', 'Pronto saldrá hacia tu dirección.']
      : ['Listo para retirar', `Ya puedes pasar a buscarlo a ${storeName}.`],
    delivered: ['Pedido entregado', '¡Que lo disfrutes!'],
    cancelled: ['Pedido cancelado', `Si tienes dudas, contacta a ${storeName}.`],
  }[status] || ['Recibimos tu pedido', 'Te mostraremos aquí cada avance.'];

  let [title, detail] = copy;
  // Con Uber Direct, el estado del repartidor es más preciso una vez que el pedido está listo.
  if (delivery && !final && ['ready', 'preparing'].includes(status)) {
    if (order?.uber_status === 'pickup') detail = 'Un repartidor va camino al local.';
    if (order?.uber_status === 'pickup_complete' || order?.uber_status === 'dropoff') {
      title = 'Va en camino';
      detail = 'El repartidor ya lo retiró y va hacia tu dirección.';
    }
  }

  return { title, detail, step, final };
}

export function describePayment(order) {
  const payment = order?.payments?.[0];
  if (payment?.method === 'online_gateway') {
    const provider = payment.payment_details?.provider === 'flow' ? 'Flow' : 'Klap';
    return `Pagado online con ${provider}`;
  }
  return order?.delivery_type === 'delivery' ? 'Pagas al recibir' : 'Pagas al retirar';
}
