import React, { useEffect, useState } from 'react';
import { orderSavings } from '../../utils/cartDiscounts';
import { Check, CalendarClock, Copy, ExternalLink, MapPin, ChevronRight, X } from 'lucide-react';
import { FullScreenSpinner } from '@/components/ui/Spinner';
import { getPublicOrderById } from '../../services/publicOrderService';

const fmt = (n) => n ? n.toLocaleString('es-CL') : '0';

const STATUS_TEXT = {
  scheduled: 'Pedido agendado, lo prepararemos a la hora indicada',
  pending: 'Pedido recibido, esperando confirmación',
  confirmed: 'Pedido confirmado',
  preparing: 'Tu pedido está siendo preparado',
  ready: 'Tu pedido está listo',
  delivered: 'Pedido entregado',
  cancelled: 'Pedido cancelado',
};

// Paso activo del pedido: 0 recibido, 1 preparando, 2 listo.
const STATUS_STEP = { scheduled: 0, pending: 0, confirmed: 0, preparing: 1, ready: 2, delivered: 2 };

const STEPS = ['Recibido', 'Preparando', 'Listo'];

// Estados en que el pedido ya no cambia: se deja de consultar.
const FINAL_STATUSES = ['delivered', 'cancelled'];
const REFRESH_MS = 20000;

