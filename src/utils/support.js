// Textos y formatos de los tickets de soporte (vista del negocio y del superadmin).

export const TICKET_CATEGORIES = {
  error: 'Algo no funciona',
  question: 'Tengo una consulta',
  suggestion: 'Sugerencia',
};

// `customer` es como lo lee el negocio; `support`, como lo lee FoodHub.
export const TICKET_STATUS = {
  open: { customer: 'Recibido', support: 'Abierto', tone: 'blue' },
  in_review: { customer: 'En revisión', support: 'En revisión', tone: 'amber' },
  waiting_customer: { customer: 'Esperando tu respuesta', support: 'Esperando al cliente', tone: 'purple' },
  resolved: { customer: 'Resuelto', support: 'Resuelto', tone: 'green' },
  closed: { customer: 'Cerrado', support: 'Cerrado', tone: 'gray' },
};

export const TICKET_PRIORITY = {
  low: { label: 'Baja', tone: 'gray' },
  normal: { label: 'Normal', tone: 'gray' },
  high: { label: 'Alta', tone: 'amber' },
  urgent: { label: 'Urgente', tone: 'red' },
};

export const ROLE_LABELS = { owner: 'Dueño', admin: 'Administrador', manager: 'Encargado', cashier: 'Vendedor', driver: 'Repartidor' };

export const isTicketOpen = (status) => !['resolved', 'closed'].includes(status);

export const ticketStatusLabel = (status, viewer = 'customer') => TICKET_STATUS[status]?.[viewer] || status;

export const ticketNumber = (ticket) => `#${ticket?.number ?? '—'}`;

// "Chrome en Windows", "Safari en iPhone"… a partir del user agent.
export function describeUserAgent(ua = '') {
  if (!ua) return 'Desconocido';
  const browser = /Edg\//.test(ua) ? 'Edge'
    : /OPR\//.test(ua) ? 'Opera'
    : /Chrome\//.test(ua) && !/Chromium/.test(ua) ? 'Chrome'
    : /Firefox\//.test(ua) ? 'Firefox'
    : /Safari\//.test(ua) ? 'Safari'
    : 'Navegador';
  const device = /iPhone/.test(ua) ? 'iPhone'
    : /iPad/.test(ua) ? 'iPad'
    : /Android/.test(ua) ? 'Android'
    : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua) ? 'Mac'
    : /Linux/.test(ua) ? 'Linux'
    : 'otro equipo';
  return `${browser} en ${device}`;
}

// "hace 5 min", "ayer", "12 dic"
export function relativeTime(iso, now = new Date()) {
  if (!iso) return '';
  const date = new Date(iso);
  const minutes = Math.round((now - date) / 60000);
  if (minutes < 1) return 'ahora';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24 && date.getDate() === now.getDate()) return `hace ${hours} h`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date >= yesterday && date < new Date(now.getFullYear(), now.getMonth(), now.getDate())) return 'ayer';
  return date.toLocaleDateString('es-CL', { day: 'numeric', month: 'short', ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}

// Resumen de tickets para el contador de la pestaña del superadmin.
export function summarizeTickets(tickets = []) {
  const open = tickets.filter((t) => isTicketOpen(t.status));
  return {
    total: tickets.length,
    open: open.length,
    awaitingSupport: open.filter((t) => t.status !== 'waiting_customer').length,
  };
}
