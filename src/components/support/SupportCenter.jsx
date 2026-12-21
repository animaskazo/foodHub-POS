import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, ImageOff, LifeBuoy, Loader2, Plus, Send, X } from 'lucide-react';
import { toast } from 'sonner';
import { toBlob } from 'html-to-image';
import BottomSheet from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/IconButton';
import { cn } from '@/lib/utils';
import { useAuth } from '@/components/AuthContext';
import { SUPPORT_OPEN_EVENT } from './openSupport';
import {
  addTicketMessage, collectTicketContext, createSupportTicket, getTicketDetail, listOrgTickets,
} from '@/services/supportService';
import {
  TICKET_CATEGORIES, TICKET_STATUS, isTicketOpen, relativeTime, ticketNumber, ticketStatusLabel,
} from '@/utils/support';

const SEEN_KEY = 'foodhub-support-seen';


const TONES = {
  blue: 'bg-blue-50 text-blue-700',
  amber: 'bg-amber-50 text-amber-800',
  purple: 'bg-purple-50 text-purple-700',
  green: 'bg-emerald-50 text-emerald-700',
  gray: 'bg-gray-100 text-gray-600',
};

function StatusPill({ status }) {
  return (
    <span className={cn('inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[12px] font-semibold', TONES[TICKET_STATUS[status]?.tone || 'gray'])}>
      {ticketStatusLabel(status)}
    </span>
  );
}

// Respuestas de FoodHub que el usuario todavía no abrió (se recuerda en este equipo).
const readSeen = () => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}'); } catch { return {}; } };
const markSeen = (ticket) => {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify({ ...readSeen(), [ticket.id]: ticket.last_message_at })); } catch { /* sin almacenamiento */ }
};
const hasUnseenReply = (ticket, seen) => ticket.last_reply_by === 'support' && seen[ticket.id] !== ticket.last_message_at;

// Captura de la pantalla de atrás, sin el propio panel ni los botones de soporte.
async function captureScreen() {
  try {
    const timeout = new Promise((resolve) => setTimeout(() => resolve(null), 8000));
    return await Promise.race([timeout, toBlob(document.body, {
      cacheBust: true,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
      filter: (node) => !(node instanceof Element && node.hasAttribute('data-capture-ignore')),
    })]);
  } catch (error) {
    console.warn('No se pudo tomar la captura para el ticket', error);
    return null;
  }
}

