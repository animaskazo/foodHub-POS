import React from 'react';

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('es-CL');

const STATUS_LABEL = {
  pending: 'Recibido',
  confirmed: 'Confirmado',
  preparing: 'En preparación',
  ready: 'Listo',
};

const STATUS_STYLE = {
  pending: 'bg-gray-100 text-gray-700',
  confirmed: 'bg-gray-100 text-gray-700',
  preparing: 'bg-amber-100 text-amber-800',
  ready: 'bg-green-100 text-green-800',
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

    <div className="space-y-3">
      {orders.map((order) => (
        <div key={order.id} className="rounded-2xl border border-gray-200 bg-white p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="font-bold text-gray-900">Pedido #{order.order_number}</span>
            <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${STATUS_STYLE[order.status] || 'bg-gray-100 text-gray-700'}`}>
              {STATUS_LABEL[order.status] || order.status}
            </span>
          </div>
          <ul className="mt-2 space-y-1">
            {(order.items || []).map((item, i) => (
              <li key={i} className="text-sm text-gray-700">
                {item.quantity} × {item.name}
              </li>
            ))}
          </ul>
          <div className="mt-3 text-right font-bold text-gray-900">${fmt(order.total)}</div>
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
