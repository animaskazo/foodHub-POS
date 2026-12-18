import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, Check, Copy, Download, Mail, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { SectionLoader } from '@/components/ui/Spinner';
import { cn } from '@/lib/utils';
import EmailPreview from '@/components/marketing/EmailPreview';
import { getCampaignDeliveries, getEmailBrand, getOrgMarketingOverview, isMarketingNotEnabled } from '@/services/marketingService';
import { CAMPAIGN_STATUS, deliveriesToCsv, summarizeDeliveries, summarizeMarketing } from '@/utils/marketing';

const number = (value) => (Number(value) || 0).toLocaleString('es-CL');
const percent = (value) => (value == null ? '—' : `${(value * 100).toLocaleString('es-CL', { maximumFractionDigits: 1 })}%`);
const dateTime = (iso) => (iso
  ? new Date(iso).toLocaleString('es-CL', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : '—');
const duration = (from, to) => {
  if (!from || !to) return null;
  const seconds = Math.max(0, Math.round((new Date(to) - new Date(from)) / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};
const ROLE_LABEL = { owner: 'Dueño', admin: 'Administrador', manager: 'Encargado', cashier: 'Cajero', kitchen: 'Cocina' };

const DELIVERY_STATUS = {
  sent: { label: 'Enviado', className: 'bg-emerald-50 text-emerald-700' },
  failed: { label: 'Falló', className: 'bg-red-50 text-red-700' },
  processing: { label: 'Enviando', className: 'bg-blue-50 text-blue-700' },
  pending: { label: 'Pendiente', className: 'bg-gray-100 text-gray-700' },
};

function StatusBadge({ map, status }) {
  const meta = map[status] || { label: status, className: 'bg-gray-100 text-gray-700' };
  return <span className={cn('inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-semibold', meta.className)}>{meta.label}</span>;
}

function Stat({ label, value, detail, tone }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-4 py-3">
      <p className="text-xs font-medium text-gray-500">{label}</p>
      <p className={cn('mt-1 text-xl font-bold tabular-nums text-gray-900', tone)}>{value}</p>
      {detail && <p className="mt-0.5 text-xs text-gray-500">{detail}</p>}
    </div>
  );
}

function Meta({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-gray-500">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-gray-900">{children || '—'}</dd>
    </div>
  );
}

function CopyButton({ value, label }) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;
  return (
    <button type="button" title={label} aria-label={label}
      onClick={async () => {
        try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { toast.error('No se pudo copiar'); }
      }}
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 hover:text-gray-900">
      {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
    </button>
  );
}

const audienceLabel = (audience) => (audience?.mode === 'selected'
  ? `Clientes elegidos (${number(audience.customer_ids?.length)})`
  : 'Todos los clientes con correo');

function CampaignDetail({ campaign, creator, brand, unsubscribedAt, onBack }) {
  const [deliveries, setDeliveries] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      setDeliveries(await getCampaignDeliveries(campaign.id));
    } catch (err) {
      console.error(err);
      setError('No se pudieron cargar los envíos.');
    }
  }, [campaign.id]);

  useEffect(() => { load(); }, [load]);

  const stats = useMemo(() => summarizeDeliveries(deliveries || [], unsubscribedAt, campaign), [deliveries, unsubscribedAt, campaign]);
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (deliveries || []).filter((d) => {
      if (filter === 'sent' && d.status !== 'sent') return false;
      if (filter === 'failed' && d.status !== 'failed') return false;
      if (filter === 'pending' && ['sent', 'failed'].includes(d.status)) return false;
      if (filter === 'unsubscribed' && !unsubscribedAt[d.customer_id]) return false;
      if (!term) return true;
      return `${d.email} ${d.recipient_name || ''} ${d.provider_message_id || ''}`.toLowerCase().includes(term);
    });
  }, [deliveries, filter, search, unsubscribedAt]);

  const downloadCsv = () => {
    const blob = new Blob([`﻿${deliveriesToCsv(deliveries || [], unsubscribedAt)}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `envios-${campaign.name.replace(/[^\w-]+/g, '-').toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const filters = [
    { value: 'all', label: `Todos (${number(stats.total)})` },
    { value: 'sent', label: `Enviados (${number(stats.sent)})` },
    { value: 'failed', label: `Fallidos (${number(stats.failed)})` },
    { value: 'pending', label: `Pendientes (${number(stats.pending)})` },
    { value: 'unsubscribed', label: `Se dieron de baja (${number(stats.unsubscribed)})` },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <button type="button" onClick={onBack} className="mb-2 inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-gray-900">
            <ArrowLeft className="size-4" aria-hidden="true" /> Campañas
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-bold text-gray-900">{campaign.name}</h3>
            <StatusBadge map={CAMPAIGN_STATUS} status={campaign.status} />
          </div>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={load} className="inline-flex h-9 items-center gap-2 border border-gray-200 px-3.5 text-sm font-semibold text-gray-900 hover:bg-gray-50">
            <RefreshCw className="size-4" aria-hidden="true" /> Actualizar
          </button>
          <button type="button" onClick={downloadCsv} disabled={!deliveries?.length}
            className="inline-flex h-9 items-center gap-2 border border-gray-200 px-3.5 text-sm font-semibold text-gray-900 hover:bg-gray-50 disabled:opacity-40">
            <Download className="size-4" aria-hidden="true" /> Descargar CSV
          </button>
        </div>
      </div>

      <dl className="grid gap-4 rounded-xl border border-gray-200 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Meta label="Asunto">{campaign.subject}</Meta>
        <Meta label="Texto de vista previa">{campaign.preheader}</Meta>
        <Meta label="Destinatarios elegidos">{audienceLabel(campaign.audience)}</Meta>
        <Meta label="Creada por">{creator ? `${creator.full_name || 'Sin nombre'} · ${ROLE_LABEL[creator.role] || creator.role}` : null}</Meta>
        <Meta label="Creada">{dateTime(campaign.created_at)}</Meta>
        <Meta label="Última edición">{dateTime(campaign.updated_at)}</Meta>
        <Meta label="Inicio del envío">{dateTime(campaign.sending_started_at)}</Meta>
        <Meta label="Fin del envío">
          {campaign.sent_at ? `${dateTime(campaign.sent_at)}${duration(campaign.sending_started_at, campaign.sent_at) ? ` · tardó ${duration(campaign.sending_started_at, campaign.sent_at)}` : ''}` : null}
        </Meta>
        <Meta label="ID de campaña">
          <span className="inline-flex items-center gap-1 font-mono text-xs">{campaign.id}<CopyButton value={campaign.id} label="Copiar ID de campaña" /></span>
        </Meta>
      </dl>

      {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {!deliveries && !error && <SectionLoader label="Cargando envíos…" />}

      {deliveries && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Destinatarios" value={number(stats.total)} detail={campaign.recipient_count !== stats.total ? `Registrados en la campaña: ${number(campaign.recipient_count)}` : null} />
            <Stat label="Enviados" value={number(stats.sent)} detail={stats.total ? percent(stats.sent / stats.total) : null} tone="text-emerald-700" />
            <Stat label="Fallidos" value={number(stats.failed)} detail={stats.total ? percent(stats.failed / stats.total) : null} tone={stats.failed ? 'text-red-700' : undefined} />
            <Stat label="Pendientes" value={number(stats.pending)} />
            <Stat label="Con reintentos" value={number(stats.retried)} detail="Más de un intento" />
            <Stat label="Bajas desde el envío" value={number(stats.unsubscribed)} detail={stats.sent ? percent(stats.unsubscribed / stats.sent) : null} />
          </div>

          {stats.topErrors.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
              <h4 className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                <AlertTriangle className="size-4" aria-hidden="true" /> Errores más repetidos
              </h4>
              <ul className="mt-2 space-y-1.5">
                {stats.topErrors.map((item) => (
                  <li key={item.message} className="flex items-start justify-between gap-3 text-sm">
                    <span className="min-w-0 break-words font-mono text-xs text-amber-950">{item.message}</span>
                    <span className="shrink-0 font-semibold tabular-nums text-amber-900">{number(item.count)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
            <section aria-label="Envíos" className="min-w-0 overflow-hidden rounded-xl border border-gray-200">
              <div className="flex flex-col gap-3 border-b border-gray-200 p-3 lg:flex-row lg:items-center">
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar envíos">
                  {filters.map((item) => (
                    <button key={item.value} type="button" aria-pressed={filter === item.value} onClick={() => setFilter(item.value)}
                      className={cn('min-h-8 border px-3 text-xs font-semibold transition-colors',
                        filter === item.value ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 text-gray-700 hover:border-gray-400')}>
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="relative lg:ml-auto lg:w-64">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
                  <label htmlFor="deliveries-search" className="sr-only">Buscar envío</label>
                  <input id="deliveries-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)}
                    placeholder="Correo, nombre o ID de Resend"
                    className="h-9 w-full rounded-full border border-gray-200 pl-9 pr-3 text-sm focus-visible:outline-2 focus-visible:outline-black" />
                </div>
              </div>
              {visible.length ? (
                <div className="max-h-[560px] overflow-auto">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="sticky top-0 z-10 bg-gray-50 text-xs font-semibold text-gray-500">
                      <tr>
                        <th scope="col" className="px-3 py-2">Cliente</th>
                        <th scope="col" className="px-3 py-2">Estado</th>
                        <th scope="col" className="px-3 py-2 text-right">Intentos</th>
                        <th scope="col" className="px-3 py-2">Enviado</th>
                        <th scope="col" className="px-3 py-2">ID de Resend</th>
                        <th scope="col" className="px-3 py-2">Detalle</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {visible.map((d) => (
                        <tr key={d.id} className="align-top">
                          <td className="px-3 py-2.5">
                            <p className="text-sm font-medium text-gray-900">{d.email}</p>
                            {d.recipient_name && <p className="text-xs text-gray-500">{d.recipient_name}</p>}
                            {unsubscribedAt[d.customer_id] && (
                              <p className="mt-1 text-xs font-medium text-amber-700">Se dio de baja el {dateTime(unsubscribedAt[d.customer_id])}</p>
                            )}
                          </td>
                          <td className="px-3 py-2.5"><StatusBadge map={DELIVERY_STATUS} status={d.status} /></td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-gray-700">{d.attempts || 0}</td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-gray-700">{d.sent_at ? dateTime(d.sent_at) : '—'}</td>
                          <td className="px-3 py-2.5">
                            {d.provider_message_id
                              ? <span className="inline-flex items-center gap-1 font-mono text-xs text-gray-700">{d.provider_message_id.slice(0, 8)}…<CopyButton value={d.provider_message_id} label="Copiar ID de Resend" /></span>
                              : <span className="text-gray-400">—</span>}
                          </td>
                          <td className="max-w-[260px] px-3 py-2.5 text-xs text-gray-600">
                            {d.last_error ? <span className="break-words font-mono text-red-700">{d.last_error}</span> : `Actualizado ${dateTime(d.updated_at)}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="px-4 py-10 text-center text-sm text-gray-500">
                  {deliveries.length ? 'Ningún envío coincide con este filtro.' : 'Esta campaña todavía no tiene envíos (es un borrador o no se ha iniciado).'}
                </p>
              )}
            </section>

            <EmailPreview campaign={campaign} brand={brand} className="h-[640px]" />
          </div>
        </>
      )}
    </div>
  );
}

// Email marketing de un negocio (solo lectura): resumen, campañas y detalle de cada envío.
export default function OrgMarketingTab({ organizationId }) {
  const [data, setData] = useState(null);
  const [brand, setBrand] = useState(null);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const [overview, emailBrand] = await Promise.all([getOrgMarketingOverview(organizationId), getEmailBrand(organizationId)]);
      setData(overview);
      setBrand(emailBrand);
    } catch (err) {
      console.error(err);
      setError(isMarketingNotEnabled(err) ? 'Email marketing aún no está habilitado en la base de datos.' : 'No se pudo cargar el email marketing de este negocio.');
    }
  }, [organizationId]);

  useEffect(() => { setData(null); setSelectedId(null); load(); }, [load]);

  const summary = useMemo(() => summarizeMarketing(data?.campaigns, data?.customers), [data]);
  const unsubscribedAt = useMemo(() => Object.fromEntries((data?.customers || [])
    .filter((c) => c.email_marketing_unsubscribed_at).map((c) => [c.id, c.email_marketing_unsubscribed_at])), [data]);

  if (error) return <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>;
  if (!data) return <SectionLoader label="Cargando email marketing…" />;

  const selected = data.campaigns.find((c) => c.id === selectedId);
  if (selected) {
    return (
      <CampaignDetail campaign={selected} creator={data.creators[selected.created_by]} brand={brand}
        unsubscribedAt={unsubscribedAt} onBack={() => setSelectedId(null)} />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-gray-900">Email marketing</h3>
          <p className="text-sm text-gray-500">Campañas del negocio y sus envíos. Solo lectura.</p>
        </div>
        <button type="button" onClick={() => { setData(null); load(); }}
          className="inline-flex h-9 items-center gap-2 border border-gray-200 px-3.5 text-sm font-semibold text-gray-900 hover:bg-gray-50">
          <RefreshCw className="size-4" aria-hidden="true" /> Actualizar
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Campañas" value={number(summary.campaigns)} detail={`${number(summary.launched)} ${summary.launched === 1 ? 'enviada' : 'enviadas'} · ${number(summary.drafts)} ${summary.drafts === 1 ? 'borrador' : 'borradores'}`} />
        <Stat label="Correos enviados" value={number(summary.sent)} detail={summary.lastSentAt ? `Último envío: ${dateTime(summary.lastSentAt)}` : 'Sin envíos'} />
        <Stat label="Enviados este mes" value={number(summary.sentThisMonth)} />
        <Stat label="Fallidos" value={number(summary.failed)} tone={summary.failed ? 'text-red-700' : undefined} />
        <Stat label="Tasa de entrega" value={percent(summary.deliveryRate)} detail="Enviados sobre intentados" />
        <Stat label="Clientes con correo" value={number(summary.customersWithEmail)}
          detail={`${number(summary.unsubscribed)} dados de baja${summary.customersWithEmail ? ` (${percent(summary.unsubscribed / summary.customersWithEmail)})` : ''}`} />
      </div>

      {data.campaigns.length ? (
        <div className="overflow-x-auto rounded-xl border border-gray-200">
          <table className="w-full min-w-[880px] text-left text-sm">
            <thead className="bg-gray-50 text-xs font-semibold text-gray-500">
              <tr>
                <th scope="col" className="px-4 py-2.5">Campaña</th>
                <th scope="col" className="px-4 py-2.5">Estado</th>
                <th scope="col" className="px-4 py-2.5">Creada por</th>
                <th scope="col" className="px-4 py-2.5">Fecha</th>
                <th scope="col" className="px-4 py-2.5 text-right">Destinatarios</th>
                <th scope="col" className="px-4 py-2.5 text-right">Enviados</th>
                <th scope="col" className="px-4 py-2.5 text-right">Fallidos</th>
                <th scope="col" className="px-4 py-2.5 text-right">Pendientes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.campaigns.map((c) => {
                const creator = data.creators[c.created_by];
                const pending = c.status === 'draft' ? 0 : Math.max(0, c.recipient_count - c.sent_count - c.failed_count);
                return (
                  <tr key={c.id} className="cursor-pointer hover:bg-gray-50" onClick={() => setSelectedId(c.id)}>
                    <td className="px-4 py-3">
                      <button type="button" onClick={(e) => { e.stopPropagation(); setSelectedId(c.id); }}
                        className="text-left font-semibold text-gray-900 hover:underline">{c.name}</button>
                      <p className="max-w-xs truncate text-xs text-gray-500">{c.subject || 'Sin asunto'}</p>
                    </td>
                    <td className="px-4 py-3"><StatusBadge map={CAMPAIGN_STATUS} status={c.status} /></td>
                    <td className="px-4 py-3 text-gray-700">{creator?.full_name || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-gray-700">
                      {c.status === 'draft' ? <>Creada {dateTime(c.created_at)}</> : <>Enviada {dateTime(c.sent_at || c.sending_started_at)}</>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-700">{c.status === 'draft' ? '—' : number(c.recipient_count)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-700">{c.status === 'draft' ? '—' : number(c.sent_count)}</td>
                    <td className={cn('px-4 py-3 text-right tabular-nums', c.failed_count ? 'text-red-700' : 'text-gray-700')}>{c.status === 'draft' ? '—' : number(c.failed_count)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-gray-700">{c.status === 'draft' ? '—' : number(pending)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="py-12 text-center text-gray-500">
          <Mail className="mx-auto mb-3 size-10" aria-hidden="true" />
          <p className="text-sm">Este negocio aún no ha creado campañas.</p>
        </div>
      )}
    </div>
  );
}
