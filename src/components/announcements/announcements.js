// Anuncios de funciones nuevas al entrar al Dashboard. Se muestran de a uno, en este orden,
// y cada uno una sola vez por navegador (clave en localStorage).
// Las claves existentes se conservan para no volver a mostrar anuncios ya vistos.
export const ANNOUNCEMENTS = [
  // Email marketing va primero: es el más reciente y quienes ya vieron los anteriores no los vuelven a ver.
  { id: 'email-marketing', storageKey: 'foodhub-email-marketing-welcome-v1', roles: ['owner', 'admin', 'manager'] },
  { id: 'reviews', storageKey: 'foodhub-reviews-welcome-v1', roles: ['owner', 'admin', 'manager'] },
  { id: 'daily-board', storageKey: 'foodhub-daily-board-welcome-v1' },
];

const storage = () => (typeof window === 'undefined' ? null : window.localStorage);

export const isAnnouncementSeen = (announcement) => storage()?.getItem(announcement.storageKey) === 'seen';

export const markAnnouncementSeen = (announcement) => storage()?.setItem(announcement.storageKey, 'seen');

// Primer anuncio pendiente que corresponde al rol del usuario, o null.
export function nextAnnouncement({ role, isSuperAdmin = false } = {}) {
  return ANNOUNCEMENTS.find((announcement) => {
    if (isAnnouncementSeen(announcement)) return false;
    if (!announcement.roles || isSuperAdmin) return true;
    return announcement.roles.includes(role);
  }) || null;
}