export default function SupportCenter() {
  const { user, organization } = useAuth();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState('list');
  const [activeId, setActiveId] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [capture, setCapture] = useState({ blob: null, url: null, pending: false });
  const contextRef = useRef(null);

  const loadTickets = useCallback(async () => {
    if (!organization?.id) return;
    setLoadingList(true);
    try { setTickets(await listOrgTickets(organization.id)); }
    catch (error) { console.error(error); toast.error('No se pudieron cargar tus tickets'); }
    finally { setLoadingList(false); }
  }, [organization?.id]);

  const startNewTicket = useCallback(async () => {
    // La pantalla y la captura se toman al abrir el formulario: es lo que el usuario estaba viendo.
    contextRef.current = collectTicketContext();
    setCapture((prev) => { if (prev.url) URL.revokeObjectURL(prev.url); return { blob: null, url: null, pending: true }; });
    setView('new');
    const blob = await captureScreen();
    setCapture({ blob, url: blob ? URL.createObjectURL(blob) : null, pending: false });
  }, []);

  useEffect(() => {
    const onOpen = (event) => {
      setOpen(true);
      if (event.detail?.view === 'new') startNewTicket();
      else setView('list');
    };
    window.addEventListener(SUPPORT_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(SUPPORT_OPEN_EVENT, onOpen);
  }, [startNewTicket]);

  useEffect(() => { if (open) loadTickets(); }, [open, loadTickets]);

  if (!user || !organization?.id) return null;

  const close = () => setOpen(false);
  const openTicket = (ticket) => { markSeen(ticket); setActiveId(ticket.id); setView('ticket'); };

  return (
    <BottomSheet isOpen={open} onClose={close} labelledBy="support-title" width="sm:max-w-2xl sm:h-[min(760px,92dvh)]">
      {({ dragHandlers }) => (
        <div className="flex min-h-0 flex-1 flex-col">
          {view === 'list' && (
            <TicketList tickets={tickets} loading={loadingList} dragHandlers={dragHandlers} onClose={close}
              onNew={startNewTicket} onOpenTicket={openTicket} />
          )}
          {view === 'new' && (
            <NewTicketForm organizationId={organization.id} capture={capture} contextRef={contextRef} dragHandlers={dragHandlers}
              onBack={() => setView('list')}
              onCreated={(ticket) => { loadTickets(); markSeen(ticket); setActiveId(ticket.id); setView('ticket'); }} />
          )}
          {view === 'ticket' && activeId && (
            <TicketThread ticketId={activeId} dragHandlers={dragHandlers}
              onBack={() => { setView('list'); loadTickets(); }} />
          )}
        </div>
      )}
    </BottomSheet>
  );
}

function SheetHeader({ title, onBack, onClose, dragHandlers, children }) {
  return (
    <div className="shrink-0 touch-none px-5 pb-3 pt-2 sm:pt-5" {...dragHandlers}>
      <div className="flex items-center gap-2">
        {onBack && (
          <IconButton label="Volver" onClick={onBack} className="-ml-2 text-gray-950">
            <ArrowLeft aria-hidden="true" />
          </IconButton>
        )}
        <h2 id="support-title" className="min-w-0 flex-1 truncate text-[20px] font-bold tracking-[-0.01em] text-gray-950">{title}</h2>
        {onClose && (
          <IconButton label="Cerrar" onClick={onClose} className="-mr-2 text-gray-950">
            <X aria-hidden="true" />
          </IconButton>
        )}
      </div>
      {children}
    </div>
  );
}

function TicketList({ tickets, loading, onNew, onOpenTicket, onClose, dragHandlers }) {
  const seen = readSeen();
  const openTickets = tickets.filter((t) => isTicketOpen(t.status));
  const pastTickets = tickets.filter((t) => !isTicketOpen(t.status));
  return (
    <>
      <SheetHeader title="Ayuda y soporte" onClose={onClose} dragHandlers={dragHandlers}>
        <p className="mt-1 text-[14px] leading-5 text-gray-500">Cuéntanos qué pasó y te respondemos aquí mismo. Todos en tu negocio pueden ver estos tickets.</p>
      </SheetHeader>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <Button className="w-full" size="lg" onClick={onNew}>
          <Plus className="size-4" aria-hidden="true" /> Nuevo ticket
        </Button>
        {loading && tickets.length === 0 ? (
          <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-gray-400" aria-label="Cargando tickets" /></div>
        ) : tickets.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <LifeBuoy className="size-6 text-gray-950" aria-hidden="true" />
            <p className="text-[14px] text-gray-500">Aún no hay tickets. Si algo no funciona o tienes una duda, crea uno.</p>
          </div>
        ) : (
          <>
            {openTickets.length > 0 && <TicketGroup title="En curso" tickets={openTickets} seen={seen} onOpenTicket={onOpenTicket} />}
            {pastTickets.length > 0 && <TicketGroup title="Resueltos y cerrados" tickets={pastTickets} seen={seen} onOpenTicket={onOpenTicket} />}
          </>
        )}
      </div>
    </>
  );
}

