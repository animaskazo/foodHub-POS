import { supabase } from '../lib/supabase';
import { getRecentClientErrors } from '../utils/clientErrors';

const BUCKET = 'support-screenshots';
const TICKET_LIST_SELECT = 'id, number, organization_id, subject, category, status, priority, last_reply_by, last_message_at, created_at, created_by_name, created_by_role, resolved_at';

// Contexto técnico que se adjunta solo al ticket: pantalla, navegador, versión y errores recientes.
export function collectTicketContext() {
  return {
    page_path: `${window.location.pathname}${window.location.search}`.slice(0, 300),
    user_agent: navigator.userAgent.slice(0, 400),
    app_version: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'desconocida',
    client_errors: getRecentClientErrors(),
  };
}

// Crea el ticket con su primer mensaje. La captura es opcional: si no se puede subir, el ticket igual se crea.
export async function createSupportTicket({ organizationId, subject, category, description, screenshot, context }) {
  let screenshotPath = null;
  if (screenshot) {
    const path = `${organizationId}/${crypto.randomUUID()}.png`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, screenshot, { contentType: 'image/png' });
    if (error) console.error('No se pudo subir la captura del ticket', error);
    else screenshotPath = path;
  }
  const { data: ticket, error } = await supabase
    .from('support_tickets')
    .insert({ organization_id: organizationId, subject: subject.trim(), category, screenshot_path: screenshotPath, ...context })
    .select(TICKET_LIST_SELECT)
    .single();
  if (error) throw error;
  const { error: messageError } = await supabase
    .from('support_ticket_messages')
    .insert({ ticket_id: ticket.id, author_kind: 'customer', body: description.trim() });
  if (messageError) throw messageError;
  return ticket;
}

export async function listOrgTickets(organizationId) {
  const { data, error } = await supabase
    .from('support_tickets')
    .select(TICKET_LIST_SELECT)
    .eq('organization_id', organizationId)
    .order('last_message_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  return data || [];
}

// Ticket completo (con contexto técnico) y su conversación.
export async function getTicketDetail(ticketId) {
  const [{ data: ticket, error }, { data: messages, error: messagesError }] = await Promise.all([
    supabase.from('support_tickets').select('*').eq('id', ticketId).single(),
    supabase.from('support_ticket_messages').select('id, author_kind, author_name, body, is_internal, created_at').eq('ticket_id', ticketId).order('created_at'),
  ]);
  if (error) throw error;
  if (messagesError) throw messagesError;
  return { ticket, messages: messages || [] };
}

export async function addTicketMessage(ticketId, body, { asSupport = false, internal = false } = {}) {
  const { data, error } = await supabase
    .from('support_ticket_messages')
    .insert({ ticket_id: ticketId, author_kind: asSupport ? 'support' : 'customer', body: body.trim(), is_internal: asSupport && internal })
    .select('id, author_kind, author_name, body, is_internal, created_at')
    .single();
  if (error) throw error;
  return data;
}

// Solo superadmin (estado, prioridad, commit de la solución).
export async function updateTicket(ticketId, patch) {
  const { data, error } = await supabase.from('support_tickets').update(patch).eq('id', ticketId).select('*').single();
  if (error) throw error;
  return data;
}

export async function getTicketScreenshotUrl(ticket) {
  if (ticket?.screenshot_path) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(ticket.screenshot_path, 3600);
    if (error) throw error;
    return data?.signedUrl || null;
  }
  return ticket?.legacy_image_url || null;
}
