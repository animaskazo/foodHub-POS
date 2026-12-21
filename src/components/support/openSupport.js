// Abre el centro de soporte desde cualquier pantalla (botón flotante, POS, cocina).
export const SUPPORT_OPEN_EVENT = 'support:open';
export const openSupportCenter = (view = 'list') => window.dispatchEvent(new CustomEvent(SUPPORT_OPEN_EVENT, { detail: { view } }));
