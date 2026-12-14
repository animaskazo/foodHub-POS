// Lógica pura de suscripciones, compartida entre las funciones de borde (Deno)
// y los tests de Node. No debe depender de APIs de ninguno de los dos entornos.

const CHILE_TZ = 'America/Santiago';
const MAX_START_HORIZON_DAYS = 92;

// Días de acceso extra tras el primer cobro de una suscripción retomada: Flow cobra
// durante ese día y la confirmación del pago puede tardar en llegar.
export const RESUME_GRACE_DAYS = 3;

// Hasta cuándo se mantiene el acceso de una suscripción retomada si el primer
// cobro todavía no se confirmó.
export function resumeAccessEndsAt(firstChargeAt) {
  const date = new Date(firstChargeAt);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(date.getTime() + RESUME_GRACE_DAYS * 86400000).toISOString();
}

// Estados de una suscripción en Flow: 1 activa, 2 en período de prueba (o con
// inicio futuro), cualquier otro valor (0 inactiva, 4 cancelada) está terminada.
export const FLOW_LIVE_STATUSES = [1, 2];
export const isLiveFlowStatus = (remoteStatus) => FLOW_LIVE_STATUSES.includes(Number(remoteStatus));

// Estado 0 de Flow = suscripción que todavía no empieza (inicio futuro). Se considera
// vigente mientras su inicio no haya pasado por más de los días de gracia. Sin fecha
// conocida, `assumeLiveWithoutDate` decide: al retomar se asume vigente (es más seguro
// bloquear un duplicado); al sincronizar no (se mantiene el criterio anterior).
export function isPendingStartFlowSubscription({ remoteStatus, startsAt, now = new Date(), assumeLiveWithoutDate = true }) {
  if (Number(remoteStatus) !== 0) return false;
  if (!startsAt) return assumeLiveWithoutDate;
  const start = new Date(startsAt).getTime();
  if (Number.isNaN(start)) return assumeLiveWithoutDate;
  return start + RESUME_GRACE_DAYS * 86400000 > now.getTime();
}

// Estado local que corresponde aplicar tras leer la suscripción en Flow.
// Devuelve undefined cuando el estado local debe quedar como está.
export function flowStatusToLocal({ remoteStatus, morose, localStatus, startsAt, now = new Date() }) {
  if (isPendingStartFlowSubscription({ remoteStatus, startsAt, now, assumeLiveWithoutDate: false })) return undefined;
  if (!isLiveFlowStatus(remoteStatus)) return 'cancelled';
  if (morose) return 'past_due';
  if (localStatus === 'past_due') return 'pending_payment';
  return undefined;
}

export function flowDate(value) {
  if (!value) return null;
  const normalized = String(value).replace(' ', 'T');
  const date = new Date(normalized.endsWith('Z') ? normalized : `${normalized}-03:00`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const partsInChile = (date) => {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: CHILE_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  });
  return Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
};

// Fecha calendario (YYYY-MM-DD) de un instante, en hora de Chile.
export function chileDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = partsInChile(date);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

const isCalendarDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
};

const dayNumber = (value) => {
  const [year, month, day] = value.split('-').map(Number);
  return Math.round(Date.UTC(year, month - 1, day) / 86400000);
};

// Instante (ISO) en que empieza el día `YYYY-MM-DD` en Chile (00:00 hora local).
export function startOfChileDay(dateString) {
  if (!isCalendarDate(dateString)) return null;
  const [year, month, day] = dateString.split('-').map(Number);
  for (const offsetHours of [3, 4]) {
    const candidate = new Date(Date.UTC(year, month - 1, day, offsetHours));
    const parts = partsInChile(candidate);
    if (`${parts.year}-${parts.month}-${parts.day}` === dateString && parts.hour === '00') return candidate.toISOString();
  }
  return null;
}

// Instante de una fecha de Flow que puede venir como día (YYYY-MM-DD, se toma la
// medianoche de Chile) o como fecha y hora sin zona (hora de Chile).
export function flowStartInstant(value) {
  if (!value) return null;
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return startOfChileDay(text);
  return flowDate(text);
}

// Decide cuándo empieza a cobrar la suscripción nueva al retomar.
//  - Por defecto, el día en que termina el período ya pagado (hora de Chile).
//  - `override` permite fijar otra fecha (YYYY-MM-DD).
//  - Si la fecha no es futura (o no hay período pagado) el cobro es inmediato.
/**
 * @param {{ periodEnd?: string | Date | null, now?: Date, override?: string | null }} [options]
 * @returns {{ error?: string, immediate?: boolean, startDate?: string | null, today?: string }}
 */
export function resolveResumeStart({ periodEnd, now = new Date(), override } = {}) {
  const today = chileDate(now);
  let candidate = null;
  if (override !== undefined && override !== null && override !== '') {
    candidate = String(override).trim();
    if (!isCalendarDate(candidate)) return { error: 'La fecha de inicio no es válida. Usa el formato AAAA-MM-DD.' };
  } else if (periodEnd) {
    const end = new Date(periodEnd);
    if (!Number.isNaN(end.getTime()) && end.getTime() > now.getTime()) candidate = chileDate(end);
  }
  if (!candidate || dayNumber(candidate) <= dayNumber(today)) {
    return { immediate: true, startDate: null, today };
  }
  if (dayNumber(candidate) - dayNumber(today) > MAX_START_HORIZON_DAYS) {
    return { error: `La fecha de inicio no puede superar ${MAX_START_HORIZON_DAYS} días desde hoy.` };
  }
  return { immediate: false, startDate: candidate, today };
}
