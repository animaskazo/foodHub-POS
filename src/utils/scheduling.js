// Días disponibles para programar pedidos en la tienda online.

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const pad2 = (n) => String(n).padStart(2, '0');

export const toDateKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

// Sin horario configurado se considera abierto todos los días (igual que el checkout).
export const isOpenDay = (availability, date) => {
  if (!availability) return true;
  const day = availability[DAY_KEYS[date.getDay()]];
  return !!day && day.closed !== true;
};

const dayLabel = (date, today) => {
  const diff = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()) - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Mañana';
  return date.toLocaleDateString('es-CL', { weekday: 'short' });
};

/*
 * Lista de días para el selector de programación.
 * - Normal: 7 días seguidos desde hoy (como siempre, incluidos los cerrados).
 * - fromNextOpenDay: nunca hoy; empieza en el próximo día abierto y muestra
 *   solo días abiertos (hasta `count`, mirando como máximo 60 días adelante).
 */
export function buildScheduleDays(availability, { now = new Date(), fromNextOpenDay = false, count = 7 } = {}) {
  const days = [];
  const make = (date) => ({ iso: toDateKey(date), label: dayLabel(date, now), day: date.getDate() });
  if (!fromNextOpenDay) {
    for (let i = 0; i < count; i += 1) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      days.push(make(d));
    }
    return days;
  }
  for (let i = 1; i <= 60 && days.length < count; i += 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    if (isOpenDay(availability, d)) days.push(make(d));
  }
  return days;
}

// ¿La fecha programada respeta la regla "desde el próximo día abierto"? (nunca hoy ni antes)
export function isAllowedScheduledDate(scheduledAt, { now = new Date(), fromNextOpenDay = false } = {}) {
  if (!fromNextOpenDay || !scheduledAt) return true;
  return toDateKey(new Date(scheduledAt)) > toDateKey(now);
}
