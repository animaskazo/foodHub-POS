import React from 'react';
import { Bike, ExternalLink } from 'lucide-react';

const time = (iso) => new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });

// Reparto propio: quién lo lleva (staff con rol driver, desde la app móvil), cuándo
// lo tomó y entregó, y la foto que dejó como comprobante.
export default function OwnDeliveryCard({ order }) {
  if (!order || order.delivery_type !== 'delivery' || order.uber_delivery_id) return null;
  if (!order.driver_id && !order.delivery_photo_url) return null;
  const name = order.driver?.full_name || 'Repartidor';
  const steps = [
    order.picked_up_at && `Tomó el pedido a las ${time(order.picked_up_at)}`,
    order.status === 'delivered' && order.delivered_at && `Entregó a las ${time(order.delivered_at)}`,
  ].filter(Boolean);
  return (
    <div className="mt-4 rounded-xl border border-gray-200 bg-white overflow-hidden">
      <div className="flex items-start gap-3 p-4">
        <Bike className="size-5 text-gray-400 mt-0.5 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-xs font-medium text-gray-500">Repartidor</p>
          <p className="text-base font-semibold text-gray-900 truncate">{name}</p>
          {steps.length > 0 && <p className="text-sm text-gray-500">{steps.join(' · ')}</p>}
        </div>
      </div>
      {order.delivery_photo_url && (
        <a href={order.delivery_photo_url} target="_blank" rel="noopener noreferrer"
          className="group relative block border-t border-gray-200" aria-label="Ver la foto de la entrega en tamaño completo">
          <img src={order.delivery_photo_url} alt="Foto de la entrega" loading="lazy"
            className="h-48 w-full object-cover bg-gray-100" />
          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold text-white">
            <ExternalLink className="size-3.5" aria-hidden="true" /> Foto de la entrega
          </span>
        </a>
      )}
    </div>
  );
}
