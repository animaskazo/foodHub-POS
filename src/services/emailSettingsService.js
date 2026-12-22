import { supabase } from '../lib/supabase';

export const EMAIL_PREF_DEFAULTS = {
  sale_notification_channels: ['delivery', 'pickup', 'local'],
  sale_notification_to: null,
  customer_receipt_channels: ['delivery', 'pickup'],
  order_ready_channels: ['delivery', 'pickup'],
  order_on_the_way_channels: ['delivery'],
};

export const EMAIL_CHANNELS = [
  { key: 'delivery', label: 'Delivery', description: 'El cliente no está en el local' },
  { key: 'pickup', label: 'Retiro', description: 'Pasa a buscar su pedido' },
  { key: 'local', label: 'En local', description: 'Mesa o mostrador' },
];

export function mergeEmailSettings(emails) {
  return { ...EMAIL_PREF_DEFAULTS, ...(emails || {}) };
}

export async function getEmailSettings(organizationId) {
  const { data, error } = await supabase
    .from('organizations')
    .select('settings')
    .eq('id', organizationId)
    .maybeSingle();
  if (error) throw error;
  return mergeEmailSettings(data?.settings?.emails);
}

// Guarda solo la clave que cambió. El servidor valida permisos, canales y formato.
export async function setEmailSettings(prefs) {
  const { data, error } = await supabase.rpc('set_email_settings', { prefs });
  if (error) throw error;
  return mergeEmailSettings(data?.emails ?? data);
}
