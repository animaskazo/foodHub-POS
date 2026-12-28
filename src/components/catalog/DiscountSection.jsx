import React, { useId, useState } from 'react';
import { BadgePercent, Pencil, Plus } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import Modal from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import {
  DISCOUNTS_ENABLED, DISCOUNT_CHANNELS, DISCOUNT_CHANNEL_LABELS, discountAmountFor,
  dayToStart, discountLabel, validateDiscountForm,
} from '../../utils/discounts';

const fmt = value => `$${Math.round(Number(value) || 0).toLocaleString('es-CL')}`;
const shortDay = value => dayToStart(value)?.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }).replace('.', '');

// Frase corta y legible: «en todos los canales, hasta el 31 dic».
function detailsOf(form) {
  const names = form.discount_channels.map(c => DISCOUNT_CHANNEL_LABELS[c]);
  const where = names.length === DISCOUNT_CHANNELS.length ? 'en todos los canales'
    : names.length ? `solo en ${names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names.at(-1)}` : names[0]}` : 'sin canales';
  const { discount_starts_at: from, discount_ends_at: to } = form;
  const when = from && to ? `del ${shortDay(from)} al ${shortDay(to)}`
    : from ? `desde el ${shortDay(from)}` : to ? `hasta el ${shortDay(to)}` : 'sin fecha de término';
  return `${where}, ${when}`;
}

/**
 * Sección «Descuento» de los editores de producto y categoría (mismas reglas que la app móvil).
 * En la página: interruptor a la derecha; a la izquierda el descuento (cifra grande, como una
 * etiqueta de precio), dónde y cuándo rige, y debajo el botón para configurarlo. El precio, los
 * puntos de venta y la vigencia se editan en un modal; «Aplicar» lo deja en el borrador y se guarda
 * con el botón Guardar de la página.
 */
export default function DiscountSection({ value, onChange, scope = 'product', basePrice }) {
  const [editing, setEditing] = useState(false);
  const configured = Number(value.discount_value) > 0 && !validateDiscountForm({ ...value, discount_active: true });
  const titleId = useId();
  const tag = configured ? discountLabel({ discount_type: value.discount_type, discount_value: value.discount_value }) : '';
  const off = configured && !(value.discount_active && DISCOUNTS_ENABLED);

  return (
    <div>
      <p className="text-lg font-bold mb-3 px-1">Descuento</p>
      <div className="bg-white rounded-xl border border-gray-100 px-5 py-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4">
          <BadgePercent className="hidden size-5 shrink-0 text-black sm:block sm:mt-0.5" strokeWidth={2} aria-hidden="true" />
          <div className="min-w-0">
            <p id={titleId} className="text-sm font-medium text-gray-900">Descuento activo</p>

            {configured ? (
              <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className={cn('text-[28px] leading-none font-bold tracking-tight tabular-nums',
                  off ? 'text-gray-400' : 'text-gray-900')}>
                  {tag.replace('-', '−')}
                </span>
                <span className="text-sm text-gray-600">{detailsOf(value)}</span>
              </div>
            ) : (
              <p className="mt-1 text-xs leading-relaxed text-gray-500">
                {scope === 'category'
                  ? 'Rebaja el precio de los productos de esta categoría en el POS, la tienda o WhatsApp.'
                  : 'Rebaja el precio de este producto en el POS, la tienda o WhatsApp.'}
              </p>
            )}

            <Button size="sm" variant="outline" className="mt-3" onClick={() => setEditing(true)}
              aria-describedby={titleId}>
              {configured ? <Pencil className="size-4" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
              {configured ? 'Editar descuento' : 'Configurar descuento'}
            </Button>

            {!DISCOUNTS_ENABLED && configured ? (
              <p className="mt-3 text-xs leading-relaxed text-gray-500">
                Queda guardado. Se podrá encender cuando el POS, la tienda y WhatsApp apliquen descuentos.
              </p>
            ) : null}
          </div>
          <div className="pt-0.5">
            <Switch aria-labelledby={titleId}
              checked={value.discount_active && DISCOUNTS_ENABLED}
              disabled={!DISCOUNTS_ENABLED || !configured}
              onCheckedChange={on => onChange({ ...value, discount_active: on })}
            />
          </div>
        </div>
      </div>
      <DiscountModal isOpen={editing} value={value} scope={scope} basePrice={basePrice}
        onClose={() => setEditing(false)}
        onApply={next => { onChange(next); setEditing(false); }} />
    </div>
  );
}

function DiscountModal({ isOpen, value, scope, basePrice, onClose, onApply }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Descuento" maxWidth="max-w-lg" fullScreenOnMobile>
      {/* key: cada apertura parte del valor actual del editor */}
      {isOpen && <DiscountFields key={JSON.stringify(value)} initial={value} scope={scope} basePrice={basePrice} onCancel={onClose} onApply={onApply} />}
    </Modal>
  );
}

function DiscountFields({ initial, scope, basePrice, onCancel, onApply }) {
  const [draft, setDraft] = useState(initial);
  const [tried, setTried] = useState(false);
  const set = patch => setDraft(d => ({ ...d, ...patch }));
  const hasValue = Number(draft.discount_value) > 0;
  const problem = hasValue ? validateDiscountForm({ ...draft, discount_active: true }) : '';
  const price = Math.round(Number(basePrice) || 0);
  const preview = scope === 'product' && hasValue && !problem && price > 0
    ? price - discountAmountFor(draft.discount_type, draft.discount_value, price) : null;
  const toggleChannel = channel => set({
    discount_channels: draft.discount_channels.includes(channel)
      ? draft.discount_channels.filter(c => c !== channel)
      : DISCOUNT_CHANNELS.filter(c => c === channel || draft.discount_channels.includes(c)),
  });
  const apply = () => {
    setTried(true);
    if (problem) return;
    // Sin valor no puede quedar encendido (lo exige la base).
    onApply(hasValue ? draft : { ...draft, discount_active: false });
  };

  return (
    <>
      <div className="p-6 space-y-7">
        <p className="text-sm text-gray-500 -mt-1">
          {scope === 'category'
            ? 'Aplica a los productos de esta categoría que no tengan un descuento propio.'
            : 'Si el producto tiene descuento propio, manda sobre el de su categoría. No se combina con cupones.'}
        </p>

        {/* Precio */}
        <section className="space-y-3">
          <h3 className="text-[15px] font-semibold text-gray-900">Precio</h3>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div role="radiogroup" aria-label="Tipo de descuento" className="inline-flex shrink-0 self-start rounded-full bg-gray-100 p-1">
              {[['percentage', 'Porcentaje'], ['fixed', 'Monto']].map(([type, label]) => (
                <button key={type} type="button" role="radio" aria-checked={draft.discount_type === type}
                  onClick={() => set({ discount_type: type })}
                  className={cn('h-9 rounded-full px-4 text-sm font-semibold transition-colors',
                    draft.discount_type === type ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-900')}>
                  {label}
                </button>
              ))}
            </div>
            <div className="form-field flex flex-1 items-center px-4 gap-1">
              {draft.discount_type === 'fixed' && <span className="text-[15px] font-medium text-gray-500">$</span>}
              <input
                autoFocus
                className="flex-1 min-w-0 h-12 bg-transparent text-[15px] outline-none placeholder-gray-400 font-medium"
                type="text" inputMode="numeric"
                placeholder={draft.discount_type === 'percentage' ? 'Ej: 20' : 'Ej: 1000'}
                aria-label={draft.discount_type === 'percentage' ? 'Porcentaje de descuento' : 'Monto de descuento en pesos'}
                value={draft.discount_value}
                onChange={e => set({ discount_value: e.target.value.replace(/[^\d]/g, '') })}
                onKeyDown={e => { if (e.key === 'Enter') apply(); }}
              />
              {draft.discount_type === 'percentage' && <span className="text-[15px] font-medium text-gray-500">%</span>}
            </div>
          </div>
          {preview !== null && (
            <p className="text-sm text-gray-600">
              <span className="line-through text-gray-400 mr-2">{fmt(price)}</span>
              <span className="font-semibold text-gray-900">{fmt(preview)}</span>
              <span className="text-gray-500"> con descuento. Variantes incluidas; los extras se cobran completos.</span>
            </p>
          )}
        </section>

        {/* Puntos de venta */}
        <section className="space-y-3">
          <div>
            <h3 className="text-[15px] font-semibold text-gray-900">Puntos de venta</h3>
            <p className="text-xs text-gray-500 mt-0.5">Dónde se cobra el precio con descuento.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {DISCOUNT_CHANNELS.map(channel => {
              const on = draft.discount_channels.includes(channel);
              return (
                <button key={channel} type="button" aria-pressed={on} onClick={() => toggleChannel(channel)}
                  className={cn('h-9 rounded-full border px-4 text-sm font-semibold transition-colors',
                    on ? 'border-black bg-black text-white' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-400')}>
                  {DISCOUNT_CHANNEL_LABELS[channel]}
                </button>
              );
            })}
          </div>
        </section>

        {/* Vigencia */}
        <section className="space-y-3">
          <div>
            <h3 className="text-[15px] font-semibold text-gray-900">Vigencia</h3>
            <p className="text-xs text-gray-500 mt-0.5">Opcional. Sin fechas, rige mientras esté activo. El último día se incluye completo.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[['discount_starts_at', 'Desde'], ['discount_ends_at', 'Hasta']].map(([key, label]) => (
              <label key={key} className="form-field flex items-center px-4 gap-3">
                <span className="text-sm text-gray-500 w-12 shrink-0">{label}</span>
                <input type="date" className="flex-1 min-w-0 h-12 bg-transparent text-[15px] outline-none"
                  value={draft[key] || ''} onChange={e => set({ [key]: e.target.value })} />
                {draft[key] ? (
                  <button type="button" onClick={() => set({ [key]: '' })} className="text-xs font-semibold text-gray-500 hover:text-gray-900">
                    Quitar
                  </button>
                ) : null}
              </label>
            ))}
          </div>
        </section>

        {(tried || hasValue) && problem ? <p className="text-sm text-red-600" role="alert">{problem}</p> : null}
      </div>
      <div className="sticky bottom-0 p-4 border-t border-gray-100 bg-white flex gap-3">
        <Button type="button" variant="outline" className="flex-1" onClick={onCancel}>Cancelar</Button>
        <Button type="button" className="flex-1" onClick={apply} disabled={!!problem}>Aplicar</Button>
      </div>
    </>
  );
}
