import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, CircleAlert, Copy, Mail, Pencil, RefreshCw, Send, Users } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/AuthContext';
import { Button } from '@/components/ui/button';
import ConfirmModal from '@/components/ui/ConfirmModal';
import { SectionLoader } from '@/components/ui/Spinner';
import EmailEditor from '@/components/marketing/EmailEditor';
import CampaignStepper from '@/components/marketing/CampaignStepper';
import EmailPreview from '@/components/marketing/EmailPreview';
import AudiencePicker from '@/components/marketing/AudiencePicker';
import { cn } from '@/lib/utils';
import {
  continueCampaign, duplicateCampaign, getAudienceCustomers, getCampaign, getEmailBrand, getRecipients,
  isMarketingNotEnabled, retryFailedRecipients, sendTestEmail, startCampaign, updateCampaign,
} from '@/services/marketingService';
import { audienceRecipientCount, CAMPAIGN_STATUS, splitAudience } from '@/utils/marketing';
import { hasContent, MAX_PREHEADER_LENGTH, MAX_SUBJECT_LENGTH } from '../../supabase/functions/_shared/marketing-email.js';

const STEPS = [
  { value: 'content', label: 'Contenido', description: 'Escribe el correo. A la derecha ves cómo lo recibirán tus clientes.' },
  { value: 'audience', label: 'Asunto y destinatarios', description: 'Elige el asunto y a quiénes les llegará.' },
  { value: 'review', label: 'Revisar y enviar', description: 'Confirma que todo esté listo y envía la campaña.' },
];
const EDITABLE = ['name', 'subject', 'preheader', 'content', 'audience'];
const SAVE_DELAY = 800;
const dateTime = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short' });

const pickDraft = (campaign) => Object.fromEntries(EDITABLE.map((key) => [key, campaign[key]]));

