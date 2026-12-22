// Reparto propio (repartidor de la app): pasos con hora y cuánto tomó cada uno.
const minutesBetween = (from, to) => {
  const a = Date.parse(from); const b = Date.parse(to);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return null;
  return Math.round((b - a) / 60000);
};

export const durationLabel = minutes => (minutes == null ? ''
  : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60 ? `${minutes % 60} min` : ''}`.trim());

// Estado del reparto: delivered | on_the_way | waiting.
export function ownDeliveryState(order) {
  if (order?.status === 'delivered' || order?.delivered_at && order?.delivery_photo_url) return 'delivered';
  if (order?.driver_id) return 'on_the_way';
  return 'waiting';
}

// Listo → Tomado → Entregado. Cada paso con su hora (o null si aún no pasa) y
// los minutos desde el paso anterior.
export function ownDeliverySteps(order) {
  const delivered = ownDeliveryState(order) === 'delivered';
  const raw = [
    { key: 'ready', label: 'Listo para retirar', at: order?.ready_at || null },
    { key: 'picked', label: 'Tomado por el repartidor', at: order?.picked_up_at || null },
    { key: 'delivered', label: 'Entregado', at: delivered ? (order?.delivered_at || null) : null },
  ];
  let previous = null;
  return raw.map(step => {
    const minutes = step.at && previous ? minutesBetween(previous, step.at) : null;
    if (step.at) previous = step.at;
    return { ...step, done: !!step.at, minutes };
  });
}

// Tiempo total desde que quedó listo (o se tomó) hasta la entrega.
export function ownDeliveryTotalMinutes(order) {
  if (ownDeliveryState(order) !== 'delivered') return null;
  return minutesBetween(order.ready_at || order.picked_up_at, order.delivered_at);
}
