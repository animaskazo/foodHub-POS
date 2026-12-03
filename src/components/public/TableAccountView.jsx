import React from 'react';
import { parseBundleLimits } from '../../services/catalogService';

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('es-CL');

const STATUS_LABEL = {
  pending: 'Recibido',
  confirmed: 'Confirmado',
  preparing: 'En preparación',
  ready: 'Listo',
};

const STATUS_TEXT = {
  pending: 'text-gray-500',
  confirmed: 'text-gray-500',
  preparing: 'text-amber-700',
  ready: 'text-green-700',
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
}) => (
  <div className="flex flex-col gap-5 px-4 py-6 max-w-xl mx-auto">
    <div>
      <p className="text-xs font-bold uppercase tracking-wider text-gray-500">Mesa</p>
      <h1 className="font-black text-2xl text-gray-900">{tableName}</h1>
    </div>

    {notice && (
      <div className="rounded-2xl bg-gray-50 border border-gray-200 px-4 py-3 text-sm text-gray-800">
        {notice}
      </div>
    )}

    <div className="flex flex-col">
      {orders.map((order) => (
        <div key={order.id} className="py-3 border-b border-gray-100 last:border-b-0">
          <p className={`text-xs font-bold uppercase tracking-wider mb-2 ${STATUS_TEXT[order.status] || 'text-gray-500'}`}>
            Pedido #{order.order_number} · {STATUS_LABEL[order.status] || order.status}
          </p>
          <ul className="flex flex-col gap-4">
            {(order.items || []).map((item, i) => (
              <li key={i} className="flex gap-3">
                {item.image ? (
                  <img
                    src={item.image}
                    alt={item.name}
                    className="h-16 w-16 shrink-0 rounded-xl object-cover bg-gray-100"
                  />
                ) : (
                  <div className="h-16 w-16 shrink-0 rounded-xl bg-gray-100" aria-hidden="true" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-gray-900 leading-tight">
                    {item.quantity} × {item.name}
                  </p>
                  {cleanDescription(item.description) && (
                    <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">
                      {cleanDescription(item.description)}
                    </p>
                  )}
                </div>
                <span className="font-bold text-gray-900 shrink-0">${fmt(item.total)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>

    <div className="flex items-center justify-between border-t border-gray-200 pt-4">
      <span className="font-bold text-gray-900">Total de la cuenta</span>
      <span className="font-black text-2xl text-gray-900">${fmt(total)}</span>
    </div>

    {!canPay && (
      <p className="text-sm text-gray-600">
        Esta cuenta tiene pagos registrados. Consulta con el personal.
      </p>
    )}

    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={onPay}
        disabled={!canPay || paying}
        className="h-14 rounded-full bg-black text-white font-bold text-[17px] disabled:bg-gray-400 disabled:cursor-not-allowed"
      >
        {paying ? 'Abriendo pago…' : `Pagar cuenta · $${fmt(total)}`}
      </button>
      <button
        type="button"
        onClick={onAddProducts}
        className="h-12 rounded-full border-2 border-black text-black font-bold"
      >
        Agregar productos
      </button>
    </div>
  </div>
);

export default TableAccountView;
