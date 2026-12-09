import React, { useEffect, useRef, useState } from 'react';
import { Delete, Trash2 } from 'lucide-react';
import Modal from '../ui/Modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CUSTOM_AMOUNT_NAME } from '../../utils/customAmount';

const MAX_DIGITS = 8; // hasta $99.999.999
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'back'];

const fmt = (n) => Number(n || 0).toLocaleString('es-CL');

const appendDigit = (digits, key) => {
  if (key === 'back') return digits.slice(0, -1);
  const next = (digits + key).replace(/^0+/, '');
  return next.length > MAX_DIGITS ? digits : next;
};

// Cobro de un monto que no está en los productos: teclado numérico táctil y
// descripción opcional. Con `initialItem` edita (o elimina) una línea ya agregada.
// En móvil ocupa la pantalla completa, como el modal de pago.
const CustomAmountModal = ({ isOpen, onClose, onConfirm, onDelete, initialItem = null }) => {
  const [digits, setDigits] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setDigits(initialItem ? String(initialItem.price) : '');
    setDescription(initialItem && initialItem.name !== CUSTOM_AMOUNT_NAME ? initialItem.name : '');
  }, [isOpen, initialItem]);

  const amount = Number(digits || 0);
  const isEditing = Boolean(initialItem);

  const confirm = () => {
    if (amount <= 0) return;
    onConfirm({ amount, description: description.trim() });
  };

  // Teclado físico (números, Backspace, Enter) fuera del campo de descripción.
  const confirmRef = useRef(confirm);
  confirmRef.current = confirm;
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (/^[0-9]$/.test(e.key)) setDigits((d) => appendDigit(d, e.key));
      else if (e.key === 'Backspace') setDigits((d) => appendDigit(d, 'back'));
      else if (e.key === 'Enter') confirmRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Editar monto libre' : 'Monto libre'}
      maxWidth="max-w-sm"
      fullScreenOnMobile
      footer={(
        <div className="flex gap-3 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-6 sm:pb-[calc(1.5rem+env(safe-area-inset-bottom))] md:pt-4 md:pb-5 short:pt-3 short:pb-4">
          {/* Eliminar va junto a la acción principal para no sumar otra fila de alto */}
          {isEditing && onDelete && (
            <Button
              variant="destructive"
              size="lg"
              onClick={() => onDelete(initialItem.cartItemId)}
              aria-label="Eliminar monto"
              title="Eliminar monto"
              className="h-16 w-16 shrink-0 px-0 md:h-14 md:w-14"
            >
              <Trash2 className="size-6" aria-hidden="true" />
            </Button>
          )}
          <Button
            size="lg"
            onClick={confirm}
            disabled={amount <= 0}
            className="flex-1 flex items-center justify-between font-bold shadow-md h-16 md:h-14 text-lg px-6"
          >
            <span>{isEditing ? 'Actualizar' : 'Agregar al carrito'}</span>
            <span className="font-extrabold text-xl tabular-nums">${fmt(amount)}</span>
          </Button>
        </div>
      )}
    >
      {/* Siempre vertical. Móvil: pantalla completa y el teclado abajo, al alcance del
          pulgar. Escritorio: modal angosto y compacto para que todo quepa sin scroll. */}
      <div className="flex min-h-full flex-col gap-5 p-4 sm:p-6 md:gap-4 md:py-5 short:gap-3 short:py-3">
        {/* Monto: mismo estilo que el total del modal de pago */}
        <div className="flex flex-1 flex-col items-center justify-center py-6 text-center md:flex-none md:rounded-2xl md:bg-gray-50 md:py-4 short:py-2" aria-live="polite">
          <span className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-500">Monto a cobrar</span>
          <span className={`text-5xl md:text-4xl short:text-3xl font-black tracking-tight tabular-nums ${amount > 0 ? 'text-gray-900' : 'text-gray-300'}`}>
            ${fmt(amount)}
          </span>
        </div>

        <div>
          <label htmlFor="custom-amount-description" className="mb-2 md:mb-1.5 short:sr-only block text-xs font-semibold uppercase tracking-wider text-gray-500">
            Descripción
          </label>
          <Input
            id="custom-amount-description"
            value={description}
            maxLength={60}
            onChange={(e) => setDescription(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') confirm(); }}
            placeholder="Ej: Bolsa extra (opcional)"
            className="h-12 md:h-11 bg-gray-50"
          />
        </div>

        <div className="grid grid-cols-3 gap-2">
          {KEYS.map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setDigits((d) => appendDigit(d, key))}
              aria-label={key === 'back' ? 'Borrar último dígito' : key}
              className={`flex h-16 md:h-12 short:h-11 items-center justify-center rounded-2xl text-2xl md:text-xl font-bold tabular-nums transition-colors select-none active:scale-[0.97] ${
                key === 'back'
                  ? 'bg-gray-100 text-gray-600 hover:bg-gray-200 active:bg-gray-300'
                  : 'border border-gray-200 bg-white text-gray-900 hover:bg-gray-50 active:bg-gray-100'
              }`}
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >
              {key === 'back' ? <Delete className="h-6 w-6" aria-hidden="true" /> : key}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
};

export default CustomAmountModal;
