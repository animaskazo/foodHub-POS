import React, { useEffect, useState } from 'react';
import { Loader2, PackageSearch } from 'lucide-react';
import Modal from '../ui/Modal';
import { findPublicOrder } from '../../services/publicOrderService';

const savedPhone = () => {
  try { return JSON.parse(localStorage.getItem('checkout_customer_form') || '{}').phone || ''; } catch { return ''; }
};

const inputClass = 'w-full rounded-2xl border-2 border-gray-200 bg-white px-4 py-3.5 text-base font-medium text-gray-900 placeholder:text-gray-400 transition-colors focus:border-black focus:outline-none';

// Modal "Seguir mi pedido": pide número de pedido y teléfono, y entrega el pedido encontrado.
export default function TrackOrderModal({ isOpen, onClose, organizationId, onFound }) {
  const [orderNumber, setOrderNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setPhone((current) => current || savedPhone());
  }, [isOpen]);

  const phoneDigits = phone.replace(/\D/g, '');
  const canSearch = orderNumber.replace(/\D/g, '').length > 0 && phoneDigits.length >= 8 && !searching;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!canSearch) return;
    setSearching(true);
    setError('');
    try {
      const order = await findPublicOrder({ organizationId, orderNumber, phone });
      if (order) onFound(order);
      else setError('No encontramos un pedido con esos datos. Revisa el número y usa el mismo teléfono con que hiciste el pedido.');
    } catch (err) {
      console.error('No se pudo buscar el pedido', err);
      setError('No pudimos buscar tu pedido. Revisa tu conexión e inténtalo de nuevo.');
    } finally {
      setSearching(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-md"
      title={(
        <span className="flex items-center gap-2.5">
          <PackageSearch className="size-5 text-black" aria-hidden="true" />
          <span className="text-lg font-bold text-gray-900">Seguir mi pedido</span>
        </span>
      )}>
      <form onSubmit={handleSubmit} className="space-y-4 px-6 pb-6 pt-4" noValidate>
        <p className="text-sm leading-6 text-gray-600">
          Ingresa el número de tu pedido y el teléfono que usaste al pedir.
        </p>
        <div className="space-y-1.5">
          <label htmlFor="track-order-number" className="text-sm font-semibold text-gray-900">Número de pedido</label>
          <input id="track-order-number" value={orderNumber} onChange={(event) => setOrderNumber(event.target.value)}
            inputMode="numeric" autoComplete="off" placeholder="Ej.: 0042" className={inputClass} autoFocus />
          <p className="text-xs text-gray-500">Aparece en la confirmación y en el correo de tu pedido.</p>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="track-order-phone" className="text-sm font-semibold text-gray-900">Teléfono</label>
          <input id="track-order-phone" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)}
            autoComplete="tel" placeholder="+56 9 1234 5678" className={inputClass} />
        </div>
        {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={!canSearch}
          className="flex h-14 w-full items-center justify-center gap-2 rounded-full bg-black text-base font-bold text-white transition-colors hover:bg-gray-900 disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400">
          {searching ? <><Loader2 className="size-5 animate-spin" aria-hidden="true" /> Buscando…</> : 'Ver estado del pedido'}
        </button>
      </form>
    </Modal>
  );
}
