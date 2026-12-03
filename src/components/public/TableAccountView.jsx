import React from 'react';
import { parseBundleLimits } from '../../services/catalogService';
import { Button } from '@/components/ui/button';
import { Info } from 'lucide-react';

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('es-CL');

const STATUS_LABEL = {
  pending: 'Recibido',
  confirmed: 'Confirmado',
  preparing: 'En preparación',
  ready: 'Listo',
};

const cleanDescription = (desc) => {
  if (!desc) return '';
  try {
    return parseBundleLimits(desc).cleanDescription || '';
  } catch {
    return desc;
  }
};

const formatTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
};

// Agrupa los productos de un pedido por ronda, en el orden en que se agregaron
const groupRounds = (items = []) => {
  const rounds = new Map();
  items.forEach((item) => {
    const key = item.round || 1;
    if (!rounds.has(key)) rounds.set(key, { round: key, at: item.added_at, items: [] });
    rounds.get(key).items.push(item);
  });
  return [...rounds.values()];
};

const TableAccountView = ({
  tableName,
  orders = [],
  total = 0,
  canPay = false,
  notice = null,
  paying = false,
  onAddProducts,
  onPay,
}) => {
  const itemCount = orders.reduce(
    (sum, o) => sum + (o.items || []).reduce((s, i) => s + Number(i.quantity || 0), 0),
    0
  );

  return (
    <div className="bg-white">
      <div className="mx-auto w-full max-w-xl px-5 pt-6">
        {/* Encabezado */}
        <div className="flex items-baseline justify-between gap-4">
          <h1 className="font-black text-2xl text-gray-900">{tableName}</h1>
          <p className="text-sm text-gray-500">
            {itemCount} {itemCount === 1 ? 'producto' : 'productos'}
          </p>
        </div>

        {notice && <p className="mt-3 text-sm text-gray-600">{notice}</p>}

        {/* Pedidos y rondas */}
        <div className="mt-6 flex flex-col gap-8">
          {orders.map((order) => (
            <section key={order.id}>
              <div className="flex items-baseline justify-between gap-3 pb-2 border-b border-gray-900">
                <h2 className="text-base font-black text-gray-900">Pedido #{order.order_number}</h2>
                <span className="text-xs font-semibold text-gray-500">
                  {STATUS_LABEL[order.status] || order.status}
                </span>
              </div>

              {groupRounds(order.items).map((round, idx) => (
                <div key={round.round} className="mt-5 first:mt-4">
                  <div className="flex items-center gap-3 mb-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                      Ronda {idx + 1}
                    </span>
                    <span className="h-px flex-1 bg-gray-200" aria-hidden="true" />
                    <span className="text-[11px] text-gray-400">{formatTime(round.at)}</span>
                  </div>

                  <ul className="flex flex-col divide-y divide-gray-100">
                    {round.items.map((item, i) => {
                      const desc = cleanDescription(item.description);
                      return (
                        <li key={i} className="flex items-center gap-4 py-4 first:pt-2 last:pb-0">
                          <div className="relative shrink-0">
                            {item.image ? (
                              <img
                                src={item.image}
                                alt={item.name}
                                className="h-16 w-16 rounded-xl object-cover bg-gray-100"
                              />
                            ) : (
                              <div className="h-16 w-16 rounded-xl bg-gray-100" aria-hidden="true" />
                            )}
                            <span
                              className="absolute -top-2 -right-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-black px-1.5 text-xs font-bold text-white ring-2 ring-white"
                              aria-label={`Cantidad: ${item.quantity}`}
                            >
                              {item.quantity}
                            </span>
                          </div>

                          <div className="flex-1 min-w-0">
                            <p className="text-[15px] font-semibold text-gray-900 leading-snug">{item.name}</p>
                            {desc && (
                              <p className="text-xs text-gray-400 mt-1 leading-relaxed line-clamp-3">{desc}</p>
                            )}
                          </div>

                          <span className="text-sm font-bold text-gray-900 shrink-0">${fmt(item.total)}</span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </section>
          ))}
        </div>

        {/* Total */}
        <div className="mt-8 flex items-center justify-between">
          <span className="text-sm text-gray-500">Total de la cuenta</span>
          <span className="text-2xl font-black text-gray-900">${fmt(total)}</span>
        </div>

        {!canPay && (
          <p className="mt-4 text-sm text-gray-500">
            Esta cuenta tiene pagos registrados. Consulta con el personal.
          </p>
        )}
      </div>

      {/* Acciones fijas */}
      <div className="sticky bottom-0 z-40 mt-8 border-t border-gray-100 bg-white">
        <div className="mx-auto w-full max-w-xl px-5 pt-3 pb-[max(env(safe-area-inset-bottom),16px)]">
          <div className="flex items-center gap-3">
            <Button variant="outline" size="lg" onClick={onAddProducts} className="shrink-0 font-bold">
              Agregar
            </Button>
            <Button
              size="lg"
              onClick={onPay}
              disabled={!canPay}
              loading={paying}
              loadingText="Abriendo pago…"
              className="flex-1 font-bold"
            >
              Pagar cuenta · ${fmt(total)}
            </Button>
          </div>
          <div className="mt-3 flex items-start gap-2 text-sm leading-5 text-gray-500">
            <Info className="mt-[2px] h-4 w-4 shrink-0 text-gray-900" strokeWidth={2} aria-hidden="true" />
            <p>Paga con tus tarjetas desde Apple Pay o Google Pay, o con cualquier otra tarjeta.</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TableAccountView;