function TextField({ id, label, hint, value, onChange, maxLength, placeholder }) {
  const near = maxLength && value.length > maxLength * 0.8;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-semibold text-gray-900">{label}</label>
        {near && <span className="text-xs tabular-nums text-gray-500">{value.length}/{maxLength}</span>}
      </div>
      <input id={id} value={value} maxLength={maxLength} placeholder={placeholder} onChange={(event) => onChange(event.target.value)}
        className="h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-[15px] text-gray-900 placeholder:text-gray-400 focus-visible:outline-2 focus-visible:outline-black" />
      {hint && <p className="text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

// Una fila de bandeja de entrada, como la ve el cliente. {{nombre}} se muestra con un nombre de ejemplo.
function InboxPreview({ brand, subject, preheader }) {
  const sample = (text) => (text || '').replaceAll('{{nombre}}', 'Camila').trim();
  return (
    <p className="truncate rounded-xl bg-gray-50 px-4 py-3 text-sm" aria-label="Así se verá en la bandeja de entrada">
      <span className="font-semibold text-gray-900">{brand?.name}</span>
      <span className="mx-2 text-gray-300" aria-hidden="true">|</span>
      <span className={subject.trim() ? 'font-semibold text-gray-900' : 'italic text-gray-400'}>{sample(subject) || 'Sin asunto'}</span>
      {preheader.trim() && <span className="text-gray-500"> – {sample(preheader)}</span>}
    </p>
  );
}

function SaveIndicator({ state }) {
  const text = { saving: 'Guardando…', saved: 'Guardado', error: 'No se pudo guardar' }[state];
  if (!text) return null;
  return <span role="status" className={cn('text-sm', state === 'error' ? 'font-medium text-red-700' : 'text-gray-500')}>{text}</span>;
}

function CheckRow({ ok, title, detail, action }) {
  const Icon = ok ? CheckCircle2 : CircleAlert;
  return (
    <li className="flex items-start gap-3 py-3">
      <Icon className={cn('mt-0.5 size-5 shrink-0', ok ? 'text-emerald-600' : 'text-amber-600')} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-gray-900">{title}</p>
        <p className="text-sm text-gray-500">{detail}</p>
      </div>
      {action}
    </li>
  );
}

function SendingReport({ campaign, recipients, onRetry, onContinue, busy }) {
  const total = campaign.recipient_count || 0;
  const done = campaign.sent_count + campaign.failed_count;
  const percent = total ? Math.round((done / total) * 100) : 0;
  const failed = recipients.filter((row) => row.status === 'failed');
  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-3 divide-x divide-gray-200 rounded-2xl border border-gray-200 bg-white">
        {[['Destinatarios', total], ['Enviados', campaign.sent_count], ['Con error', campaign.failed_count]].map(([label, value]) => (
          <div key={label} className="px-4 py-4 sm:px-6">
            <dt className="text-sm text-gray-500">{label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{value}</dd>
          </div>
        ))}
      </dl>

      {campaign.status === 'sending' && (
        <div className="space-y-3 rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-gray-900">{busy ? 'Enviando…' : 'Envío en pausa'}</span>
            <span className="tabular-nums text-gray-500">{done} de {total}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Progreso del envío">
            <div className="h-full rounded-full bg-gray-900 transition-[width] duration-500 motion-reduce:transition-none" style={{ width: `${percent}%` }} />
          </div>
          {!busy && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-gray-500">Quedan correos por enviar. Mantén esta página abierta hasta que termine.</p>
              <Button size="sm" onClick={onContinue}><Send className="size-4" aria-hidden="true" /> Continuar envío</Button>
            </div>
          )}
        </div>
      )}

      {failed.length > 0 && campaign.status !== 'sending' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p>{failed.length === 1 ? 'Un correo no se pudo enviar.' : `${failed.length} correos no se pudieron enviar.`}</p>
          <Button size="sm" variant="outline" onClick={onRetry} loading={busy} loadingText="Reintentando…">
            <RefreshCw className="size-4" aria-hidden="true" /> Reintentar
          </Button>
        </div>
      )}

      {recipients.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
          <h2 className="border-b border-gray-200 px-5 py-3 text-sm font-semibold text-gray-900">Destinatarios</h2>
          <ul className="max-h-[420px] divide-y divide-gray-100 overflow-y-auto">
            {recipients.map((row) => (
              <li key={row.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-gray-900">{row.recipient_name || row.email}</span>
                  {row.recipient_name && <span className="block truncate text-gray-500">{row.email}</span>}
                  {row.status === 'failed' && row.last_error && <span className="block truncate text-xs text-red-700">{row.last_error}</span>}
                </span>
                <span className={cn('shrink-0 text-xs font-semibold',
                  row.status === 'sent' ? 'text-emerald-700' : row.status === 'failed' ? 'text-red-700' : 'text-gray-500')}>
                  {{ sent: 'Enviado', failed: 'Error', pending: 'Pendiente', processing: 'Enviando' }[row.status]}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function MarketingCampaignView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { organization } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [campaign, setCampaign] = useState(null);
  const [draft, setDraft] = useState(null);
  const [brand, setBrand] = useState(null);
  const [audience, setAudience] = useState(null);
  const [recipients, setRecipients] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [saveState, setSaveState] = useState('idle');
  const [testing, setTesting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const lastSaved = useRef('');
  const pending = useRef(null);
  const timer = useRef(null);
  const orgId = organization?.id;
  const step = STEPS.some((item) => item.value === searchParams.get('step')) ? searchParams.get('step') : 'content';
  const currentIndex = STEPS.findIndex((item) => item.value === step);
  const setStep = (value) => setSearchParams((params) => { params.set('step', value); return params; }, { replace: true });

  useEffect(() => {
    if (!orgId) return undefined;
    let active = true;
    Promise.all([getCampaign(id), getEmailBrand(orgId), getAudienceCustomers(orgId)])
      .then(async ([row, brandData, customers]) => {
        if (!active) return;
        if (!row) { setLoadError('No encontramos esta campaña.'); return; }
        setCampaign(row);
        setDraft(pickDraft(row));
        lastSaved.current = JSON.stringify(pickDraft(row));
        setBrand(brandData);
        setAudience(splitAudience(customers));
        if (row.status !== 'draft') setRecipients(await getRecipients(row.id));
      })
      .catch((error) => {
        console.error(error);
        if (active) setLoadError(isMarketingNotEnabled(error) ? 'Email marketing aún no está disponible en tu cuenta.' : 'No se pudo cargar la campaña.');
      });
    return () => { active = false; };
  }, [id, orgId]);

  const isDraft = campaign?.status === 'draft';

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    const next = pending.current;
    if (!next) return true;
    pending.current = null;
    const serialized = JSON.stringify(next);
    if (serialized === lastSaved.current) return true;
    setSaveState('saving');
    try {
      await updateCampaign(id, next);
      lastSaved.current = serialized;
      setSaveState(pending.current ? 'saving' : 'saved');
      return true;
    } catch (error) {
      console.error(error);
      pending.current = pending.current || next;
      setSaveState('error');
      return false;
    }
  }, [id]);

  // Guarda solo, 0,8 s después del último cambio.
  useEffect(() => {
    if (!draft || !isDraft) return;
    if (JSON.stringify(draft) === lastSaved.current) return;
    pending.current = draft;
    setSaveState('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_DELAY);
  }, [draft, isDraft, save]);

  // Si se sale antes de que termine la espera, guarda igual.
  useEffect(() => () => { if (pending.current) save(); }, [save]);

  const update = (patch) => setDraft((current) => ({ ...current, ...patch }));
  const recipientCount = useMemo(() => (audience && draft ? audienceRecipientCount(draft.audience, audience.reachable) : 0), [audience, draft]);

  const runSending = async (first) => {
    setSending(true);
    try {
      let result = await first();
      setCampaign(result.campaign);
      while (result.remaining > 0) {
        result = await continueCampaign(id);
        setCampaign(result.campaign);
      }
      const final = result.campaign;
      if (final.status === 'sent') toast.success(`Campaña enviada a ${final.sent_count} ${final.sent_count === 1 ? 'cliente' : 'clientes'}`);
      else if (final.status === 'partial_failed') toast.warning('Campaña enviada, pero algunos correos fallaron');
      else if (final.status === 'failed') toast.error('No se pudo enviar la campaña');
    } catch (error) {
      console.error(error);
      toast.error(error.message || 'Se interrumpió el envío.');
      const fresh = await getCampaign(id).catch(() => null);
      if (fresh) setCampaign(fresh);
    } finally {
      setSending(false);
      setRecipients(await getRecipients(id).catch(() => []));
    }
  };

  const handleSend = async () => {
    setConfirming(false);
    if (!(await save())) {
      toast.error('Guarda los cambios antes de enviar. Revisa tu conexión.');
      return;
    }
    await runSending(() => startCampaign(id));
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      if (!(await save())) throw new Error('No se pudieron guardar los cambios.');
      const result = await sendTestEmail(id);
      toast.success('Correo de prueba enviado', { description: `Revisa ${result.recipient}` });
    } catch (error) {
      toast.error(error.message || 'No se pudo enviar la prueba.');
    } finally {
      setTesting(false);
    }
  };

  const handleDuplicate = async () => {
    try {
      const newId = await duplicateCampaign(campaign);
      navigate(`/marketing/${newId}`);
    } catch (error) {
      console.error(error);
      toast.error('No se pudo duplicar la campaña.');
    }
  };

  if (loadError) {
    return (
      <div className="min-h-full bg-gray-50 p-6 md:p-8">
        <div className="mx-auto max-w-3xl space-y-4">
          <Link to="/marketing" className="inline-flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-black">
            <ArrowLeft className="size-4" aria-hidden="true" /> Campañas
          </Link>
          <p className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm font-medium text-red-700">{loadError}</p>
        </div>
      </div>
    );
  }

  if (!campaign || !draft || !brand || !audience) {
    return <SectionLoader size="lg" className="min-h-[60vh]" label="Cargando campaña…" />;
  }

  const subjectOk = Boolean(draft.subject.trim());
  const contentOk = hasContent(draft.content);
  const readyToSend = subjectOk && contentOk && recipientCount > 0 && saveState !== 'error';
  const stepperSteps = [
    {
      value: 'content', label: 'Contenido', done: contentOk, warning: !contentOk,
      detail: contentOk ? 'Listo' : 'Falta el contenido',
    },
    {
      value: 'audience', label: 'Asunto y destinatarios', done: subjectOk && recipientCount > 0, warning: !subjectOk || recipientCount === 0,
      detail: !subjectOk ? 'Falta el asunto' : recipientCount ? `${recipientCount} ${recipientCount === 1 ? 'cliente' : 'clientes'}` : 'Sin destinatarios',
    },
    {
      value: 'review', label: 'Revisar y enviar', done: false, warning: false,
      detail: readyToSend ? 'Listo para enviar' : 'Completa los pasos anteriores',
    },
  ];
  const status = CAMPAIGN_STATUS[campaign.status] || CAMPAIGN_STATUS.draft;

  return (
    <div className="min-h-full bg-gray-50 px-4 py-6 md:p-8">
      <div className="mx-auto max-w-[1400px] space-y-6">
        <header className="space-y-4">
          <Link to="/marketing" className="inline-flex items-center gap-2 text-sm font-medium text-gray-600 hover:text-black">
            <ArrowLeft className="size-4" aria-hidden="true" /> Campañas
          </Link>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              {isDraft ? (
                <>
                  {/* El lápiz y el fondo al pasar el mouse indican que el nombre se puede editar; clic en el lápiz enfoca el campo. */}
                  <label htmlFor="campaign-name" title="Cambiar el nombre"
                    className="group flex min-w-0 max-w-full cursor-text items-center gap-2 rounded-lg px-1 hover:bg-white focus-within:bg-white focus-within:outline-2 focus-within:outline-black">
                    <span className="sr-only">Nombre de la campaña</span>
                    <input id="campaign-name" value={draft.name} maxLength={120} size={Math.max(draft.name.length, 8)}
                      onChange={(event) => update({ name: event.target.value })}
                      onBlur={() => { if (!draft.name.trim()) update({ name: 'Campaña sin título' }); }}
                      className="min-w-0 max-w-full bg-transparent py-1 text-2xl font-bold tracking-tight text-gray-900 outline-none field-sizing-content md:text-3xl" />
                    <Pencil className="size-5 shrink-0 text-gray-900" aria-hidden="true" />
                  </label>
                </>
              ) : (
                <h1 className="truncate text-2xl font-bold tracking-tight text-gray-900 md:text-3xl">{campaign.name}</h1>
              )}
              <span className={cn('shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold', status.className)}>{status.label}</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {isDraft ? (
                <>
                  <SaveIndicator state={saveState} />
                  <Button variant="outline" onClick={handleTest} loading={testing} loadingText="Enviando prueba…" disabled={!subjectOk || !contentOk}
                    title={!subjectOk ? 'Escribe el asunto para enviarte una prueba' : undefined}>
                    <Mail className="size-4" aria-hidden="true" /> Enviarme una prueba
                  </Button>
                  {step === 'content' && (
                    <Button onClick={() => setStep('audience')}>
                      Continuar
                    </Button>
                  )}
                </>
              ) : (
                <Button variant="outline" onClick={handleDuplicate}><Copy className="size-4" aria-hidden="true" /> Duplicar</Button>
              )}
            </div>
          </div>
          {isDraft && (
            <div className="max-w-3xl rounded-2xl border border-gray-200 bg-white px-3 py-3 sm:px-5">
              <CampaignStepper steps={stepperSteps} current={step} onChange={setStep} />
            </div>
          )}
          {isDraft && (
            <div className="pt-2">
              <h2 className="text-xl font-bold tracking-tight text-gray-900">
                <span className="mr-2 text-gray-400 tabular-nums">{currentIndex + 1}.</span>
                {STEPS[currentIndex].label}
              </h2>
              <p className="mt-1 text-sm text-gray-500">{STEPS[currentIndex].description}</p>
            </div>
          )}
        </header>

        {!isDraft && (
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,640px)]">
            <div className="space-y-4">
              {campaign.sent_at && <p className="text-sm text-gray-500">Enviada el {dateTime.format(new Date(campaign.sent_at))}.</p>}
              <SendingReport campaign={campaign} recipients={recipients} busy={sending}
                onContinue={() => runSending(() => continueCampaign(id))}
                onRetry={() => runSending(() => retryFailedRecipients(id))} />
            </div>
            <EmailPreview campaign={draft} brand={brand} className="xl:sticky xl:top-6 xl:self-start" />
          </div>
        )}

        {isDraft && step === 'content' && (
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,560px)]">
            <EmailEditor content={draft.content} onChange={(content) => update({ content })} brand={brand} organizationId={orgId} />
            <EmailPreview campaign={draft} brand={brand} className="xl:sticky xl:top-6 xl:self-start" />
          </div>
        )}

        {isDraft && step === 'audience' && (
          <div className="max-w-5xl space-y-5">
            <section aria-label="Asunto" className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5">
              <div className="grid gap-4 md:grid-cols-2">
                <TextField id="campaign-subject" label="Asunto" value={draft.subject} maxLength={MAX_SUBJECT_LENGTH}
                  onChange={(subject) => update({ subject })} placeholder="Ej.: 20% de descuento este fin de semana"
                  hint="Usa {{nombre}} para personalizarlo." />
                <TextField id="campaign-preheader" label="Texto de vista previa (opcional)" value={draft.preheader} maxLength={MAX_PREHEADER_LENGTH}
                  onChange={(preheader) => update({ preheader })} placeholder="Se muestra junto al asunto"
                  hint="Complementa el asunto en la bandeja." />
              </div>
              <InboxPreview brand={brand} subject={draft.subject} preheader={draft.preheader} />
            </section>

            <AudiencePicker audience={draft.audience} onChange={(value) => update({ audience: value })}
              reachable={audience.reachable} withoutEmail={audience.withoutEmail} unsubscribed={audience.unsubscribed} />

            {/* Resumen fijo: siempre se ve a cuántos llega y qué falta, aunque la lista sea larga. */}
            <div className="sticky bottom-4 z-10 flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white/95 px-5 py-3 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm" aria-live="polite">
                {!subjectOk
                  ? <span className="font-medium text-amber-700">Escribe el asunto para continuar.</span>
                  : !recipientCount
                    ? <span className="font-medium text-amber-700">Elige al menos un cliente para continuar.</span>
                    : <>Se enviará a <span className="font-semibold text-gray-900">{recipientCount} {recipientCount === 1 ? 'cliente' : 'clientes'}</span>.</>}
              </p>
              <Button onClick={() => setStep('review')} disabled={!recipientCount || !subjectOk}>Revisar y enviar</Button>
            </div>
          </div>
        )}

        {isDraft && step === 'review' && (
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,640px)]">
            <div className="space-y-5">
              <div className="rounded-2xl border border-gray-200 bg-white px-5">
                <ul className="divide-y divide-gray-100">
                  <CheckRow ok={subjectOk} title="Asunto" detail={subjectOk ? draft.subject : 'Falta escribir el asunto.'}
                    action={!subjectOk && <Button size="sm" variant="outline" onClick={() => setStep('audience')}>Escribir</Button>} />
                  <CheckRow ok={contentOk} title="Contenido" detail={contentOk ? 'El correo tiene contenido.' : 'El correo está vacío.'}
                    action={!contentOk && <Button size="sm" variant="outline" onClick={() => setStep('content')}>Editar</Button>} />
                  <CheckRow ok={recipientCount > 0} title="Destinatarios"
                    detail={recipientCount ? `${recipientCount} ${recipientCount === 1 ? 'cliente recibirá' : 'clientes recibirán'} este correo.` : 'No hay clientes elegidos con correo válido.'}
                    action={<Button size="sm" variant="outline" onClick={() => setStep('audience')}><Users className="size-4" aria-hidden="true" /> Cambiar</Button>} />
                  <CheckRow ok title="Remitente" detail={`${brand.name} <hola@digital-solutions.work>. Las respuestas llegan al correo de tu negocio.`} />
                  <CheckRow ok title="Enlace para darse de baja" detail="Se agrega solo al pie de cada correo, como exige la ley." />
                </ul>
              </div>
              <div className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-gray-500">Una vez enviada, la campaña no se puede editar ni cancelar.</p>
                <Button size="lg" onClick={() => setConfirming(true)} disabled={!readyToSend || sending} loading={sending} loadingText="Enviando…">
                  <Send className="size-4" aria-hidden="true" /> Enviar a {recipientCount} {recipientCount === 1 ? 'cliente' : 'clientes'}
                </Button>
              </div>
            </div>
            <EmailPreview campaign={draft} brand={brand} className="xl:sticky xl:top-6 xl:self-start" />
          </div>
        )}
      </div>

      <ConfirmModal isOpen={confirming} onClose={() => setConfirming(false)} onConfirm={handleSend} icon={Send}
        title={`¿Enviar a ${recipientCount} ${recipientCount === 1 ? 'cliente' : 'clientes'}?`}
        description={`"${draft.subject}" se enviará ahora. No se puede deshacer.`}
        confirmLabel="Enviar campaña" />
    </div>
  );
}
