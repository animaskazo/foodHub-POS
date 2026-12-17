import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AUDIENCE_SEGMENTS, filterAudience } from '@/utils/marketing';

const money = (value) => `$${Math.round(Number(value) || 0).toLocaleString('es-CL')}`;
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

function ModeSwitch({ mode, onChange, total, disabled }) {
  const options = [
    { value: 'all', label: `Todos (${total})` },
    { value: 'selected', label: 'Elegir clientes' },
  ];
  return (
    <div role="radiogroup" aria-label="A quiénes enviar" className="grid grid-cols-2 gap-1 rounded-full bg-gray-100 p-1">
      {options.map((option) => (
        <button key={option.value} type="button" role="radio" aria-checked={mode === option.value} disabled={disabled}
          onClick={() => onChange(option.value)}
          className={cn('min-h-9 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-black',
            mode === option.value ? 'bg-white text-black shadow-sm' : 'text-gray-500 hover:text-black')}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

// Casilla de "todos los visibles", con estado intermedio cuando solo algunos están marcados.
function SelectAllCheckbox({ checked, indeterminate, onChange, label, disabled }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = indeterminate; }, [indeterminate]);
  return (
    <input ref={ref} type="checkbox" checked={checked} onChange={onChange} disabled={disabled} aria-label={label}
      className="size-4 shrink-0 rounded border-gray-300 accent-black" />
  );
}

// A quiénes se envía: todos los clientes con correo o una selección.
export default function AudiencePicker({ audience, onChange, reachable, withoutEmail, unsubscribed, readOnly = false }) {
  const [segment, setSegment] = useState('all');
  const [search, setSearch] = useState('');
  const mode = audience?.mode === 'selected' ? 'selected' : 'all';
  const selected = useMemo(() => new Set(audience?.customer_ids || []), [audience]);
  const visible = useMemo(() => filterAudience(reachable, { segment, search }), [reachable, segment, search]);
  const visibleSelected = visible.filter((customer) => selected.has(customer.id)).length;
  const allVisibleSelected = visible.length > 0 && visibleSelected === visible.length;

  const setSelection = (ids) => onChange({ mode: 'selected', customer_ids: [...ids] });
  const setMode = (value) => (value === 'all' ? onChange({ mode: 'all' }) : setSelection(selected));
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

  const excluded = [
    withoutEmail > 0 && plural(withoutEmail, 'cliente sin correo válido', 'clientes sin correo válido'),
    unsubscribed > 0 && plural(unsubscribed, 'dado de baja', 'dados de baja'),
  ].filter(Boolean);

  return (
    <section aria-labelledby="audience-heading" className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
      <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 id="audience-heading" className="font-semibold text-gray-900">Destinatarios</h3>
          <p className="text-sm text-gray-500">
            {mode === 'all'
              ? 'Todos los clientes con correo, incluidos los que se registren antes de enviar.'
              : `${plural(selected.size, 'cliente elegido', 'clientes elegidos')} de ${reachable.length}.`}
          </p>
        </div>
        <ModeSwitch mode={mode} onChange={setMode} total={reachable.length} disabled={readOnly} />
      </div>

      {mode === 'selected' && (
        <div className="border-t border-gray-200">
          <div className="flex flex-col gap-3 px-5 py-3 lg:flex-row lg:items-center">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar clientes">
              {AUDIENCE_SEGMENTS.map((option) => (
                <button key={option.value} type="button" aria-pressed={segment === option.value} title={option.description}
                  onClick={() => setSegment(option.value)}
                  className={cn('min-h-8 rounded-full border px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-black',
                    segment === option.value ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 text-gray-700 hover:border-gray-400')}>
                  {option.label}
                </button>
              ))}
            </div>
            <div className="relative lg:ml-auto lg:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
              <label htmlFor="audience-search" className="sr-only">Buscar cliente</label>
              <input id="audience-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar nombre, correo o teléfono"
                className="h-9 w-full rounded-full border border-gray-200 pl-9 pr-3 text-sm focus-visible:outline-2 focus-visible:outline-black" />
            </div>
          </div>

          <div className="flex items-center gap-3 border-y border-gray-100 bg-gray-50 px-5 py-2 text-xs font-semibold text-gray-500">
            <SelectAllCheckbox checked={allVisibleSelected} indeterminate={visibleSelected > 0 && !allVisibleSelected}
              onChange={toggleVisible} disabled={readOnly || !visible.length}
              label={allVisibleSelected ? `Quitar los ${visible.length} clientes de la lista` : `Elegir los ${visible.length} clientes de la lista`} />
            <span className="flex-1">{plural(visible.length, 'cliente', 'clientes')}{visibleSelected > 0 && `, ${visibleSelected} ${visibleSelected === 1 ? 'elegido' : 'elegidos'}`}</span>
            <span className="hidden w-20 text-right sm:block">Pedidos</span>
            <span className="hidden w-24 text-right sm:block">Consumo</span>
          </div>

          {visible.length ? (
            <ul className="max-h-[420px] divide-y divide-gray-100 overflow-y-auto">
              {visible.map((customer) => (
                <li key={customer.id}>
                  <label className={cn('flex cursor-pointer items-center gap-3 px-5 py-2.5 hover:bg-gray-50', selected.has(customer.id) && 'bg-gray-50')}>
                    <input type="checkbox" checked={selected.has(customer.id)} onChange={() => toggle(customer.id)} disabled={readOnly}
                      className="size-4 shrink-0 rounded border-gray-300 accent-black" />
                    <span className="grid min-w-0 flex-1 sm:grid-cols-2 sm:gap-4">
                      <span className="truncate text-sm font-semibold text-gray-900">{customer.full_name || 'Sin nombre'}</span>
                      <span className="truncate text-sm text-gray-500">{customer.email}</span>
                    </span>
                    <span className="hidden w-20 text-right text-sm tabular-nums text-gray-700 sm:block">{customer.total_orders || 0}</span>
                    <span className="hidden w-24 text-right text-sm tabular-nums text-gray-700 sm:block">{money(customer.total_spent)}</span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-10 text-center text-sm text-gray-500">
              {reachable.length ? 'Ningún cliente coincide con este filtro.' : 'Aún no tienes clientes con correo.'}
            </p>
          )}
        </div>
      )}

      {excluded.length > 0 && (
        <p className="border-t border-gray-100 px-5 py-3 text-xs text-gray-500">
          No recibirán la campaña: {excluded.join(' y ')}.
        </p>
      )}
    </section>
  );
}
