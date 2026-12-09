import {
  Store, Clock, User, Printer, CreditCard, Mail, Tag, DollarSign, LayoutGrid, Truck, Star,
} from 'lucide-react';

// Fuente única de Configuración: la usan las rutas, el menú lateral y los breadcrumbs.
export const SETTINGS_BASE = '/settings';
export const SETTINGS_ROOT = { label: 'Configuración', to: SETTINGS_BASE };

export const CLIENT_SETTINGS_ROLES = ['owner', 'admin', 'manager'];

export const SETTINGS_GROUPS = [
  { key: 'business', label: 'Negocio', items: [
    { key: 'general', description: 'Identidad, contacto, ubicación y código QR.', label: 'General', icon: Store },
    { key: 'hours', description: 'Horario comercial, retiro y cierre temporal.', label: 'Horarios', icon: Clock },
    { key: 'team', description: 'Vendedores, PIN de acceso y permisos.', label: 'Equipo', icon: User },
  ] },
  { key: 'sales', label: 'Ventas y pagos', items: [
    { key: 'payments', description: 'Klap y Flow para cobrar online.', label: 'Pasarelas de pago', icon: CreditCard },
    { key: 'coupons', description: 'Descuentos para tus clientes.', label: 'Cupones', icon: Tag },
    { key: 'shifts', description: 'Apertura y cierre de caja.', label: 'Caja y turnos', icon: DollarSign },
  ] },
  { key: 'operations', label: 'Operación', items: [
    { key: 'delivery', description: 'Delivery propio, zonas y Uber Direct.', label: 'Delivery', icon: Truck },
    { key: 'tables', description: 'Sectores, mesas y plano del local.', label: 'Zonas y mesas', icon: LayoutGrid,
      visible: ({ organization }) => organization?.dine_in_enabled === true },
    { key: 'printers', description: 'Impresora de tickets y mensaje del voucher.', label: 'Impresoras', icon: Printer },
  ] },
  { key: 'customers', label: 'Clientes', items: [
    { key: 'emails', description: 'Correos de cada venta y avisos al negocio.', label: 'Correos', icon: Mail, visible: ({ role }) => CLIENT_SETTINGS_ROLES.includes(role) },
    { key: 'reviews', description: 'Pedir reseñas y ver lo que opinan tus clientes.', label: 'Reseñas', icon: Star, visible: ({ role }) => CLIENT_SETTINGS_ROLES.includes(role) },
  ] },
].map((group) => ({
  ...group,
  items: group.items.map((item) => ({ ...item, to: `${SETTINGS_BASE}/${item.key}` })),
}));

export const SETTINGS_ITEMS = SETTINGS_GROUPS.flatMap((group) => group.items);

const isVisible = (item, context) => !item.visible || item.visible(context);

export function visibleSettingsGroups(context) {
  return SETTINGS_GROUPS
    .map((group) => ({ ...group, items: group.items.filter((item) => isVisible(item, context)) }))
    .filter((group) => group.items.length > 0);
}

// Devuelve el ítem de Configuración que corresponde a la URL actual, o null.
export function findSettingsItem(pathname) {
  return SETTINGS_ITEMS.find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`)) || null;
}

// URLs anteriores → nuevas, para no romper enlaces guardados.
const LEGACY_TABS = { general: 'general', hours: 'hours', staff: 'team', printers: 'printers', payments: 'payments', emails: 'emails', coupons: 'coupons' };
export const LEGACY_PATHS = { '/delivery': 'delivery', '/shifts-settings': 'shifts', '/tables': 'tables' };

export function legacySettingsTarget(pathname, search = '') {
  if (pathname === SETTINGS_BASE) {
    const tab = new URLSearchParams(search).get('tab');
    if (!tab) return null; // /settings sin pestaña = vista inicial
    return `${SETTINGS_BASE}/${LEGACY_TABS[tab] || 'general'}`;
  }
  return LEGACY_PATHS[pathname] ? `${SETTINGS_BASE}/${LEGACY_PATHS[pathname]}` : null;
}
