import { useState } from 'react';
import Modal from '@/components/ui/Modal';
import { Button } from '@/components/ui/button';
import { safeHref } from '../../../supabase/functions/_shared/marketing-email.js';
import { normalizeUrl } from '@/utils/marketing';

const inputClass = 'h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-400 focus-visible:outline-2 focus-visible:outline-black';

function Field({ id, label, hint, children }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-gray-900">{label}</label>
      {children}
      {hint && <p className="text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

export function LinkDialog({ initialHref, onClose, onSave }) {
  const [href, setHref] = useState(initialHref || '');
  const url = normalizeUrl(href);
  const invalid = Boolean(href.trim()) && !safeHref(url);
  return (
    <Modal isOpen onClose={onClose} title="Enlace" maxWidth="max-w-md"
      footer={(
        <div className="flex justify-end gap-2">
          {initialHref && <Button variant="ghost" onClick={() => onSave('')}>Quitar enlace</Button>}
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="email-link-form" disabled={!href.trim() || invalid}>Guardar enlace</Button>
        </div>
      )}>
      <form id="email-link-form" className="space-y-4 p-6" onSubmit={(event) => { event.preventDefault(); if (!invalid) onSave(url); }}>
        <Field id="email-link-href" label="Dirección" hint={invalid ? 'Usa una dirección que empiece con https://, mailto: o tel:.' : 'Selecciona un texto antes para convertirlo en enlace.'}>
          <input id="email-link-href" className={inputClass} value={href} onChange={(event) => setHref(event.target.value)}
            placeholder="https://" autoFocus inputMode="url" aria-invalid={invalid} />
        </Field>
      </form>
    </Modal>
  );
}

const ALIGN_OPTIONS = [
  { value: 'left', label: 'Izquierda' },
  { value: 'center', label: 'Centro' },
  { value: 'right', label: 'Derecha' },
];

export function ButtonDialog({ initial, onClose, onSave, onRemove }) {
  const [label, setLabel] = useState(initial.label || '');
  const [href, setHref] = useState(initial.href || '');
  const [align, setAlign] = useState(initial.align || 'center');
  const url = normalizeUrl(href);
  const invalidUrl = Boolean(href.trim()) && !safeHref(url);
  const canSave = label.trim() && href.trim() && !invalidUrl;
  return (
    <Modal isOpen onClose={onClose} title={initial.editing ? 'Editar botón' : 'Insertar botón'} maxWidth="max-w-md"
      footer={(
        <div className="flex justify-end gap-2">
          {onRemove && <Button variant="destructive" onClick={onRemove}>Quitar botón</Button>}
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="email-button-form" disabled={!canSave}>{initial.editing ? 'Guardar botón' : 'Insertar botón'}</Button>
        </div>
      )}>
      <form id="email-button-form" className="space-y-4 p-6"
        onSubmit={(event) => { event.preventDefault(); if (canSave) onSave({ label: label.trim().slice(0, 60), href: url, align }); }}>
        <Field id="email-button-label" label="Texto del botón">
          <input id="email-button-label" className={inputClass} value={label} maxLength={60} onChange={(event) => setLabel(event.target.value)} autoFocus />
        </Field>
        <Field id="email-button-href" label="Lleva a" hint={invalidUrl ? 'Usa una dirección que empiece con https://.' : 'Por defecto, tu tienda online.'}>
          <input id="email-button-href" className={inputClass} value={href} onChange={(event) => setHref(event.target.value)} placeholder="https://" inputMode="url" aria-invalid={invalidUrl} />
        </Field>
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-semibold text-gray-900">Posición</legend>
          <div className="grid grid-cols-3 gap-1 rounded-full bg-gray-100 p-1">
            {ALIGN_OPTIONS.map((option) => (
              <label key={option.value} className={`flex min-h-9 cursor-pointer items-center justify-center rounded-full text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-black ${align === option.value ? 'bg-white text-black shadow-sm' : 'text-gray-500'}`}>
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
