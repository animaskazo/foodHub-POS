import React, { useEffect, useId, useState } from 'react';
import { Loader2, ShoppingBag, X } from 'lucide-react';
import BottomSheet from '../ui/BottomSheet';
import OrderStatusPanel from './OrderStatusPanel';
import { findPublicOrder, getPublicOrderById } from '../../services/publicOrderService';
import './orderTracking.css';

const savedPhone = () => {
  try { return JSON.parse(localStorage.getItem('checkout_customer_form') || '{}').phone || ''; } catch { return ''; }
};

function Field({ id, label, children }) {
  return (
    <label htmlFor={id} className="flex min-h-[52px] items-center gap-3 px-4">
      <span className="w-24 shrink-0 text-[15px] font-medium text-gray-900">{label}</span>
      {children}
    </label>
  );
}

const inputClass = 'min-w-0 flex-1 bg-transparent py-3.5 text-[16px] text-gray-900 placeholder:text-gray-400 focus:outline-none';

// "Seguir mi pedido": una sola hoja que primero busca (número + teléfono) y luego muestra el estado.
export default function TrackOrderModal({ isOpen, onClose, org }) {
  const titleId = useId();
  const [orderNumber, setOrderNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [searching, setSearching] = useState(false);
  const [order, setOrder] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setPhone((current) => current || savedPhone());
  }, [isOpen]);

  const canSearch = orderNumber.replace(/\D/g, '').length > 0 && phone.replace(/\D/g, '').length >= 8 && !searching;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!canSearch) return;
    setSearching(true);
    setError('');
    try {
      const found = await findPublicOrder({ organizationId: org?.id, orderNumber, phone });
      const detail = found ? await getPublicOrderById(found.id) : null;
      if (detail) setOrder(detail);
      else setError('No encontramos un pedido con esos datos. Revisa el número y usa el mismo teléfono con que pediste.');
    } catch (err) {
      console.error('No se pudo buscar el pedido', err);
      setError('No pudimos buscar tu pedido. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} labelledBy={titleId}>
      {({ dragHandlers }) => (order ? (
        <div key={order.id} className="track-content-in flex min-h-0 flex-1 flex-col">
          <OrderStatusPanel order={order} org={org} onClose={onClose} titleId={titleId} dragHandlers={dragHandlers}
            onSearchAgain={() => { setOrder(null); setOrderNumber(''); }} />
        </div>
      ) : (
        <div key="search" className="track-content-in flex min-h-0 flex-1 flex-col overflow-y-auto">
          <header {...dragHandlers} className="touch-none px-5 pb-5 pt-2 sm:pt-5">
            <div className="flex items-start justify-between gap-3">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-black">
                <ShoppingBag className="size-6 text-white" aria-hidden="true" />
              </span>
              <button type="button" onClick={onClose} aria-label="Cerrar"
                className="track-pressable flex size-8 items-center justify-center rounded-full bg-black/[0.06] text-gray-600 hover:bg-black/10 focus-visible:outline-2 focus-visible:outline-black">
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <h2 id={titleId} className="mt-4 text-[28px] font-bold leading-[1.1] tracking-[-0.02em] text-gray-950">Seguir mi pedido</h2>
            <p className="mt-1.5 text-[15px] leading-[22px] text-gray-600">
              Ingresa el número de tu pedido y el teléfono con que lo hiciste.
            </p>
          </header>

          <form onSubmit={handleSubmit} noValidate className="space-y-3 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <div className="divide-y divide-gray-100 overflow-hidden rounded-2xl bg-white">
              <Field id="track-order-number" label="N.º pedido">
                <input id="track-order-number" data-autofocus value={orderNumber} onChange={(event) => setOrderNumber(event.target.value)}
                  inputMode="numeric" autoComplete="off" placeholder="Ej.: 0117" className={inputClass} />
              </Field>
              <Field id="track-order-phone" label="Teléfono">
                <input id="track-order-phone" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)}
                  autoComplete="tel" placeholder="+56 9 1234 5678" className={inputClass} />
              </Field>
            </div>
            <p className="px-4 text-[13px] leading-[18px] text-gray-500">
              El número aparece en la confirmación y en el correo de tu pedido.
            </p>

            {error && (
              <p role="alert" className="track-content-in rounded-2xl bg-red-50 px-4 py-3 text-[14px] leading-5 text-red-700">{error}</p>
            )}

            <button type="submit" disabled={!canSearch}
              className="track-pressable flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-black text-[16px] font-semibold text-white hover:bg-gray-900 disabled:cursor-not-allowed disabled:bg-black/10 disabled:text-gray-400">
              {searching ? <><Loader2 className="size-5 animate-spin" aria-hidden="true" /> Buscando…</> : 'Ver estado'}
            </button>
          </form>
        </div>
      ))}
    </BottomSheet>
  );
}
