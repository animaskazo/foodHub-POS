import React from 'react';
import { Activity, ChevronRight, DollarSign, Loader2, Mail, RefreshCw, ShoppingCart, Store, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import './superadmin.css';

const clp = (value) => (Number(value) || 0).toLocaleString('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
const count = (value) => (Number(value) || 0).toLocaleString('es-CL');
const registeredOn = (iso) => (iso ? new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

// Superficie agrupada (estilo "inset grouped"): blanca sobre el gris de la página, sin borde duro.
const surface = 'rounded-2xl bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.05]';

function Metric({ label, value, detail, icon: Icon }) {
  return (
    <div className={cn(surface, 'flex flex-col p-4 md:p-5')}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-gray-500">{label}</span>
        <Icon className="size-4 text-gray-950" aria-hidden="true" />
      </div>
      <p className="mt-3 text-[24px] font-semibold leading-none tracking-[-0.02em] text-gray-950 tabular-nums md:text-[30px]">{value}</p>
      <p className="mt-2 text-[12px] leading-4 text-gray-500">{detail}</p>
    </div>
  );
}

function Avatar({ org, size = 'size-10' }) {
  return org.logoUrl ? (
    <img src={org.logoUrl} alt="" className={cn(size, 'shrink-0 rounded-full bg-gray-100 object-cover ring-1 ring-black/5')} />
  ) : (
    <span className={cn(size, 'flex shrink-0 items-center justify-center rounded-full bg-gray-100 text-[15px] font-semibold text-gray-500')} aria-hidden="true">
      {org.name.charAt(0).toUpperCase()}
    </span>
  );
}

function ClosedBadge() {
  return <span className="ml-2 inline-flex items-center rounded-full bg-red-50 px-2 py-0.5 align-middle text-[11px] font-semibold text-red-600">Cerrada</span>;
}

function WelcomeButton({ org, sending, onClick, className }) {
  return (
    <button type="button" data-icon-button="true" title="Enviar email de bienvenida" aria-label={`Enviar email de bienvenida a ${org.name}`}
      disabled={sending} onClick={onClick}
      className={cn('sa-pressable flex size-10 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-900 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-black', className)}>
      {sending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Mail className="size-4" aria-hidden="true" />}
    </button>
  );
}

/*
 * Portada del panel de superadministrador: resumen de la plataforma, tiendas con más pedidos hoy
 * y negocios registrados. Mantiene los mismos datos y el mismo orden que la versión anterior.
 */
export default function OrganizationsOverview({
  organizations, globalMetrics, metricsError, onRefreshMetrics, onSelect, sendingWelcomeId, onWelcome,
}) {
  return (
    <div className="space-y-8">
      <section aria-labelledby="platform-title" className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 id="platform-title" className="text-[18px] md:text-[20px] font-semibold tracking-[-0.01em] text-gray-950">Resumen de la plataforma</h2>
            <p className="mt-0.5 text-[13px] text-gray-500">Ventas de tiendas activas · Hoy según hora de Santiago</p>
          </div>
          <button type="button" onClick={onRefreshMetrics}
            className="sa-pressable inline-flex h-9 items-center gap-2 rounded-full bg-white px-3.5 text-[13px] font-semibold text-gray-700 shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.06] hover:text-gray-950 focus-visible:outline-2 focus-visible:outline-black">
            <RefreshCw className="size-3.5" aria-hidden="true" /> Actualizar
          </button>
        </div>

        {metricsError && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{metricsError}</p>}

        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Metric label="Ventas acumuladas" value={clp(globalMetrics.salesAllTime)} detail="Pedidos pagados · todas las fechas" icon={TrendingUp} />
          <Metric label="Ventas de hoy" value={clp(globalMetrics.salesToday)} detail={`${globalMetrics.ordersToday} pedidos pagados`} icon={DollarSign} />
          <Metric label="Tiendas activas" value={count(globalMetrics.activeStores)} detail="Cuentas habilitadas en la plataforma" icon={Store} />
          <Metric label="Ticket promedio de hoy" value={clp(globalMetrics.averageTicketToday)} detail="Ventas de hoy ÷ pedidos pagados" icon={Activity} />
        </div>

        <div className={cn(surface, 'overflow-hidden')}>
          <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-4 md:px-5">
            <div>
              <h3 className="text-[15px] font-semibold text-gray-950">Tiendas con más pedidos hoy</h3>
              <p className="mt-0.5 text-[12px] text-gray-500">Top 5 por cantidad de pedidos pagados</p>
            </div>
            <ShoppingCart className="size-4 text-gray-400" aria-hidden="true" />
          </div>
          {globalMetrics.topStoresToday.length ? (
            <ol>
              {globalMetrics.topStoresToday.map((store, index) => (
                <li key={store.id} className="flex items-center gap-3 pl-4 md:pl-5">
                  <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold tabular-nums',
                    index === 0 ? 'bg-gray-950 text-white' : 'bg-gray-100 text-gray-600')}>{index + 1}</span>
                  {/* El separador empieza después del número, como en las listas agrupadas. */}
                  <div className={cn('flex min-w-0 flex-1 items-center gap-3 py-3 pr-4 md:pr-5', index > 0 && 'border-t border-black/[0.06]')}>
                    <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-gray-950">{store.name}</span>
                    <span className="text-right text-[14px] font-semibold tabular-nums text-gray-950">
                      {store.orders} <span className="font-normal text-gray-500">{store.orders === 1 ? 'pedido' : 'pedidos'}</span>
                    </span>
                    <span className="hidden w-32 text-right text-[14px] tabular-nums text-gray-500 sm:block">{clp(store.sales)}</span>
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="px-4 pb-8 pt-4 text-center text-sm text-gray-500">Aún no hay pedidos pagados hoy.</p>}
        </div>
      </section>

      <section aria-labelledby="orgs-title" className="space-y-3">
        <div className="flex items-baseline gap-2 px-1">
          <h2 id="orgs-title" className="text-[18px] md:text-[20px] font-semibold tracking-[-0.01em] text-gray-950">Negocios registrados</h2>
          <span className="text-[13px] font-medium tabular-nums text-gray-500">{organizations.length}</span>
        </div>

        <div className={cn(surface, 'overflow-hidden')}>
          {organizations.length === 0 && <p className="py-12 text-center text-sm text-gray-500">No hay negocios registrados.</p>}

          {/* Móvil: filas agrupadas con separador desde el texto */}
          <ul className="md:hidden">
            {organizations.map((org, index) => (
              <li key={org.id} className="flex items-center pl-4">
                <Avatar org={org} />
                <div className={cn('flex min-w-0 flex-1 items-center gap-1 py-1 pl-3 pr-1', index > 0 && 'border-t border-black/[0.06]')}>
                  <button type="button" onClick={() => onSelect(org)}
                    className="sa-row flex min-h-14 min-w-0 flex-1 flex-col justify-center rounded-xl py-2 text-left focus-visible:outline-2 focus-visible:outline-black">
                    <span className="truncate text-[15px] font-semibold text-gray-950">{org.name}{org.forceClosed && <ClosedBadge />}</span>
                    <span className="mt-0.5 text-[12px] leading-4 tabular-nums text-gray-500">
                      {count(org.orderCount)} {org.orderCount === 1 ? 'orden' : 'órdenes'} · {clp(org.totalSales)} · {count(org.visits30d)} visitas
                    </span>
                  </button>
                  <WelcomeButton org={org} sending={sendingWelcomeId === org.id} onClick={() => onWelcome(org)} />
                  <button type="button" onClick={() => onSelect(org)} aria-label={`Ver ${org.name}`}
                    className="sa-pressable flex size-10 shrink-0 items-center justify-center rounded-full text-gray-300 focus-visible:outline-2 focus-visible:outline-black">
                    <ChevronRight className="size-5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          {/* Escritorio: tabla con columnas alineadas */}
          {organizations.length > 0 && (
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse whitespace-nowrap text-left">
                <thead>
                  <tr className="text-[12px] font-medium text-gray-500">
                    <th scope="col" className="py-3 pl-5 pr-3 font-medium">Negocio</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Órdenes</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Ventas totales</th>
                    <th scope="col" className="px-3 py-3 text-right font-medium">Visitas 30d</th>
                    <th scope="col" className="px-3 py-3 font-medium">Registro</th>
                    <th scope="col" className="py-3 pl-3 pr-5 text-right font-medium"><span className="sr-only">Acción</span></th>
                  </tr>
                </thead>
                <tbody>
                  {organizations.map((org) => (
                    <tr key={org.id} onClick={() => onSelect(org)}
                      className="sa-row group cursor-pointer border-t border-black/[0.06] hover:bg-gray-50/80">
                      <td className="py-3 pl-5 pr-3">
                        <div className="flex items-center gap-3">
                          <Avatar org={org} size="size-9" />
                          <button type="button" onClick={(e) => { e.stopPropagation(); onSelect(org); }}
                            className="rounded text-left text-[14px] font-semibold text-gray-950 focus-visible:outline-2 focus-visible:outline-black">
                            {org.name}
                          </button>
                          {org.forceClosed && <ClosedBadge />}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right text-[14px] tabular-nums text-gray-950">{count(org.orderCount)}</td>
                      <td className="px-3 py-3 text-right text-[14px] font-medium tabular-nums text-gray-950">{clp(org.totalSales)}</td>
                      <td className="px-3 py-3 text-right text-[14px] tabular-nums text-gray-600">{count(org.visits30d)}</td>
                      <td className="px-3 py-3 text-[13px] tabular-nums text-gray-500">{registeredOn(org.createdAt)}</td>
                      <td className="py-3 pl-3 pr-5">
                        <div className="flex items-center justify-end gap-1">
                          <WelcomeButton org={org} sending={sendingWelcomeId === org.id} onClick={(e) => { e.stopPropagation(); onWelcome(org); }} />
                          <ChevronRight className="size-4 text-gray-300 transition-transform group-hover:translate-x-0.5 group-hover:text-gray-500" aria-hidden="true" />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
