import React, { useEffect, useRef } from 'react';
import { ArrowLeft, Clock, DollarSign, ExternalLink, Mail, Store, Tags } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button, buttonVariants } from '@/components/ui/button';

const registeredOn = (iso) => (iso ? new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');

/* Encabezado del detalle de un negocio: volver, identidad y acciones. */
export function OrgDetailHeader({ org, storeUrl, onBack, sendingWelcome, onWelcome }) {
  return (
    <div>
      <Button variant="ghost" size="sm" onClick={onBack} className="-ml-3 mb-3 text-[14px] text-gray-600 hover:text-gray-950">
        <ArrowLeft className="size-4" aria-hidden="true" /> Negocios
      </Button>

      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          {org.logoUrl ? (
            <img src={org.logoUrl} alt="" className="size-14 shrink-0 rounded-[18px] bg-gray-100 object-cover ring-1 ring-black/5 md:size-16" />
          ) : (
            <span className="flex size-14 shrink-0 items-center justify-center rounded-[18px] bg-white text-[22px] font-semibold text-gray-500 ring-1 ring-black/[0.06] md:size-16" aria-hidden="true">
              {org.name.charAt(0).toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <h2 className="flex min-w-0 items-center gap-2 text-[24px] font-bold leading-tight tracking-[-0.02em] text-gray-950 md:text-[30px]">
              <span className="truncate">{org.name}</span>
              {org.forceClosed && <span className="shrink-0 rounded-full bg-red-50 px-2 py-0.5 text-[12px] font-semibold tracking-normal text-red-600">Cerrada</span>}
            </h2>
            <p className="mt-0.5 text-[13px] text-gray-500">Cliente desde {registeredOn(org.createdAt)}</p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <a href={storeUrl} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'default' })}>
            <ExternalLink className="size-4" aria-hidden="true" /> Ver tienda
          </a>
          <Button variant="outline" loading={sendingWelcome} loadingText="Enviando…" onClick={onWelcome}>
            <Mail className="size-4" aria-hidden="true" /> Enviar bienvenida
          </Button>
        </div>
      </div>
    </div>
  );
}

/*
 * Pestañas del detalle, en el mismo orden de siempre. Una sola fila desplazable (también en
 * el celular); la pestaña activa se lleva a la vista al cambiar.
 */
export function OrgDetailTabs({ value, onChange, counts }) {
  const tabs = [
    { id: 'overview', label: 'Resumen' },
    { id: 'branding', label: 'Perfil', icon: Store },
    { id: 'hours', label: 'Horarios', icon: Clock },
    { id: 'orders', label: 'Pedidos', count: counts.orders },
    { id: 'users', label: 'Usuarios', count: counts.users },
    { id: 'products', label: 'Catálogo', count: counts.products },
    { id: 'categories', label: 'Categorías', icon: Tags, count: counts.categories },
    { id: 'klap', label: 'Conciliación Klap', icon: DollarSign },
    { id: 'reports', label: 'Reportes', count: counts.reports || null, alert: true },
    { id: 'marketing', label: 'Email marketing' },
    { id: 'reviews', label: 'Reseñas' },
    { id: 'integrations', label: 'Integraciones' },
  ];
  const listRef = useRef(null);

  const mounted = useRef(false);
  useEffect(() => {
    // Centra la pestaña activa solo dentro de la fila (sin mover la página).
    const list = listRef.current;
    const active = list?.querySelector('[aria-selected="true"]');
    if (!list || !active) return;
    const left = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    list.scrollTo({ left: Math.max(0, left), behavior: mounted.current && !reduce ? 'smooth' : 'auto' });
    mounted.current = true;
  }, [value]);

  const move = (event) => {
    const index = tabs.findIndex((tab) => tab.id === value);
    const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const tab = tabs[(next + tabs.length) % tabs.length];
    onChange(tab.id);
    listRef.current?.querySelector(`[data-tab="${tab.id}"]`)?.focus();
  };

  return (
    <div className="sa-tabs-fade -mx-4 md:-mx-8">
      <div ref={listRef} role="tablist" aria-label="Secciones del negocio" onKeyDown={move}
        className="hide-scrollbar relative flex gap-1 overflow-x-auto px-4 py-1 md:px-8">
        {tabs.map((tab) => {
          const selected = tab.id === value;
          return (
            <button key={tab.id} type="button" role="tab" data-tab={tab.id} aria-selected={selected} tabIndex={selected ? 0 : -1}
              onClick={() => onChange(tab.id)}
              className={cn('sa-pressable inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-medium focus-visible:outline-2 focus-visible:outline-black',
                selected ? 'bg-gray-950 text-white' : 'text-gray-600 hover:bg-black/[0.05] hover:text-gray-950')}>
              {tab.icon && <tab.icon className="size-4" aria-hidden="true" />}
              {tab.label}
              {tab.count != null && (
                <span className={cn('text-[12px] tabular-nums',
                  tab.alert ? (selected ? 'text-red-300' : 'text-red-600') : selected ? 'text-white/60' : 'text-gray-400')}>
                  {Number(tab.count).toLocaleString('es-CL')}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
