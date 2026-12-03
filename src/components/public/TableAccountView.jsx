import React from 'react';
import { parseBundleLimits } from '../../services/catalogService';

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('es-CL');

const STATUS = {
  pending: { label: 'Recibido', cls: 'bg-gray-100 text-gray-700' },
  confirmed: { label: 'Confirmado', cls: 'bg-gray-100 text-gray-700' },
  preparing: { label: 'En preparación', cls: 'bg-amber-100 text-amber-800' },
  ready: { label: 'Listo', cls: 'bg-green-100 text-green-800' },
};

const cleanDescription = (desc) => {
  if (!desc) return '';
  try {
    return parseBundleLimits(desc).cleanDescription || '';
  } catch {
    return desc;
  }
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
    <div className="min-h-[60vh] pb-40">
      {/* Encabezado */}
      <header className="px-5 pt-6 pb-5 bg-black text-white rounded-b-[28px]">
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/60">Tu cuenta</p>
        <div className="mt-1 flex items-end justify-between gap-4">
          <h1 className="font-black text-3xl leading-none">{tableName}</h1>
          <div className="text-right">
            <p className="text-xs text-white/60">{itemCount} {itemCount === 1 ? 'producto' : 'productos'}</p>
            <p className="font-black text-2xl leading-none mt-1">${fmt(total)}</p>
          </div>
        </div>
      </header>

      <div className="px-4 max-w-xl mx-auto">
        {notice && (
          <div className="mt-4 rounded-2xl bg-gray-50 border border-gray-200 px-4 py-3 text-sm text-gray-800">
            {notice}
          </div>
        )}

        {/* Pedidos y productos */}
        <div className="mt-5 flex flex-col gap-6">
          {orders.map((order) => {
            const status = STATUS[order.status] || { label: order.status, cls: 'bg-gray-100 text-gray-700' };
            return (
              <section key={order.id}>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-gray-500">Pedido #{order.order_number}</span>
                  <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${status.cls}`}>
                    {status.label}
                  </span>
                </div>

                <ul className="flex flex-col divide-y divide-gray-100">
                  {(order.items || []).map((item, i) => {
                    const desc = cleanDescription(item.description);
                    return (
                      <li key={i} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                        {item.image ? (
                          <img
                            src={item.image}
                            alt={item.name}
                            className="h-[72px] w-[72px] shrink-0 rounded-2xl object-cover bg-gray-100"
                          />
                        ) : (
                          <div className="h-[72px] w-[72px] shrink-0 rounded-2xl bg-gray-100" aria-hidden="true" />
                        )}

                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-gray-900 leading-snug">
                            <span className="text-gray-500 font-semibold">{item.quantity}×</span> {item.name}
                          </p>
                          {desc && (
                            <p className="text-xs text-gray-500 mt-1 leading-relaxed line-clamp-2">{desc}</p>
                          )}
                        </div>

                        <span className="font-black text-gray-900 text-[15px] shrink-0 self-start">
                          ${fmt(item.total)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>

        {!canPay && (
          <p className="mt-6 rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900">
            Esta cuenta tiene pagos registrados. Consulta con el personal.
          </p>
        )}
      </div>

      {/* Barra de acciones fija */}
      <div className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-gray-200 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),16px)]">
        <div className="max-w-xl mx-auto flex items-center gap-3">
          <button
            type="button"
            onClick={onAddProducts}
            className="h-14 px-5 rounded-full border-2 border-black text-black font-bold whitespace-nowrap"
          >
            Agregar
          </button>
          <button
            type="button"
            onClick={onPay}
            disabled={!canPay || paying}
            className="flex-1 h-14 rounded-full bg-black text-white font-bold text-[16px] disabled:bg-gray-400 disabled:cursor-not-allowed"
          >
            {paying ? 'Abriendo pago…' : `Pagar cuenta · $${fmt(total)}`}
          </button>
        </div>
        <p className="max-w-xl mx-auto mt-2 text-center text-[11px] text-gray-500">
          Paga con tus tarjetas desde Apple Pay o Google Pay, o con cualquier otra tarjeta.
        </p>
      </div>
    </div>
  );
};

export default TableAccountView;
