import { supabase } from '../lib/supabase';

// Errores de Postgres/PostgREST cuando la migración de campañas aún no está aplicada.
const NOT_ENABLED = ['42P01', '42703', 'PGRST202', 'PGRST204', 'PGRST205'];
export const isMarketingNotEnabled = (error) => NOT_ENABLED.includes(error?.code);

const CAMPAIGN_FIELDS = 'id, organization_id, name, subject, preheader, content, audience, status, recipient_count, sent_count, failed_count, sending_started_at, sent_at, created_at, updated_at';

export async function listCampaigns(organizationId) {
  const { data, error } = await supabase.from('marketing_campaigns')
    .select('id, name, subject, status, recipient_count, sent_count, failed_count, sent_at, created_at, updated_at')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function getCampaign(id) {
  const { data, error } = await supabase.from('marketing_campaigns').select(CAMPAIGN_FIELDS).eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function createCampaign(organizationId, { name, subject, preheader, content }) {
  const { data: auth } = await supabase.auth.getUser();
  const { data, error } = await supabase.from('marketing_campaigns').insert({
    organization_id: organizationId,
    name,
    subject,
    preheader,
    content,
    created_by: auth?.user?.id || null,
  }).select('id').single();
  if (error) throw error;
  return data.id;
}

export async function updateCampaign(id, patch) {
  const allowed = ['name', 'subject', 'preheader', 'content', 'audience'];
  const changes = Object.fromEntries(Object.entries(patch).filter(([key]) => allowed.includes(key)));
  const { data, error } = await supabase.from('marketing_campaigns').update(changes).eq('id', id).select('updated_at').single();
  if (error) throw error;
  return data;
}

export async function deleteCampaign(id) {
  const { error } = await supabase.from('marketing_campaigns').delete().eq('id', id);
  if (error) throw error;
}

export async function duplicateCampaign(campaign) {
  return createCampaign(campaign.organization_id, {
    name: `${campaign.name} (copia)`.slice(0, 120),
    subject: campaign.subject,
    preheader: campaign.preheader,
    content: campaign.content,
  });
}

export async function getRecipients(campaignId) {
  const { data, error } = await supabase.from('marketing_campaign_recipients')
    .select('id, email, recipient_name, status, last_error, sent_at')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: true })
    .limit(1000);
  if (error) throw error;
  return data || [];
}

// Clientes del negocio con los datos necesarios para elegir destinatarios.
export async function getAudienceCustomers(organizationId) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('customers')
      .select('id, full_name, email, phone, total_orders, total_spent, created_at, email_marketing_unsubscribed_at')
      .eq('organization_id', organizationId)
      .order('full_name', { ascending: true })
      .range(from, from + 999);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return rows;
}

// Marca del negocio para la cabecera, el pie y los botones del correo.
export async function getEmailBrand(organizationId) {
  const { data, error } = await supabase.from('organizations')
    .select('name, slug, logo_url, primary_color, address').eq('id', organizationId).maybeSingle();
  if (error) throw error;
  return {
    name: data?.name || 'Tu negocio',
    slug: data?.slug || '',
    logoUrl: data?.logo_url || '',
    color: data?.primary_color || '',
    address: data?.address || '',
    storeUrl: data?.slug ? `https://${data.slug}.foodhub.work` : '',
  };
}

// Productos activos con su foto principal, para insertarlos en el correo.
export async function getProductsForEmail(organizationId) {
  const { data, error } = await supabase.from('products')
    .select('id, name, description, base_price, product_images(url, is_primary, sort_order)')
    .eq('organization_id', organizationId)
    .eq('is_active', true)
    .order('name', { ascending: true })
    .limit(500);
  if (error) throw error;
  return (data || []).map((product) => {
    const images = [...(product.product_images || [])].sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || (a.sort_order ?? 0) - (b.sort_order ?? 0));
    return {
      id: product.id,
      name: product.name,
      description: product.description || '',
      price: Number(product.base_price) || 0,
      imageUrl: images[0]?.url || '',
    };
  });
}

async function invokeSender(body) {
  const { data, error } = await supabase.functions.invoke('send-marketing-campaign', { body });
  if (error) {
    let message = error.message;
    try {
      const payload = await error.context?.json?.();
      if (payload?.error) message = payload.error;
    } catch { /* respuesta sin JSON */ }
    throw new Error(message || 'No se pudo enviar la campaña.');
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export const sendTestEmail = (campaignId) => invokeSender({ action: 'test', campaignId });
export const startCampaign = (campaignId) => invokeSender({ action: 'start', campaignId });
export const continueCampaign = (campaignId) => invokeSender({ action: 'process', campaignId });
export const retryFailedRecipients = (campaignId) => invokeSender({ action: 'retry', campaignId });

// Página pública de baja (sin sesión).
export async function unsubscribeFromMarketing(token, confirm = false) {
  const { data, error } = await supabase.rpc('marketing_unsubscribe', { p_token: token, p_confirm: confirm });
  if (error) throw error;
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

// Campañas de un negocio con quién las creó y el estado de su base de clientes.
export async function getOrgMarketingOverview(organizationId) {
  const { data: campaigns, error } = await supabase.from('marketing_campaigns')
    .select(`${CAMPAIGN_FIELDS}, created_by`)
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: false });
  if (error) throw error;

  const creatorIds = [...new Set((campaigns || []).map((c) => c.created_by).filter(Boolean))];
  const creators = {};
  if (creatorIds.length) {
    const { data: staff } = await supabase.from('staff').select('id, full_name, role').in('id', creatorIds);
    (staff || []).forEach((member) => { creators[member.id] = member; });
  }

  const customers = await pageAll(() => supabase.from('customers')
    .select('id, email, email_marketing_unsubscribed_at')
    .eq('organization_id', organizationId)
    .order('id'));

  return { campaigns: campaigns || [], creators, customers };
}

// Todos los envíos de una campaña, con el detalle técnico de cada uno.
export async function getCampaignDeliveries(campaignId) {
  return pageAll(() => supabase.from('marketing_campaign_recipients')
    .select('id, customer_id, email, recipient_name, status, attempts, provider_message_id, last_error, sent_at, created_at, updated_at')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true }));
}
