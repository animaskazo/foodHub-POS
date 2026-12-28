import React, { useEffect, useState } from 'react';
import { Bike, CalendarClock, ChevronDown, CreditCard, ExternalLink, Phone, Store, Truck, X } from 'lucide-react';
import { getPublicOrderById } from '../../services/publicOrderService';
import { ORDER_PROGRESS_STEPS, describeOrderStatus, describePayment, formatScheduledAt } from '../../utils/orderStatus';

const REFRESH_MS = 15000;
const money = (value) => `$${Math.round(Number(value) || 0).toLocaleString('es-CL')}`;
const clock = (date) => date.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

function Row({ icon: Icon, title, detail, trailing }) {
  return (
    <div className="flex min-h-14 items-center gap-3 px-4 py-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gray-100">
        <Icon className="size-4 text-gray-900" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold leading-5 text-gray-900">{title}</p>
        {detail && <p className="mt-0.5 text-[13px] leading-[18px] text-gray-500">{detail}</p>}
      </div>
      {trailing}
    </div>
  );
}

function Progress({ step, final }) {
  return (
    <div>
      <div className="grid grid-cols-4 gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={4} aria-valuenow={step + 1}
        aria-valuetext={ORDER_PROGRESS_STEPS[step]}>
        {ORDER_PROGRESS_STEPS.map((label, index) => (
          <span key={label}
            className={`h-1.5 rounded-full transition-colors duration-500 ${index <= step ? 'bg-black' : 'bg-black/10'} ${index === step && !final ? 'track-progress-active' : ''}`} />
        ))}
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1.5">
        {ORDER_PROGRESS_STEPS.map((label, index) => (
          <span key={label} className={`text-[11px] font-semibold tracking-[0.01em] ${index <= step ? 'text-gray-900' : 'text-gray-400'}`}>{label}</span>
        ))}
      </div>
    </div>
  );
}

