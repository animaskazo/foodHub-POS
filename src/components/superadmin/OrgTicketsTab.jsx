import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronRight, ExternalLink, LifeBuoy, Loader2, RefreshCw, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { EmptyState, Pill } from './AdminList';
import { CopyButton } from './AdminParts';
import {
  addTicketMessage, getTicketDetail, getTicketScreenshotUrl, listOrgTickets, updateTicket,
} from '@/services/supportService';
import {
  ROLE_LABELS, TICKET_CATEGORIES, TICKET_PRIORITY, TICKET_STATUS, describeUserAgent, isTicketOpen,
  relativeTime, ticketNumber, ticketStatusLabel,
} from '@/utils/support';

const FILTERS = [
  { id: 'open', label: 'Abiertos', test: (t) => isTicketOpen(t.status) },
  { id: 'waiting', label: 'Esperando al cliente', test: (t) => t.status === 'waiting_customer' },
  { id: 'done', label: 'Resueltos y cerrados', test: (t) => !isTicketOpen(t.status) },
  { id: 'all', label: 'Todos', test: () => true },
];

const fullDate = (iso) => (iso ? new Date(iso).toLocaleString('es-CL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

/*
 * Tickets de soporte de un negocio (panel de superadministrador): lista con filtros y,
 * al abrir uno, la conversación, las notas internas, el estado y el contexto técnico.
 * onChange avisa al detalle del negocio para actualizar el contador de la pestaña.
 */
export default function OrgTicketsTab({ organizationId, onChange }) {
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('open');
  const [activeId, setActiveId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listOrgTickets(organizationId);
      setTickets(data);
      onChange?.(data);
    } catch (error) {
      console.error(error);
      toast.error('No se pudieron cargar los tickets');
    } finally {
      setLoading(false);
    }
  }, [organizationId, onChange]);

  useEffect(() => { load(); }, [load]);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, tickets.filter(f.test).length])), [tickets]);
  const visible = tickets.filter(FILTERS.find((f) => f.id === filter).test);

  if (activeId) {
    return <TicketDetail ticketId={activeId} onBack={() => { setActiveId(null); load(); }} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 className="text-[20px] font-semibold tracking-[-0.01em] text-gray-950">Tickets de soporte</h3>
          <p className="mt-0.5 text-[13px] text-gray-500">Los crea cualquier perfil del negocio desde Ayuda y soporte. Para resolverlos desde el código, usa <code className="rounded bg-gray-100 px-1">/tickets</code> en Claude Code.</p>
        </div>
        <Button variant="outline" onClick={load} disabled={loading}>
          <RefreshCw className={cn('size-4', loading && 'animate-spin motion-reduce:animate-none')} aria-hidden="true" /> Actualizar
        </Button>
      </div>

      <div className="hide-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 md:mx-0 md:px-0" role="tablist" aria-label="Filtrar tickets">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)}
            className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-black',
              filter === f.id ? 'bg-gray-950 text-white' : 'bg-[#f5f5f7] text-gray-700 hover:bg-gray-200')}>
            {f.label} <span className={cn('tabular-nums', filter === f.id ? 'text-white/60' : 'text-gray-400')}>{counts[f.id]}</span>
          </button>
        ))}
      </div>

      {loading && tickets.length === 0 ? (
        <div className="flex justify-center py-14"><Loader2 className="size-6 animate-spin text-gray-400" aria-label="Cargando tickets" /></div>
      ) : visible.length === 0 ? (
        <EmptyState icon={LifeBuoy}>{tickets.length === 0 ? 'Este negocio aún no ha creado tickets.' : 'No hay tickets en este filtro.'}</EmptyState>
      ) : (
        <ul className="-mx-4 md:-mx-6">
          {visible.map((ticket, index) => (
            <li key={ticket.id}>
              <button type="button" onClick={() => setActiveId(ticket.id)}
                className="sa-row group flex w-full items-center !rounded-none pl-4 text-left hover:bg-gray-50/80 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black md:pl-6">
                <div className={cn('flex min-w-0 flex-1 items-center gap-3 py-3 pr-4 md:pr-6', index > 0 && 'border-t border-black/[0.06]')}>
                  <span className="w-12 shrink-0 text-[13px] font-semibold tabular-nums text-gray-500">{ticketNumber(ticket)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold text-gray-950">{ticket.subject}</p>
                    <p className="mt-0.5 truncate text-[12px] text-gray-500">
                      {TICKET_CATEGORIES[ticket.category]} · {ticket.created_by_name || 'Usuario'}{ticket.created_by_role ? ` (${ROLE_LABELS[ticket.created_by_role] || ticket.created_by_role})` : ''} · {relativeTime(ticket.last_message_at)}
                      {isTicketOpen(ticket.status) && ticket.last_reply_by === 'customer' && <span className="font-semibold text-blue-600"> · Respuesta del cliente</span>}
                    </p>
                  </div>
                  {['high', 'urgent'].includes(ticket.priority) && <Pill tone={TICKET_PRIORITY[ticket.priority].tone}>{TICKET_PRIORITY[ticket.priority].label}</Pill>}
                  <Pill tone={TICKET_STATUS[ticket.status]?.tone}>{ticketStatusLabel(ticket.status, 'support')}</Pill>
                  <ChevronRight className="size-4 shrink-0 text-gray-300 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TicketDetail({ ticketId, onBack }) {
  const [state, setState] = useState({ loading: true, ticket: null, messages: [] });
  const [screenshotUrl, setScreenshotUrl] = useState(null);
  const [reply, setReply] = useState('');
  const [internal, setInternal] = useState(false);
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const detail = await getTicketDetail(ticketId);
      setState({ loading: false, ...detail });
      getTicketScreenshotUrl(detail.ticket).then(setScreenshotUrl).catch(() => setScreenshotUrl(null));
    } catch (error) {
      console.error(error);
      toast.error('No se pudo abrir el ticket');
      setState((prev) => ({ ...prev, loading: false }));
    }
  }, [ticketId]);

  useEffect(() => { load(); }, [load]);

  const change = async (patch, message) => {
    setSaving(true);
    try {
      const ticket = await updateTicket(ticketId, patch);
      setState((prev) => ({ ...prev, ticket }));
      toast.success(message);
    } catch (error) {
      console.error(error);
      toast.error('No se pudo guardar el cambio');
    } finally {
      setSaving(false);
    }
  };

  const send = async (event) => {
    event.preventDefault();
    if (!reply.trim()) return;
    setSending(true);
    try {
      await addTicketMessage(ticketId, reply, { asSupport: true, internal });
      // Al responder al cliente, el ticket queda esperando su respuesta (si estaba abierto o en revisión).
      if (!internal && ['open', 'in_review'].includes(state.ticket?.status)) {
        await updateTicket(ticketId, { status: 'waiting_customer' });
      }
      setReply('');
      await load();
      toast.success(internal ? 'Nota interna guardada' : 'Respuesta enviada');
    } catch (error) {
      console.error(error);
      toast.error('No se pudo enviar');
    } finally {
      setSending(false);
    }
  };

  const { ticket, messages } = state;
  if (state.loading || !ticket) {
    return <div className="flex justify-center py-14"><Loader2 className="size-6 animate-spin text-gray-400" aria-label="Cargando ticket" /></div>;
  }
  const errors = Array.isArray(ticket.client_errors) ? ticket.client_errors : [];

  return (
    <div className="space-y-5">
      <div>
        <Button variant="ghost" size="sm" onClick={onBack} className="-ml-3 text-gray-600 hover:text-gray-950">
          <ArrowLeft className="size-4" aria-hidden="true" /> Tickets
        </Button>
        <div className="mt-2 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold tabular-nums text-gray-500">{ticketNumber(ticket)} · {TICKET_CATEGORIES[ticket.category]}</p>
            <h3 className="mt-0.5 text-[22px] font-semibold leading-tight tracking-[-0.01em] text-gray-950">{ticket.subject}</h3>
            <p className="mt-1 text-[13px] text-gray-500">
              {ticket.created_by_name || 'Usuario'}{ticket.created_by_role ? ` (${ROLE_LABELS[ticket.created_by_role] || ticket.created_by_role})` : ''} · {fullDate(ticket.created_at)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="ticket-status">Estado</label>
            <select id="ticket-status" value={ticket.status} disabled={saving}
              onChange={(e) => change({ status: e.target.value }, `Estado: ${ticketStatusLabel(e.target.value, 'support')}`)}
              className="h-10 rounded-full bg-white px-4 text-[14px] font-medium ring-1 ring-black/[0.1] focus:ring-2 focus:ring-black">
              {Object.keys(TICKET_STATUS).map((s) => <option key={s} value={s}>{ticketStatusLabel(s, 'support')}</option>)}
            </select>
            <label className="sr-only" htmlFor="ticket-priority">Prioridad</label>
            <select id="ticket-priority" value={ticket.priority} disabled={saving}
              onChange={(e) => change({ priority: e.target.value }, `Prioridad: ${TICKET_PRIORITY[e.target.value].label}`)}
              className="h-10 rounded-full bg-white px-4 text-[14px] font-medium ring-1 ring-black/[0.1] focus:ring-2 focus:ring-black">
              {Object.entries(TICKET_PRIORITY).map(([p, meta]) => <option key={p} value={p}>Prioridad {meta.label.toLowerCase()}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Conversación */}
        <section aria-label="Conversación" className="flex min-w-0 flex-col rounded-2xl bg-[#f5f5f7] p-4">
          <ol className="space-y-3">
            {messages.map((message) => {
              const fromSupport = message.author_kind === 'support';
              return (
                <li key={message.id} className={cn('flex flex-col', fromSupport ? 'items-end' : 'items-start')}>
                  <div className={cn('max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[14px] leading-5',
                    message.is_internal ? 'rounded-br-md bg-amber-50 text-amber-950 ring-1 ring-amber-200'
                      : fromSupport ? 'rounded-br-md bg-gray-950 text-white' : 'rounded-bl-md bg-white text-gray-950')}>
                    {message.is_internal && <span className="mb-1 block text-[11px] font-semibold text-amber-700">Nota interna · el negocio no la ve</span>}
                    {message.body}
                  </div>
                  <span className="mt-1 px-1 text-[11px] text-gray-500">{message.author_name} · {fullDate(message.created_at)}</span>
                </li>
              );
            })}
          </ol>
          <form onSubmit={send} className="mt-4 space-y-2 border-t border-black/[0.06] pt-4">
            <label className="sr-only" htmlFor="ticket-reply">{internal ? 'Nota interna' : 'Respuesta al negocio'}</label>
            <textarea id="ticket-reply" value={reply} onChange={(e) => setReply(e.target.value)} rows={3} maxLength={5000}
              placeholder={internal ? 'Nota interna (solo la ve FoodHub)' : 'Respuesta para el negocio'}
              className={cn('w-full resize-y rounded-xl bg-white px-3.5 py-2.5 text-[14px] leading-5 outline-none ring-1 focus:ring-2 focus:ring-black',
                internal ? 'ring-amber-300' : 'ring-black/[0.08]')} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-[13px] text-gray-700">
                <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} className="size-4 accent-black" />
                Nota interna
              </label>
              <Button type="submit" loading={sending} loadingText="Enviando…" disabled={!reply.trim()}>
                <Send className="size-4" aria-hidden="true" /> {internal ? 'Guardar nota' : 'Responder'}
              </Button>
            </div>
            {!internal && ['open', 'in_review'].includes(ticket.status) && (
              <p className="text-[12px] text-gray-500">Al responder, el ticket pasa a “Esperando al cliente”.</p>
            )}
          </form>
        </section>

        {/* Contexto técnico */}
        <aside aria-label="Contexto técnico" className="space-y-4">
          <div className="rounded-2xl bg-[#f5f5f7] p-4">
            <h4 className="text-[13px] font-semibold text-gray-950">Contexto técnico</h4>
            <dl className="mt-3 space-y-2.5 text-[13px]">
              <ContextRow label="Pantalla" value={ticket.page_path} mono copy />
              <ContextRow label="Navegador" value={ticket.user_agent ? describeUserAgent(ticket.user_agent) : null} title={ticket.user_agent} />
              <ContextRow label="Versión de FoodHub" value={ticket.app_version} mono copy />
              <ContextRow label="Commit de la solución" value={ticket.resolution_commit} mono copy />
            </dl>
          </div>

          <div className="rounded-2xl bg-[#f5f5f7] p-4">
            <h4 className="text-[13px] font-semibold text-gray-950">Errores recientes {errors.length > 0 && <span className="text-red-600">({errors.length})</span>}</h4>
            {errors.length === 0 ? (
              <p className="mt-2 text-[13px] text-gray-500">No se registraron errores en la sesión.</p>
            ) : (
              <ol className="mt-2 space-y-2">
                {errors.slice().reverse().map((error, index) => (
                  <li key={`${error.at}-${index}`} className="rounded-xl bg-white p-2.5">
                    <p className="break-words font-mono text-[12px] leading-4 text-red-700">{error.message}</p>
                    <p className="mt-1 text-[11px] text-gray-500">{error.path} · {fullDate(error.at)}</p>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="rounded-2xl bg-[#f5f5f7] p-4">
            <h4 className="text-[13px] font-semibold text-gray-950">Captura</h4>
            {screenshotUrl ? (
              <a href={screenshotUrl} target="_blank" rel="noreferrer" className="group relative mt-2 block overflow-hidden rounded-xl ring-1 ring-black/5 focus-visible:outline-2 focus-visible:outline-black">
                <img src={screenshotUrl} alt={`Captura del ticket ${ticketNumber(ticket)}`} className="max-h-56 w-full bg-white object-cover object-top" />
                <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-[12px] font-semibold text-gray-950 opacity-0 transition-opacity group-hover:opacity-100">
                  <ExternalLink className="size-3.5" aria-hidden="true" /> Abrir
                </span>
              </a>
            ) : (
              <p className="mt-2 text-[13px] text-gray-500">Sin captura.</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function ContextRow({ label, value, mono, copy, title }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-gray-500">{label}</dt>
      <dd className="mt-0.5 flex items-center gap-1 text-gray-950" title={title}>
        <span className={cn('min-w-0 break-all', mono && 'font-mono text-[12px]')}>{value || '—'}</span>
        {copy && value && <CopyButton value={value} label={`Copiar ${label.toLowerCase()}`} />}
      </dd>
    </div>
  );
}
