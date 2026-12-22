import React from 'react';
import { Bike, Check, ExternalLink } from 'lucide-react';
import { durationLabel, ownDeliveryState, ownDeliverySteps, ownDeliveryTotalMinutes } from '../../utils/ownDelivery';

const time = (iso) => new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

const STATES = {
  delivered: { label: 'Entregado', chip: 'bg-green-50 text-green-700 border-green-200' },
  on_the_way: { label: 'En camino', chip: 'bg-blue-50 text-blue-700 border-blue-200' },
  waiting: { label: 'Esperando repartidor', chip: 'bg-gray-50 text-gray-600 border-gray-200' },
};

// Reparto propio (repartidor de la app móvil): estado, quién lo lleva, cada paso
// con su hora y cuánto tomó, el tiempo total y la foto que dejó como comprobante.
export default function OwnDeliveryCard({ order }) {
  if (!order || order.delivery_type !== 'delivery' || order.uber_delivery_id) return null;
  const state = ownDeliveryState(order);
  // Sin repartidor solo tiene sentido mientras el pedido está listo esperando.
  if (state === 'waiting' && order.status !== 'ready') return null;
  const { label, chip } = STATES[state];
  const steps = ownDeliverySteps(order).filter(step => step.done || state !== 'delivered');
  const total = ownDeliveryTotalMinutes(order);
  const name = order.driver?.full_name || (order.driver_id ? 'Repartidor' : null);

  return (
    <section className="mt-4 rounded-xl border border-gray-200 bg-white overflow-hidden" aria-label="Información de la entrega">
      <div className="flex items-center justify-between gap-3 px-4 pt-4">
        <div className="flex items-center gap-2 text-gray-900">
          <Bike className="size-5 text-gray-400" aria-hidden="true" />
          <h4 className="font-bold text-base">Reparto propio</h4>
        </div>
        <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${chip}`}>
          {state === 'delivered' && <Check className="size-3.5" aria-hidden="true" />}
          {label}
        </span>
      </div>

      {name && (
        <div className="flex items-center gap-3 px-4 pt-3">
          <span className="grid size-9 place-items-center rounded-full bg-gray-100 text-sm font-bold text-gray-700" aria-hidden="true">
            {name.trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-medium text-gray-500">Repartidor</p>
            <p className="text-sm font-semibold text-gray-900 truncate">{name}</p>
          </div>
        </div>
      )}

      {/* Línea de tiempo: Listo → Tomado → Entregado */}
      <ol className="px-4 pt-4 pb-1">
        {steps.map((step, index) => (
          <li key={step.key} className="relative flex gap-3 pb-4 last:pb-3">
            {index < steps.length - 1 && <span className={`absolute left-[7px] top-4 bottom-0 w-0.5 ${steps[index + 1].done ? 'bg-gray-900' : 'bg-gray-200'}`} aria-hidden="true" />}
            <span className={`relative mt-0.5 size-4 shrink-0 rounded-full border-2 ${step.done ? (step.key === 'delivered' ? 'border-green-600 bg-green-600' : 'border-gray-900 bg-gray-900') : 'border-gray-300 bg-white'}`} aria-hidden="true" />
            <div className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
              <p className={`text-sm ${step.done ? 'font-semibold text-gray-900' : 'text-gray-400'}`}>{step.label}</p>
              <p className="shrink-0 text-sm tabular-nums text-gray-500">
                {step.done ? time(step.at) : 'Pendiente'}
                {step.minutes != null && <span className="ml-1.5 text-xs text-gray-400">+{durationLabel(step.minutes)}</span>}
              </p>
            </div>
          </li>
        ))}
      </ol>

      {total != null && (
        <p className="mx-4 mb-4 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700">
          Entregado en <span className="font-semibold text-gray-900">{durationLabel(total)}</span> desde que quedó listo.
        </p>
      )}

      {order.delivery_photo_url && (
        <a href={order.delivery_photo_url} target="_blank" rel="noopener noreferrer"
          className="group relative block border-t border-gray-200" aria-label="Ver la foto de la entrega en tamaño completo">
          <img src={order.delivery_photo_url} alt="Foto de la entrega" loading="lazy"
            className="h-56 w-full object-cover bg-gray-100 transition-opacity group-hover:opacity-90" />
          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold text-white">
            <ExternalLink className="size-3.5" aria-hidden="true" /> Foto de la entrega
          </span>
        </a>
      )}
    </section>
  );
}
