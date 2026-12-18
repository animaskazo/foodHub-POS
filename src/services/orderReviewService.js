import { supabase } from '../lib/supabase';

async function callOrderReview(body) {
  const { data, error } = await supabase.functions.invoke('order-review', { body });
  if (error) {
    let message = 'No se pudo completar la acción.';
    try {
      const payload = await error.context?.json?.();
      if (payload?.error) message = payload.error;
    } catch {
      // Sin cuerpo JSON: mantenemos el mensaje genérico.
    }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export function getReviewInfo(token) {
  return callOrderReview({ action: 'info', token });
}

export function submitReview(token, rating, comment) {
  return callOrderReview({ action: 'submit', token, rating, comment });
}

export async function listOrderReviews(organizationId) {
  const { data, error } = await supabase
    .from('order_reviews')
    .select('id, rating, comment, order_number, customer_name, customer_email, submitted_at, items')
    .eq('organization_id', organizationId)
    .order('submitted_at', { ascending: false })
    .limit(300);
  if (error) throw error;
  return data || [];
}

export async function getReviewSettings(organizationId) {
  const { data, error } = await supabase
    .from('organizations')
    .select('review_request_enabled, review_request_delay_minutes')
    .eq('id', organizationId)
    .maybeSingle();
  if (error) throw error;
  return {
    enabled: data?.review_request_enabled !== false,
    delayMinutes: data?.review_request_delay_minutes ?? 60,
  };
}

export async function updateReviewSettings(organizationId, { enabled, delayMinutes }) {
  const minutes = Math.min(1440, Math.max(5, Math.round(Number(delayMinutes) || 60)));
  const { error } = await supabase.rpc('update_review_settings', {
    p_enabled: enabled === true,
    p_delay_minutes: minutes,
  });
  if (error) throw new Error(error.message || 'No se pudo guardar la configuración de reseñas.');
  return { enabled: enabled === true, delayMinutes: minutes };
}

export async function sendReviewTestEmail() {
  const { data, error } = await supabase.functions.invoke('send-review-test', { body: {} });
  if (error) {
    let message = 'No se pudo enviar el correo de prueba.';
    try {
      const payload = await error.context?.json?.();
      if (payload?.error) message = payload.error;
    } catch {
      // Sin cuerpo JSON: mantenemos el mensaje genérico.
    }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

// ── Panel de superadministrador (solo lectura) ──

const pageAll = async (buildQuery) => {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await buildQuery().range(from, from + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return rows;
};

// Reseñas, solicitudes de reseña (con su pedido y el correo del cliente) y configuración de un negocio.
export async function getOrgReviewsOverview(organizationId) {
  const [{ data: settings, error: settingsError }, reviews, requests, customers] = await Promise.all([
    supabase.from('organizations').select('review_request_enabled, review_request_delay_minutes').eq('id', organizationId).maybeSingle(),
    pageAll(() => supabase.from('order_reviews')
      .select('id, order_id, rating, comment, order_number, customer_id, customer_name, customer_email, customer_phone, order_snapshot, items, submitted_at')
      .eq('organization_id', organizationId)
      .order('submitted_at', { ascending: false })
      .order('id')),
    pageAll(() => supabase.from('order_review_requests')
      .select('id, order_id, status, scheduled_for, attempts, sent_at, completed_at, skip_reason, last_error, created_at, orders(order_number, customer_name, customer_id, status, total, order_type)')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false })
      .order('id')),
    pageAll(() => supabase.from('customers').select('id, full_name, email').eq('organization_id', organizationId).order('id')),
  ]);
  if (settingsError) throw settingsError;
  return {
    settings: {
      enabled: settings?.review_request_enabled !== false,
      delayMinutes: settings?.review_request_delay_minutes ?? 60,
    },
    reviews,
    requests,
    customers: Object.fromEntries(customers.map((c) => [c.id, c])),
  };
}
