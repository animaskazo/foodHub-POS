import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { AUDIENCE_SEGMENTS, filterAudience } from '@/utils/marketing';

const money = (value) => `$${Math.round(Number(value) || 0).toLocaleString('es-CL')}`;

function ModeOption({ checked, onChange, title, description }) {
  return (
    <label className={cn('flex cursor-pointer gap-3 rounded-2xl border p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-black',
      checked ? 'border-gray-900 bg-gray-50' : 'border-gray-200 hover:border-gray-300')}>
      <input type="radio" name="audience-mode" checked={checked} onChange={onChange} className="mt-1 size-4 accent-black" />
      <span>
        <span className="block font-semibold text-gray-900">{title}</span>
        <span className="block text-sm text-gray-500">{description}</span>
      </span>
    </label>
  );
}

// Elige a quién se envía: todos los clientes con correo o una selección.
export default function AudiencePicker({ audience, onChange, reachable, withoutEmail, unsubscribed, readOnly = false }) {
  const [segment, setSegment] = useState('all');
  const [search, setSearch] = useState('');
  const mode = audience?.mode === 'selected' ? 'selected' : 'all';
  const selected = useMemo(() => new Set(audience?.customer_ids || []), [audience]);
  const visible = useMemo(() => filterAudience(reachable, { segment, search }), [reachable, segment, search]);
  const allVisibleSelected = visible.length > 0 && visible.every((customer) => selected.has(customer.id));

  const setSelection = (ids) => onChange({ mode: 'selected', customer_ids: [...ids] });
  const toggle = (id) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelection(next);
  };
  const toggleVisible = () => {
    const next = new Set(selected);
    visible.forEach((customer) => (allVisibleSelected ? next.delete(customer.id) : next.add(customer.id)));
    setSelection(next);
  };

  return (
    <div className="space-y-5">
      <fieldset disabled={readOnly} className="grid gap-3 md:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
        <legend className="sr-only">Destinatarios</legend>
        <ModeOption checked={mode === 'all'} onChange={() => onChange({ mode: 'all' })}
          title={`Todos los clientes con correo (${reachable.length})`}
          description="Incluye a los clientes que se registren antes de enviar." />
        <ModeOption checked={mode === 'selected'} onChange={() => setSelection(selected)}
          title="Elegir clientes"
          description="Filtra por frecuencia o busca a clientes específicos." />
      </fieldset>

      {(withoutEmail > 0 || unsubscribed > 0) && (
        <p className="text-sm text-gray-500">
          No recibirán la campaña: {withoutEmail > 0 && `${withoutEmail} ${withoutEmail === 1 ? 'cliente sin correo válido' : 'clientes sin correo válido'}`}
          {withoutEmail > 0 && unsubscribed > 0 && ' y '}
          {unsubscribed > 0 && `${unsubscribed} ${unsubscribed === 1 ? 'que se dio de baja' : 'que se dieron de baja'}`}.
        </p>
      )}

      {mode === 'selected' && (
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
          <div className="space-y-3 border-b border-gray-200 p-4">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Segmento">
              {AUDIENCE_SEGMENTS.map((option) => (
                <button key={option.value} type="button" aria-pressed={segment === option.value} title={option.description}
                  onClick={() => setSegment(option.value)}
                  className={cn('min-h-9 rounded-full border px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-black',
                    segment === option.value ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 text-gray-700 hover:border-gray-300')}>
                  {option.label}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
                <label htmlFor="audience-search" className="sr-only">Buscar cliente</label>
                <input id="audience-search" value={search} onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar por nombre, correo o teléfono"
                  className="h-10 w-full rounded-xl border border-gray-200 pl-9 pr-3 text-sm focus-visible:outline-2 focus-visible:outline-black" />
              </div>
              <Button variant="outline" size="sm" onClick={toggleVisible} disabled={readOnly || !visible.length}>
                {allVisibleSelected ? `Quitar ${visible.length}` : `Elegir ${visible.length}`}
              </Button>
            </div>
            <p className="text-sm font-medium text-gray-900" aria-live="polite">
              {selected.size} {selected.size === 1 ? 'cliente elegido' : 'clientes elegidos'}
            </p>
          </div>

          {visible.length ? (
            <ul className="max-h-[480px] divide-y divide-gray-100 overflow-y-auto">
              {visible.map((customer) => (
                <li key={customer.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-gray-50">
                    <input type="checkbox" checked={selected.has(customer.id)} onChange={() => toggle(customer.id)} disabled={readOnly}
                      className="size-4 shrink-0 rounded border-gray-300 accent-black" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-gray-900">{customer.full_name || 'Sin nombre'}</span>
                      <span className="block truncate text-sm text-gray-500">{customer.email}</span>
                    </span>
                    <span className="hidden text-right text-sm tabular-nums text-gray-500 sm:block">
                      {customer.total_orders || 0} {Number(customer.total_orders) === 1 ? 'pedido' : 'pedidos'}
                      <span className="block text-xs">{money(customer.total_spent)}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-10 text-center text-sm text-gray-500">Ningún cliente coincide con este filtro.</p>
          )}
        </div>
      )}
    </div>
  );
}