const OrderConfirmation = ({ order, org }) => {
  const [visible, setVisible] = useState(false);
  const [dbOrder, setDbOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setTimeout(() => setVisible(true), 50);

    const fetchOrderDetails = async () => {
      if (!order?.id) {
        setLoading(false);
        return;
      }
      try {
        const data = await getPublicOrderById(order.id);
        setDbOrder(data);
      } catch (e) {
        console.error('Error fetching order confirmation details:', e);
      } finally {
        setLoading(false);
      }
    };

    fetchOrderDetails();
  }, [order?.id]);

  // Mientras el pedido siga en curso, refresca el estado cada 20 s (y al volver a la pestaña).
  const liveStatus = dbOrder?.status;
  useEffect(() => {
    if (!order?.id || !liveStatus || FINAL_STATUSES.includes(liveStatus)) return undefined;
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const data = await getPublicOrderById(order.id);
        if (data) setDbOrder(data);
      } catch (e) {
        console.error('No se pudo actualizar el estado del pedido', e);
      }
    };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [order?.id, liveStatus]);

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center p-8">
        <FullScreenSpinner size="lg" />
      </div>
    );
  }

  const displayTotal = dbOrder?.total || 0;
  const items = dbOrder?.order_items || [];
  const orderNumber = dbOrder?.order_number || order?.order_number || '';
  const status = dbOrder?.status;
  const isCancelled = status === 'cancelled';
  const activeStep = STATUS_STEP[status] ?? 1;
  const isDelivery = dbOrder?.delivery_type === 'delivery';

  const payment = dbOrder?.payments?.[0];
  const isOnline = payment?.method === 'online_gateway';
  const providerName = payment?.payment_details?.provider === 'flow' ? 'Flow' : 'Klap';
  const txnRef = payment?.reference_code;

  const address = isDelivery ? dbOrder?.delivery_address : org?.address;
  const mapsUrl = address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : null;

  const paidAt = dbOrder?.created_at
    ? new Date(dbOrder.created_at).toLocaleString('es-CL', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : null;

  const formatSchedule = (iso) => {
    const d = new Date(iso);
    const dateLabel = d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
    const timeLabel = d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
    return { dateLabel, timeLabel };
  };
  const schedule = dbOrder?.scheduled_at ? formatSchedule(dbOrder.scheduled_at) : null;

  const copyAddress = async () => {
    if (!address) return;
    try {
      await navigator.clipboard?.writeText(address);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (e) {
      console.error('No se pudo copiar la dirección', e);
    }
  };

  const copyTxn = async () => {
    if (!txnRef) return;
    try {
      await navigator.clipboard?.writeText(txnRef);
    } catch (e) {
      console.error('No se pudo copiar el ID', e);
    }
  };

  const serviceLabel = isDelivery
    ? (dbOrder?.delivery_provider === 'uber_direct'
      ? 'Despacho a domicilio · Uber Direct'
      : dbOrder?.delivery_provider === 'own'
        ? 'Despacho a domicilio · Delivery propio'
        : 'Despacho a domicilio')
    : 'Retiro en local';

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-3xl mx-auto px-4 py-8 flex flex-col items-center">
        <div className={`w-full bg-white rounded-[28px] border border-gray-100 shadow-sm px-5 py-8 md:px-10 md:py-10 space-y-6 transition-all duration-500 ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>

          {/* Encabezado */}
          <div className="text-center">
            <div className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${isCancelled ? 'bg-gray-200' : 'bg-black'}`}>
              {isCancelled
                ? <X className="h-7 w-7 text-gray-700" strokeWidth={2.6} />
                : <Check className="h-7 w-7 text-white" strokeWidth={2.6} />}
            </div>
            <h1 className="mt-4 text-2xl md:text-3xl font-black tracking-tight text-gray-950">
              {isCancelled ? 'Pedido cancelado' : '¡Pedido recibido!'}
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              {STATUS_TEXT[status] || 'Te avisaremos cuando esté listo.'}
            </p>
            <span className="mt-3 inline-block rounded-full border border-gray-200 bg-gray-50 px-3 py-1 text-xs font-bold tracking-wide text-gray-800">
              Pedido {orderNumber.toString().includes('#') ? '' : '#'}{orderNumber}
            </span>
            {dbOrder?.customer_name && (
              <p className="mt-3 text-xs text-gray-600">
                <span className="font-bold">A nombre de:</span> {dbOrder.customer_name}
                {dbOrder?.customer_phone && <span className="ml-1 text-gray-500">({dbOrder.customer_phone})</span>}
              </p>
            )}
          </div>

          {/* Estado del pedido */}
          {!isCancelled && (
            <div className="flex items-center px-2" aria-label="Estado del pedido">
              {STEPS.map((label, i) => {
                const done = i < activeStep;
                const current = i === activeStep;
                return (
                  <React.Fragment key={label}>
                    <div className="flex flex-col items-center gap-2">
                      <div className={`h-3.5 w-3.5 rounded-full transition-colors ${done || current ? 'bg-black' : 'bg-gray-300'} ${current ? 'ring-4 ring-black/10' : ''}`} />
                      <span className={`text-xs font-semibold ${done || current ? 'text-gray-900' : 'text-gray-400'}`}>{label}</span>
                    </div>
                    {i < STEPS.length - 1 && (
                      <div className={`mb-5 h-0.5 flex-1 ${i < activeStep ? 'bg-black' : 'bg-gray-200'}`} />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          )}

          {/* Programado */}
          {schedule && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100">
                    <CalendarClock className="h-5 w-5 text-amber-800" />
                  </div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                    {isDelivery ? 'Día y hora de entrega' : 'Día y hora de retiro'}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-bold text-amber-900">Programado</span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <p className="text-base font-bold capitalize text-gray-900">{schedule.dateLabel}</p>
                <span className="rounded-xl border border-amber-200/80 bg-white px-2.5 py-1.5 text-sm font-bold text-amber-900">{schedule.timeLabel} hrs</span>
              </div>
              <p className="mt-2 text-xs text-gray-600">
                {isDelivery ? 'Coordinaremos la entrega para la hora indicada' : 'Lo prepararemos para la hora indicada'}
              </p>
            </div>
          )}

          {/* Pago */}
          <div className="rounded-2xl border border-gray-200 p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Pago</p>
                <p className="mt-1 text-3xl font-black tracking-tight text-gray-950">${fmt(displayTotal)}</p>
                {paidAt && <p className="mt-1 text-sm text-gray-500">{paidAt}</p>}
              </div>
              {isOnline ? (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
                  <Check className="h-3 w-3" strokeWidth={3} />
                  Pagado con {providerName}
                </span>
              ) : (
                <span className="whitespace-nowrap rounded-full bg-gray-100 px-3 py-1.5 text-xs font-bold text-gray-700">Pago al recibir</span>
              )}
            </div>
            {isOnline && txnRef && (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-gray-50 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-xs text-gray-500">ID de transacción {providerName}</p>
                  <p className="truncate font-mono text-sm text-gray-900">{txnRef}</p>
                </div>
                <button
                  type="button"
                  onClick={copyTxn}
                  aria-label="Copiar ID de transacción"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-200 bg-white hover:bg-gray-100"
                >
                  <Copy className="h-4 w-4 text-gray-700" />
                </button>
              </div>
            )}
          </div>

          {/* Entrega */}
          <div className="rounded-2xl border border-gray-200 p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">{serviceLabel}</p>
            <div className="mt-2 flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-100">
                <MapPin className="h-5 w-5 text-gray-700" />
              </div>
              <div className="min-w-0">
                <p className="font-bold text-gray-950">{isDelivery ? 'Dirección de entrega' : (org?.name || 'Local')}</p>
                {address && <p className="mt-0.5 text-sm text-gray-600">{address}</p>}
              </div>
            </div>
            {address && (
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={copyAddress}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-xs font-bold text-gray-900 hover:bg-gray-50"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copied ? 'Copiada' : 'Copiar dirección'}
                </button>
                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-xs font-bold text-gray-900 hover:bg-gray-50"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Abrir mapa
                  </a>
                )}
              </div>
            )}
          </div>

          {/* Uber Direct tracking */}
          {dbOrder?.uber_tracking_url && (
            <a
              href={dbOrder.uber_tracking_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-4 rounded-2xl border border-green-200 p-4 transition-colors hover:bg-green-50 group"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-green-100">
                <ExternalLink className="h-5 w-5 text-green-600" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-bold text-green-700 group-hover:underline">Seguir delivery en vivo</p>
                <p className="mt-0.5 text-xs text-gray-500">
                  Delivery vía Uber Direct
                  {dbOrder.uber_status === 'pending' ? ' — Pendiente' :
                   dbOrder.uber_status === 'preparing' ? ' — Preparando pedido' :
                   dbOrder.uber_status === 'ready' ? ' — Pedido listo' :
                   dbOrder.uber_status === 'pickup' ? ' — Repartidor en camino al local' :
                   dbOrder.uber_status === 'pickup_complete' ? ' — Repartidor recogió el pedido' :
                   dbOrder.uber_status === 'dropoff' ? ' — Repartidor en camino a tu domicilio' :
                   dbOrder.uber_status === 'delivered' ? ' — ¡Entregado!' :
                   dbOrder.uber_status === 'canceled' ? ' — Cancelado' :
                   ''}
                </p>
              </div>
              <ExternalLink className="h-4 w-4 shrink-0 text-green-500" />
            </a>
          )}

          {/* Resumen */}
          <div className="rounded-2xl border border-gray-200 p-5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">Resumen</p>
            <div className="mt-3 space-y-3">
              {items
                .filter(item => !item.parent_item_id)
                .map((item) => {
                  const childItems = items.filter(child => child.parent_item_id === item.id);
                  const variants = item.order_item_variants || [];
                  const ingredients = item.order_item_ingredients || [];
                  return (
                    <div key={item.id}>
                      <div className="flex items-start justify-between text-sm">
                        <div className="mr-4 min-w-0 flex-1">
                          <span className="font-bold text-gray-900">{item.quantity}× {item.product_name}</span>
                          {variants.length > 0 && (
                            <span className="ml-1.5 text-xs font-medium text-gray-500">
                              ({variants.map(v => v.variant_option_name).join(', ')})
                            </span>
                          )}
                          {ingredients.length > 0 && (
                            <p className="mt-0.5 text-xs text-gray-400">+ {ingredients.map(i => i.ingredient_name).join(', ')}</p>
                          )}
                        </div>
                        <span className="shrink-0 text-right tabular-nums">
                          {Number(item.discount_amount) > 0 && (
                            <span className="block text-xs text-gray-400 line-through"><span className="sr-only">Antes </span>${fmt(Number(item.total_price) + Number(item.discount_amount))}</span>
                          )}
                          <span className="font-semibold text-gray-900">${fmt(item.total_price)}</span>
                        </span>
                      </div>

                      {childItems.length > 0 && (
                        <div className="ml-5 mt-1.5 space-y-1 border-l border-gray-200 pl-3">
                          {childItems.map((child, cIdx) => (
                            <div key={cIdx} className="text-xs font-medium text-gray-500">
                              <span className="font-bold text-gray-600">{child.quantity / item.quantity}x</span> {child.product_name}
                              {child.order_item_variants && child.order_item_variants.length > 0 && (
                                <span className="text-gray-400"> ({child.order_item_variants.map(v => v.variant_option_name).join(', ')})</span>
                              )}
                              {child.order_item_ingredients && child.order_item_ingredients.length > 0 && (
                                <span className="ml-1 font-semibold text-orange-500">
                                  (+ {child.order_item_ingredients.map(i => i.ingredient_name).join(', ')})
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}

              {orderSavings(dbOrder?.order_items) > 0 && (
                <p className="border-t border-gray-100 pt-3 text-sm font-semibold text-green-600">
                  Ahorraste ${fmt(orderSavings(dbOrder?.order_items))} con productos en oferta
                </p>
              )}
              {dbOrder?.discount_amount > 0 && (
                <div className="flex justify-between border-t border-gray-100 pt-3 text-sm">
                  <span className="font-semibold text-green-600">Cupón</span>
                  <span className="font-semibold text-green-600">-${fmt(dbOrder.discount_amount)}</span>
                </div>
              )}
              {(dbOrder?.delivery_fee > 0 || (isDelivery && dbOrder?.delivery_fee === 0)) && (
                <div className="flex justify-between border-t border-gray-100 pt-3 text-sm">
                  <span className="font-semibold text-gray-600">Costo de envío</span>
                  <span className="font-semibold text-gray-900">${fmt(dbOrder.delivery_fee || 0)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-gray-100 pt-3">
                <span className="font-bold text-gray-900">Total</span>
                <span className="font-black text-gray-950">${fmt(displayTotal)}</span>
              </div>
              {dbOrder?.notes && (
                <div className="border-t border-gray-100 pt-3">
                  <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-gray-400">Notas del pedido</p>
                  <p className="rounded-lg border border-amber-100 bg-amber-50 p-2 text-xs italic text-gray-700">"{dbOrder.notes}"</p>
                </div>
              )}
            </div>
          </div>

          {/* Acción */}
          <button
            type="button"
            onClick={() => {
              const storeUrl = window.location.pathname;
              window.location.href = storeUrl;
            }}
            className="flex w-full items-center justify-center gap-2 rounded-full border-2 border-gray-200 bg-white py-4 font-bold text-gray-800 transition-colors hover:bg-gray-50 active:scale-[0.98]"
          >
            Hacer otro pedido
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default OrderConfirmation;