// Estado del pedido dentro de la hoja "Seguir mi pedido". Se actualiza sola mientras siga en curso.
export default function OrderStatusPanel({ order: initialOrder, org, onClose, onSearchAgain, dragHandlers, titleId }) {
  const [order, setOrder] = useState(initialOrder);
  const [updatedAt, setUpdatedAt] = useState(() => new Date());
  const [itemsOpen, setItemsOpen] = useState(false);

  const storeName = org?.name || 'el local';
  const { title, detail, step, final } = describeOrderStatus(order, { storeName, prepTime: org?.prep_time });
  const cancelled = order?.status === 'cancelled';
  const delivery = order?.delivery_type === 'delivery';

  useEffect(() => {
    if (!order?.id || final) return undefined;
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const fresh = await getPublicOrderById(order.id);
        if (fresh) { setOrder(fresh); setUpdatedAt(new Date()); }
      } catch (err) {
        console.error('No se pudo actualizar el estado del pedido', err);
      }
    };
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [order?.id, final]);

  const items = (order?.order_items || []).filter((item) => !item.parent_item_id);
  const itemCount = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const address = delivery ? order?.delivery_address : org?.address;
  const mapsUrl = address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : null;
  const createdAt = order?.created_at ? new Date(order.created_at) : null;
  const orderLabel = String(order?.order_number || '').replace(/^.*#/, '#');

  return (
    <>
      <header {...dragHandlers} className="shrink-0 touch-none px-5 pb-5 pt-2 sm:pt-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            {org?.logo_url
              ? <img src={org.logo_url} alt="" className="size-6 shrink-0 rounded-full object-cover" />
              : <Store className="size-4 shrink-0 text-gray-500" aria-hidden="true" />}
            <span className="truncate text-[13px] font-semibold text-gray-500">{storeName} · Pedido {orderLabel}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar"
            className="track-pressable flex size-8 shrink-0 items-center justify-center rounded-full bg-black/[0.06] text-gray-600 hover:bg-black/10 focus-visible:outline-2 focus-visible:outline-black">
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div key={`${order?.status}-${title}`} className="track-content-in mt-4" aria-live="polite">
          <h2 id={titleId} className="text-[28px] font-bold leading-[1.1] tracking-[-0.02em] text-gray-950">{title}</h2>
          <p className="mt-1.5 text-[15px] leading-[22px] text-gray-600">{detail}</p>
        </div>

        {!cancelled && <div className="mt-5"><Progress step={step} final={final} /></div>}

        {!final && (
          <p className="mt-4 flex items-center gap-2 text-[12px] font-medium text-gray-500">
            <span className="track-live-dot size-2 rounded-full bg-emerald-500" aria-hidden="true" />
            Se actualiza solo · {clock(updatedAt)}
          </p>
        )}
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="divide-y divide-gray-100 overflow-hidden rounded-2xl bg-white">
          <Row icon={delivery ? Truck : Store}
            title={delivery ? 'Despacho a domicilio' : 'Retiro en el local'}
            detail={address}
            trailing={mapsUrl && (
              <a href={mapsUrl} target="_blank" rel="noopener noreferrer"
                className="track-pressable shrink-0 rounded-full bg-gray-100 px-3 py-1.5 text-[13px] font-semibold text-gray-900 hover:bg-gray-200">
                Mapa
              </a>
            )} />
          {order?.scheduled_at && (
            <Row icon={CalendarClock} title="Agendado" detail={formatScheduledAt(order.scheduled_at)} />
          )}
          {order?.uber_tracking_url && !final && (
            <a href={order.uber_tracking_url} target="_blank" rel="noopener noreferrer" className="track-pressable block hover:bg-gray-50">
              <Row icon={Bike} title="Seguir al repartidor" detail="Mapa en vivo de Uber"
                trailing={<ExternalLink className="size-4 shrink-0 text-gray-400" aria-hidden="true" />} />
            </a>
          )}
          <Row icon={CreditCard} title={describePayment(order)} detail={createdAt ? `Pedido a las ${clock(createdAt)}` : null}
            trailing={<span className="shrink-0 text-[15px] font-semibold tabular-nums text-gray-900">{money(order?.total)}</span>} />
          {cancelled && org?.phone && (
            <a href={`tel:${org.phone.replace(/\s/g, '')}`} className="track-pressable block hover:bg-gray-50">
              <Row icon={Phone} title={`Llamar a ${storeName}`} detail={org.phone} />
            </a>
          )}
        </div>

        {items.length > 0 && (
          <div className="overflow-hidden rounded-2xl bg-white">
            <button type="button" onClick={() => setItemsOpen((open) => !open)} aria-expanded={itemsOpen}
              className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-gray-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black">
              <span className="text-[15px] font-semibold text-gray-900">
                Tu pedido <span className="font-normal text-gray-500">· {itemCount} {itemCount === 1 ? 'producto' : 'productos'}</span>
              </span>
              <ChevronDown className={`size-5 text-gray-400 transition-transform duration-300 ${itemsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            <div className={`grid transition-[grid-template-rows] duration-300 ease-out ${itemsOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
              <ul className="min-h-0 overflow-hidden">
                {items.map((item) => {
                  const variant = item.order_item_variants?.map((v) => v.variant_option_name).filter(Boolean).join(', ');
                  return (
                    <li key={item.id} className="mx-4 flex items-baseline justify-between gap-3 border-t border-gray-100 py-2.5">
                      <span className="min-w-0 text-[14px] text-gray-900">
                        <span className="tabular-nums text-gray-500">{item.quantity}×</span> {item.product_name}
                        {variant && <span className="block text-[12px] text-gray-500">{variant}</span>}
                      </span>
                      <span className="shrink-0 text-right text-[14px] tabular-nums text-gray-700">
                        {Number(item.discount_amount) > 0 && (
                          <span className="block text-[12px] text-gray-400 line-through"><span className="sr-only">Antes </span>{money(Number(item.total_price) + Number(item.discount_amount))}</span>
                        )}
                        {money(item.total_price)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}

        <button type="button" onClick={onSearchAgain}
          className="track-pressable mx-auto block rounded-full px-4 py-2 text-[14px] font-semibold text-gray-600 hover:bg-black/5 hover:text-gray-900">
          Buscar otro pedido
        </button>
      </div>
    </>
  );
}
