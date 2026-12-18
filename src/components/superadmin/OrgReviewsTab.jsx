import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, MessageSquareText, RefreshCw, Search, Star } from 'lucide-react';
import { SectionLoader } from '@/components/ui/Spinner';
import { cn } from '@/lib/utils';
import { Stat, StatusBadge } from './AdminParts';
import { dateTime, downloadCsv, number, percent, slugifyFilename } from '@/utils/adminFormat';
import { getOrgReviewsOverview } from '@/services/orderReviewService';
import {
  REVIEW_REQUEST_STATUS, SKIP_REASONS, itemsSummary, reviewRequestsToCsv, reviewsToCsv, summarizeReviewRequests, summarizeReviews,
} from '@/utils/reviews';

const PAGE = 50;
const rating = (value) => (value == null ? '—' : value.toLocaleString('es-CL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const money = (value) => (value == null ? null : `$${Math.round(Number(value) || 0).toLocaleString('es-CL')}`);

function Stars({ value, size = 'size-3.5' }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${value} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden="true" className={cn(size, n <= value ? 'fill-amber-400 text-amber-400' : 'text-gray-300')} />
      ))}
    </span>
  );
}

function Chips({ options, value, onChange, label }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}
          className={cn('min-h-8 border px-3 text-xs font-semibold transition-colors',
            value === option.value ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 text-gray-700 hover:border-gray-400')}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

function SearchBox({ id, value, onChange, placeholder }) {
  return (
    <div className="relative lg:ml-auto lg:w-72">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
      <label htmlFor={id} className="sr-only">{placeholder}</label>
      <input id={id} type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="h-9 w-full rounded-full border border-gray-200 pl-9 pr-3 text-sm focus-visible:outline-2 focus-visible:outline-black" />
    </div>
  );
}

function ShowMore({ shown, total, onMore }) {
  if (shown >= total) return null;
  return (
    <div className="border-t border-gray-100 p-3 text-center">
      <button type="button" onClick={onMore} className="h-9 border border-gray-200 px-4 text-sm font-semibold text-gray-900 hover:bg-gray-50">
        Mostrar más ({number(total - shown)} restantes)
      </button>
    </div>
  );
}

function ReviewsList({ reviews, orgName }) {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(PAGE);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return reviews.filter((r) => {
      if (filter === 'comment' && !String(r.comment || '').trim()) return false;
      if (/^[1-5]$/.test(filter) && String(r.rating) !== filter) return false;
      if (!term) return true;
      return `${r.customer_name || ''} ${r.customer_email || ''} ${r.customer_phone || ''} ${r.order_number || ''} ${r.comment || ''}`.toLowerCase().includes(term);
    });
  }, [reviews, filter, search]);

  const count = (n) => reviews.filter((r) => r.rating === n).length;
  const options = [
    { value: 'all', label: `Todas (${number(reviews.length)})` },
    ...[5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} ★ (${number(count(n))})` })),
    { value: 'comment', label: `Con comentario (${number(reviews.filter((r) => String(r.comment || '').trim()).length)})` },
  ];

  return (
    <section aria-label="Reseñas" className="overflow-hidden rounded-2xl ring-1 ring-black/[0.06]">
      <div className="flex flex-col gap-3 border-b border-gray-200 p-3 lg:flex-row lg:items-center">
        <Chips options={options} value={filter} onChange={(v) => { setFilter(v); setShown(PAGE); }} label="Filtrar reseñas" />
        <SearchBox id="reviews-search" value={search} onChange={(v) => { setSearch(v); setShown(PAGE); }} placeholder="Cliente, correo, pedido o comentario" />
        <button type="button" onClick={() => downloadCsv(`resenas-${orgName}.csv`, reviewsToCsv(visible))} disabled={!visible.length}
          className="inline-flex h-9 shrink-0 items-center gap-2 border border-gray-200 px-3.5 text-sm font-semibold text-gray-900 hover:bg-gray-50 disabled:opacity-40">
          <Download className="size-4" aria-hidden="true" /> CSV
        </button>
      </div>
      {visible.length ? (
        <>
          <ul className="divide-y divide-gray-100">
            {visible.slice(0, shown).map((r) => {
              const products = itemsSummary(r.items || []);
              const total = money(r.order_snapshot?.total);
              return (
                <li key={r.id} className={cn('px-4 py-3.5', r.rating <= 2 && 'bg-red-50/40')}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Stars value={r.rating} />
                    <span className="text-xs text-gray-500">{dateTime(r.submitted_at)}</span>
                  </div>
                  {String(r.comment || '').trim()
                    ? <p className="mt-1.5 whitespace-pre-line text-sm leading-6 text-gray-900">{r.comment}</p>
                    : <p className="mt-1.5 text-sm italic text-gray-400">Sin comentario</p>}
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
                    <span><span className="font-semibold text-gray-900">{r.customer_name || 'Cliente sin nombre'}</span>
                      {r.customer_email && <> · {r.customer_email}</>}{r.customer_phone && <> · {r.customer_phone}</>}</span>
                    <span>Pedido {r.order_number || '—'}{total && <> · {total}</>}</span>
                  </div>
                  {products && <p className="mt-1 text-xs text-gray-500">{products}</p>}
                </li>
              );
            })}
          </ul>
          <ShowMore shown={shown} total={visible.length} onMore={() => setShown((n) => n + PAGE)} />
        </>
      ) : (
        <p className="px-4 py-10 text-center text-sm text-gray-500">
          {reviews.length ? 'Ninguna reseña coincide con este filtro.' : 'Este negocio aún no recibe reseñas.'}
        </p>
      )}
    </section>
  );
}

function RequestsTable({ requests, customers, orgName }) {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(PAGE * 2);
  const stats = useMemo(() => summarizeReviewRequests(requests), [requests]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (filter !== 'all' && r.status !== filter) return false;
      if (!term) return true;
      const customer = customers[r.orders?.customer_id];
      return `${r.orders?.order_number || ''} ${r.orders?.customer_name || ''} ${customer?.email || ''}`.toLowerCase().includes(term);
    });
  }, [requests, customers, filter, search]);

  const options = [
    { value: 'all', label: `Todas (${number(stats.total)})` },
    ...['completed', 'sent', 'scheduled', 'skipped', 'failed'].map((status) => ({
      value: status, label: `${REVIEW_REQUEST_STATUS[status].label} (${number(stats[status])})`,
    })),
  ];

  return (
    <section aria-label="Solicitudes de reseña" className="overflow-hidden rounded-2xl ring-1 ring-black/[0.06]">
      <div className="flex flex-col gap-3 border-b border-gray-200 p-3 lg:flex-row lg:items-center">
        <Chips options={options} value={filter} onChange={(v) => { setFilter(v); setShown(PAGE * 2); }} label="Filtrar solicitudes" />
        <SearchBox id="requests-search" value={search} onChange={(v) => { setSearch(v); setShown(PAGE * 2); }} placeholder="Pedido, cliente o correo" />
        <button type="button" onClick={() => downloadCsv(`solicitudes-resena-${orgName}.csv`, reviewRequestsToCsv(visible, customers))} disabled={!visible.length}
          className="inline-flex h-9 shrink-0 items-center gap-2 border border-gray-200 px-3.5 text-sm font-semibold text-gray-900 hover:bg-gray-50 disabled:opacity-40">
          <Download className="size-4" aria-hidden="true" /> CSV
        </button>
      </div>
      {visible.length ? (
        <>
          <div className="max-h-[620px] overflow-auto">
            <table className="w-full min-w-[920px] text-left text-sm">
              <thead className="sticky top-0 z-10 bg-gray-50 text-xs font-semibold text-gray-500">
                <tr>
                  <th scope="col" className="px-3 py-2">Pedido</th>
                  <th scope="col" className="px-3 py-2">Cliente</th>
                  <th scope="col" className="px-3 py-2">Estado</th>
                  <th scope="col" className="px-3 py-2">Programada</th>
                  <th scope="col" className="px-3 py-2">Enviada</th>
                  <th scope="col" className="px-3 py-2">Respondida</th>
                  <th scope="col" className="px-3 py-2 text-right">Intentos</th>
                  <th scope="col" className="px-3 py-2">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visible.slice(0, shown).map((r) => {
                  const customer = customers[r.orders?.customer_id];
                  return (
                    <tr key={r.id} className="align-top">
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-gray-900">{r.orders?.order_number || '—'}</p>
                        <p className="text-xs text-gray-500">{dateTime(r.created_at)}</p>
                      </td>
                      <td className="px-3 py-2.5">
                        <p className="text-gray-900">{r.orders?.customer_name || customer?.full_name || '—'}</p>
                        <p className="text-xs text-gray-500">{customer?.email || 'Sin correo'}</p>
                      </td>
                      <td className="px-3 py-2.5"><StatusBadge map={REVIEW_REQUEST_STATUS} status={r.status} /></td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-gray-700">{dateTime(r.scheduled_for)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-gray-700">{dateTime(r.sent_at)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-gray-700">{dateTime(r.completed_at)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-gray-700">{r.attempts || 0}</td>
                      <td className="max-w-[240px] px-3 py-2.5 text-xs">
                        {r.status === 'skipped' && <span className="text-amber-800">{SKIP_REASONS[r.skip_reason] || r.skip_reason || 'Omitida'}</span>}
                        {r.last_error && <span className="block break-words font-mono text-red-700">{r.last_error}</span>}
                        {r.status !== 'skipped' && !r.last_error && <span className="text-gray-400">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ShowMore shown={shown} total={visible.length} onMore={() => setShown((n) => n + PAGE * 2)} />
        </>
      ) : (
        <p className="px-4 py-10 text-center text-sm text-gray-500">
          {requests.length ? 'Ninguna solicitud coincide con este filtro.' : 'Aún no hay solicitudes de reseña.'}
        </p>
      )}
    </section>
  );
}

// Reseñas de un negocio (solo lectura): resumen, distribución, reseñas y solicitudes enviadas.
export default function OrgReviewsTab({ organizationId, organizationName }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [view, setView] = useState('reviews');

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await getOrgReviewsOverview(organizationId));
    } catch (err) {
      console.error(err);
      setError('No se pudieron cargar las reseñas de este negocio.');
    }
  }, [organizationId]);

  useEffect(() => { setData(null); setView('reviews'); load(); }, [load]);

  const reviewStats = useMemo(() => summarizeReviews(data?.reviews), [data]);
  const requestStats = useMemo(() => summarizeReviewRequests(data?.requests), [data]);

  if (error) return <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>;
  if (!data) return <SectionLoader label="Cargando reseñas…" />;

  const fileName = slugifyFilename(organizationName || 'negocio');
  const trend = reviewStats.last30.average != null && reviewStats.prev30.average != null
    ? reviewStats.last30.average - reviewStats.prev30.average : null;
  const skipEntries = Object.entries(requestStats.skipReasons).sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-gray-900">Reseñas</h3>
          <p className="text-sm text-gray-500">
            Solicitudes de reseña {data.settings.enabled
              ? <><span className="font-semibold text-emerald-700">activadas</span> · se envían {number(data.settings.delayMinutes)} min después del pedido</>
              : <span className="font-semibold text-gray-700">desactivadas</span>}. Solo lectura.
          </p>
        </div>
        <button type="button" onClick={() => { setData(null); load(); }}
          className="inline-flex h-9 items-center gap-2 border border-gray-200 px-3.5 text-sm font-semibold text-gray-900 hover:bg-gray-50">
          <RefreshCw className="size-4" aria-hidden="true" /> Actualizar
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Reseñas" value={number(reviewStats.count)} detail={reviewStats.lastAt ? `Última: ${dateTime(reviewStats.lastAt)}` : 'Sin reseñas'} />
        <Stat label="Promedio" value={reviewStats.average == null ? '—' : `${rating(reviewStats.average)} ★`}
          detail={reviewStats.last30.count
            ? `30 días: ${rating(reviewStats.last30.average)} (${number(reviewStats.last30.count)})${trend != null ? ` · ${trend >= 0 ? '+' : ''}${rating(trend)} vs. mes anterior` : ''}`
            : 'Sin reseñas en 30 días'} />
        <Stat label="Con comentario" value={number(reviewStats.withComment)} detail={reviewStats.count ? percent(reviewStats.withComment / reviewStats.count) : null} />
        <Stat label="Calificaciones bajas" value={number(reviewStats.low)} detail="1 o 2 estrellas" tone={reviewStats.low ? 'text-red-700' : undefined} />
        <Stat label="Solicitudes enviadas" value={number(requestStats.delivered)} detail={`${number(requestStats.scheduled)} programadas`} />
        <Stat label="Tasa de respuesta" value={percent(requestStats.responseRate)} detail="Respondidas sobre enviadas" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-labelledby="dist-title" className="rounded-2xl ring-1 ring-black/[0.06] p-4">
          <h4 id="dist-title" className="text-sm font-semibold text-gray-900">Distribución de estrellas</h4>
          <ul className="mt-3 space-y-2">
            {[5, 4, 3, 2, 1].map((n) => {
              const value = reviewStats.distribution[n];
              const share = reviewStats.count ? value / reviewStats.count : 0;
              return (
                <li key={n} className="flex items-center gap-3 text-sm">
                  <span className="w-8 shrink-0 tabular-nums text-gray-700">{n} ★</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100">
                    <span className={cn('block h-full rounded-full', n >= 4 ? 'bg-emerald-500' : n === 3 ? 'bg-amber-400' : 'bg-red-500')}
                      style={{ width: `${share * 100}%` }} />
                  </span>
                  <span className="w-20 shrink-0 text-right tabular-nums text-gray-600">{number(value)} · {percent(share)}</span>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="funnel-title" className="rounded-2xl ring-1 ring-black/[0.06] p-4">
          <h4 id="funnel-title" className="text-sm font-semibold text-gray-900">Solicitudes de reseña</h4>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
            {['scheduled', 'sent', 'completed', 'skipped', 'failed'].map((status) => (
              <div key={status} className="flex items-center justify-between gap-2">
                <dt><StatusBadge map={REVIEW_REQUEST_STATUS} status={status} /></dt>
                <dd className="font-semibold tabular-nums text-gray-900">{number(requestStats[status])}</dd>
              </div>
            ))}
          </dl>
          {skipEntries.length > 0 && (
            <div className="mt-4 border-t border-gray-100 pt-3">
              <p className="text-xs font-semibold text-gray-500">Motivos de omisión</p>
              <ul className="mt-1.5 space-y-1 text-sm">
                {skipEntries.map(([reason, value]) => (
                  <li key={reason} className="flex justify-between gap-3">
                    <span className="text-gray-700">{SKIP_REASONS[reason] || reason}</span>
                    <span className="tabular-nums text-gray-900">{number(value)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      <div role="tablist" aria-label="Ver" className="inline-flex gap-1 rounded-full bg-gray-100 p-1">
        {[
          { value: 'reviews', label: `Reseñas (${number(reviewStats.count)})`, icon: MessageSquareText },
          { value: 'requests', label: `Solicitudes (${number(requestStats.total)})`, icon: Star },
        ].map(({ value, label, icon: Icon }) => (
          <button key={value} type="button" role="tab" aria-selected={view === value} onClick={() => setView(value)}
            className={cn('inline-flex min-h-9 items-center gap-2 px-4 text-sm font-semibold transition-colors',
              view === value ? 'bg-white text-black shadow-sm' : 'text-gray-500 hover:text-black')}>
            <Icon className="size-4" aria-hidden="true" /> {label}
          </button>
        ))}
      </div>

      {view === 'reviews'
        ? <ReviewsList reviews={data.reviews} orgName={fileName} />
        : <RequestsTable requests={data.requests} customers={data.customers} orgName={fileName} />}
    </div>
  );
}
