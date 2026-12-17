import { useState } from 'react';
import Modal from '@/components/ui/Modal';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { contrastText, safeColor, safeHref } from '../../../supabase/functions/_shared/marketing-email.js';
import { normalizeUrl } from '@/utils/marketing';

const inputClass = 'h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-400 focus-visible:outline-2 focus-visible:outline-black aria-[invalid=true]:border-red-500';
// El Modal no agrega padding al pie: cada diálogo lo define, como en el resto de la app.
// En móvil las acciones se apilan a todo el ancho, con la principal arriba.
const footerClass = 'flex flex-col-reverse gap-2 px-6 py-4 sm:flex-row sm:items-center sm:justify-end';
const footerButton = 'w-full sm:w-auto';
const removeButton = 'w-full sm:mr-auto sm:w-auto';

function Field({ id, label, hint, error, action, children }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="block text-sm font-semibold text-gray-900">{label}</label>
        {action}
      </div>
      {children}
      {error
        ? <p id={`${id}-message`} className="text-xs font-medium text-red-700">{error}</p>
        : hint && <p id={`${id}-message`} className="text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

const URL_ERROR = 'Usa una dirección web, por ejemplo https://mitienda.cl.';

export function LinkDialog({ initialHref, onClose, onSave }) {
  const [href, setHref] = useState(initialHref || '');
  const url = normalizeUrl(href);
  const invalid = Boolean(href.trim()) && !safeHref(url);
  return (
    <Modal isOpen onClose={onClose} title={initialHref ? 'Editar enlace' : 'Agregar enlace'} maxWidth="max-w-md"
      footer={(
        <div className={footerClass}>
          {initialHref && <Button variant="destructive" className={removeButton} onClick={() => onSave('')}>Quitar enlace</Button>}
          <Button variant="outline" className={footerButton} onClick={onClose}>Cancelar</Button>
          <Button type="submit" className={footerButton} form="email-link-form" disabled={!href.trim() || invalid}>Guardar enlace</Button>
        </div>
      )}>
      <form id="email-link-form" className="space-y-4 p-6" onSubmit={(event) => { event.preventDefault(); if (href.trim() && !invalid) onSave(url); }}>
        <Field id="email-link-href" label="Dirección" error={invalid && URL_ERROR}
          hint="Si no seleccionaste texto, se agrega la dirección como enlace.">
          <input id="email-link-href" className={inputClass} value={href} onChange={(event) => setHref(event.target.value)}
            placeholder="https://" autoFocus inputMode="url" aria-invalid={invalid} aria-describedby="email-link-href-message" />
        </Field>
      </form>
    </Modal>
  );
}

const ALIGN_OPTIONS = [
  { value: 'left', label: 'Izquierda', justify: 'justify-start' },
  { value: 'center', label: 'Centro', justify: 'justify-center' },
  { value: 'right', label: 'Derecha', justify: 'justify-end' },
];

export function ButtonDialog({ initial, brand, onClose, onSave, onRemove }) {
  const [label, setLabel] = useState(initial.label || '');
  const [href, setHref] = useState(initial.href || '');
  const [align, setAlign] = useState(initial.align || 'center');
  const url = normalizeUrl(href);
  const invalidUrl = Boolean(href.trim()) && !safeHref(url);
  const canSave = Boolean(label.trim() && href.trim() && !invalidUrl);
  const storeUrl = brand?.storeUrl || '';
  const color = safeColor(brand?.color);
  const justify = ALIGN_OPTIONS.find((option) => option.value === align)?.justify || 'justify-center';

  return (
    <Modal isOpen onClose={onClose} title={initial.editing ? 'Editar botón' : 'Insertar botón'} maxWidth="max-w-md"
      footer={(
        <div className={footerClass}>
          {onRemove && <Button variant="destructive" className={removeButton} onClick={onRemove}>Quitar botón</Button>}
          <Button variant="outline" className={footerButton} onClick={onClose}>Cancelar</Button>
          <Button type="submit" className={footerButton} form="email-button-form" disabled={!canSave}>{initial.editing ? 'Guardar botón' : 'Insertar botón'}</Button>
        </div>
      )}>
      <form id="email-button-form" className="space-y-5 p-6"
        onSubmit={(event) => { event.preventDefault(); if (canSave) onSave({ label: label.trim().slice(0, 60), href: url, align }); }}>
        {/* Así se verá en el correo: color de la marca y posición elegida. */}
        <div className={cn('flex rounded-2xl bg-gray-50 px-4 py-6', justify)} aria-hidden="true">
          <span className="inline-block max-w-full truncate rounded-full px-7 py-3.5 text-base font-bold leading-none"
            style={{ background: color, color: contrastText(color) }}>
            {label.trim() || 'Texto del botón'}
          </span>
        </div>

        <Field id="email-button-label" label="Texto del botón" hint="Corto y con un verbo: «Pedir ahora», «Ver la carta».">
          <input id="email-button-label" className={inputClass} value={label} maxLength={60} onChange={(event) => setLabel(event.target.value)}
            autoFocus aria-describedby="email-button-label-message" />
        </Field>

        <Field id="email-button-href" label="Lleva a" error={invalidUrl && URL_ERROR}
          hint={storeUrl && url === storeUrl ? 'Tu tienda online.' : 'La página que se abre al tocar el botón.'}
          action={storeUrl && url !== storeUrl && (
            <button type="button" onClick={() => setHref(storeUrl)}
              className="rounded text-xs font-semibold text-gray-900 underline underline-offset-2 hover:no-underline focus-visible:outline-2 focus-visible:outline-black">
              Usar mi tienda online
            </button>
          )}>
          <input id="email-button-href" className={inputClass} value={href} onChange={(event) => setHref(event.target.value)}
            placeholder="https://" inputMode="url" aria-invalid={invalidUrl} aria-describedby="email-button-href-message" />
        </Field>

        <fieldset className="space-y-1.5">
          <legend className="mb-1.5 text-sm font-semibold text-gray-900">Posición</legend>
          <div className="grid grid-cols-3 gap-1 rounded-full bg-gray-100 p-1">
            {ALIGN_OPTIONS.map((option) => (
              <label key={option.value} className={cn('flex min-h-9 cursor-pointer items-center justify-center rounded-full text-sm font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-black',
                align === option.value ? 'bg-white text-black shadow-sm' : 'text-gray-500 hover:text-black')}>
                <input type="radio" name="email-button-align" value={option.value} checked={align === option.value} onChange={() => setAlign(option.value)} className="sr-only" />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