function TicketGroup({ title, tickets, seen, onOpenTicket }) {
  return (
    <section className="mt-5">
      <h3 className="mb-1.5 px-4 text-[13px] font-medium text-gray-500">{title}</h3>
      <ul className="overflow-hidden rounded-2xl bg-white">
        {tickets.map((ticket, index) => {
          const unseen = hasUnseenReply(ticket, seen);
          return (
            <li key={ticket.id}>
              <button type="button" onClick={() => onOpenTicket(ticket)}
                className="flex w-full items-center pl-4 text-left transition-colors active:bg-black/[0.05] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black">
                <div className={cn('flex min-w-0 flex-1 items-center gap-3 py-3 pr-3', index > 0 && 'border-t border-black/[0.06]')}>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-[15px] font-semibold text-gray-950">
                      {unseen && <span className="size-2 shrink-0 rounded-full bg-blue-600" aria-label="Nueva respuesta de FoodHub" role="img" />}
                      <span className="truncate">{ticket.subject}</span>
                    </p>
                    <p className="mt-0.5 truncate text-[12px] text-gray-500">
                      <span className="tabular-nums">{ticketNumber(ticket)}</span> · {relativeTime(ticket.last_message_at)}
                    </p>
                  </div>
                  <StatusPill status={ticket.status} />
                  <ChevronRight className="size-4 shrink-0 text-gray-300" aria-hidden="true" />
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function NewTicketForm({ organizationId, capture, contextRef, onBack, onCreated, dragHandlers }) {
  const [category, setCategory] = useState('error');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [attach, setAttach] = useState(true);
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState({});

  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = {
      subject: subject.trim() ? null : 'Escribe un título corto.',
      description: description.trim().length >= 5 ? null : 'Cuéntanos qué pasó.',
    };
    setErrors(nextErrors);
    if (nextErrors.subject || nextErrors.description) return;
    setSending(true);
    try {
      const ticket = await createSupportTicket({
        organizationId, subject, category, description,
        screenshot: attach ? capture.blob : null,
        context: contextRef.current || collectTicketContext(),
      });
      toast.success(`Ticket ${ticketNumber(ticket)} enviado`);
      onCreated(ticket);
    } catch (error) {
      console.error(error);
      toast.error('No se pudo enviar el ticket. Intenta nuevamente.');
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
      <SheetHeader title="Nuevo ticket" onBack={onBack} dragHandlers={dragHandlers} />
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
        <div role="radiogroup" aria-label="Tipo de ticket" className="grid grid-cols-3 gap-1 rounded-2xl bg-black/[0.06] p-1">
          {Object.entries(TICKET_CATEGORIES).map(([value, label]) => (
            <button key={value} type="button" role="radio" aria-checked={category === value} onClick={() => setCategory(value)}
              className={cn('rounded-xl px-2 py-2 text-[13px] font-semibold leading-4 transition-colors focus-visible:outline-2 focus-visible:outline-black',
                category === value ? 'bg-white text-gray-950 shadow-sm' : 'text-gray-600')}>
              {label}
            </button>
          ))}
        </div>

        <div className="overflow-hidden rounded-2xl bg-white">
          <label className="block px-4 pb-3 pt-2.5">
            <span className="text-[12px] font-medium text-gray-500">Título</span>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={140} data-autofocus
              placeholder="Ej: No se imprime la comanda" aria-invalid={!!errors.subject}
              className="mt-0.5 block w-full bg-transparent text-[16px] text-gray-950 outline-none placeholder:text-gray-400" />
          </label>
          <label className="block border-t border-black/[0.06] px-4 pb-3 pt-2.5">
            <span className="text-[12px] font-medium text-gray-500">Qué pasó</span>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={5} maxLength={5000}
              placeholder="Qué estabas haciendo, qué esperabas que pasara y qué pasó." aria-invalid={!!errors.description}
              className="mt-0.5 block w-full resize-none bg-transparent text-[16px] leading-6 text-gray-950 outline-none placeholder:text-gray-400" />
          </label>
        </div>
        {(errors.subject || errors.description) && (
          <p role="alert" className="px-4 text-[13px] text-red-600">{errors.subject || errors.description}</p>
        )}

        <div className="overflow-hidden rounded-2xl bg-white">
          <label className="flex items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium text-gray-950">Adjuntar captura de la pantalla</span>
              <span className="block text-[12px] text-gray-500">La que tenías abierta al crear el ticket. Solo la ve FoodHub y tu negocio.</span>
            </span>
            <input type="checkbox" checked={attach} onChange={(e) => setAttach(e.target.checked)} className="size-5 accent-black" />
          </label>
          {attach && (
            <div className="border-t border-black/[0.06] p-3">
              {capture.pending ? (
                <div className="flex h-28 items-center justify-center gap-2 rounded-xl bg-[#f2f2f7] text-[13px] text-gray-500">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Tomando captura…
                </div>
              ) : capture.url ? (
                <img src={capture.url} alt="Captura que se adjuntará" className="max-h-40 w-full rounded-xl bg-[#f2f2f7] object-contain object-top ring-1 ring-black/5" />
              ) : (
                <div className="flex h-20 items-center justify-center gap-2 rounded-xl bg-[#f2f2f7] text-[13px] text-gray-500">
                  <ImageOff className="size-4" aria-hidden="true" /> No se pudo tomar la captura. El ticket se envía igual.
                </div>
              )}
            </div>
          )}
        </div>
        <p className="px-4 text-[12px] leading-4 text-gray-500">
          Para encontrar el problema más rápido, se adjuntan también la pantalla en que estabas, tu navegador y la versión de FoodHub.
        </p>
      </div>
      <div className="shrink-0 border-t border-black/[0.06] bg-[#f2f2f7] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        <Button type="submit" size="lg" className="w-full" loading={sending} loadingText="Enviando…" disabled={capture.pending && attach}>
          <Send className="size-4" aria-hidden="true" /> Enviar ticket
        </Button>
      </div>
    </form>
  );
}

function TicketThread({ ticketId, onBack, dragHandlers }) {
  const [state, setState] = useState({ loading: true, ticket: null, messages: [] });
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const detail = await getTicketDetail(ticketId);
      setState({ loading: false, ...detail });
      markSeen(detail.ticket);
    } catch (error) {
      console.error(error);
      toast.error('No se pudo abrir el ticket');
      setState((prev) => ({ ...prev, loading: false }));
    }
  }, [ticketId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [state.messages.length]);

  const send = async (event) => {
    event.preventDefault();
    if (!reply.trim()) return;
    setSending(true);
    try {
      await addTicketMessage(ticketId, reply);
      setReply('');
      await load();
    } catch (error) {
      console.error(error);
      toast.error('No se pudo enviar tu mensaje');
    } finally {
      setSending(false);
    }
  };

  const { ticket, messages } = state;
  const closed = ticket?.status === 'closed';

  return (
    <>
      <SheetHeader title={ticket ? ticket.subject : 'Ticket'} onBack={onBack} dragHandlers={dragHandlers}>
        {ticket && (
          <p className="mt-1 flex items-center gap-2 text-[13px] text-gray-500">
            <span className="tabular-nums">{ticketNumber(ticket)}</span> · {TICKET_CATEGORIES[ticket.category]} <StatusPill status={ticket.status} />
          </p>
        )}
      </SheetHeader>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {state.loading ? (
          <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-gray-400" aria-label="Cargando ticket" /></div>
        ) : (
          <ol className="space-y-3">
            {messages.map((message) => {
              const mine = message.author_kind === 'customer';
              return (
                <li key={message.id} className={cn('flex flex-col', mine ? 'items-end' : 'items-start')}>
                  <div className={cn('max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[15px] leading-5',
                    mine ? 'rounded-br-md bg-gray-950 text-white' : 'rounded-bl-md bg-white text-gray-950')}>
                    {message.body}
                  </div>
                  <span className="mt-1 px-1 text-[11px] text-gray-500">{message.author_name} · {relativeTime(message.created_at)}</span>
                </li>
              );
            })}
            {ticket?.status === 'resolved' && (
              <li className="rounded-2xl bg-emerald-50 px-4 py-3 text-[13px] text-emerald-800">
                Marcamos este ticket como resuelto. Si el problema sigue, respóndenos aquí y lo reabrimos.
              </li>
            )}
            <li ref={endRef} aria-hidden="true" />
          </ol>
        )}
      </div>
      <div className="shrink-0 border-t border-black/[0.06] bg-[#f2f2f7] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        {closed ? (
          <p className="text-center text-[13px] text-gray-500">Este ticket está cerrado. Si necesitas algo más, crea un ticket nuevo.</p>
        ) : (
          <form onSubmit={send} className="flex items-end gap-2">
            <label className="sr-only" htmlFor="support-reply">Tu respuesta</label>
            <textarea id="support-reply" value={reply} onChange={(e) => setReply(e.target.value)} rows={1} maxLength={5000}
              placeholder="Escribe una respuesta"
              className="max-h-32 min-h-11 flex-1 resize-none rounded-[22px] bg-white px-4 py-2.5 text-[16px] leading-6 outline-none ring-1 ring-black/[0.08] focus:ring-2 focus:ring-black" />
            <Button type="submit" size="icon" disabled={sending || !reply.trim()} aria-label="Enviar respuesta" aria-busy={sending || undefined}>
              {sending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
            </Button>
          </form>
        )}
      </div>
    </>
  );
}
