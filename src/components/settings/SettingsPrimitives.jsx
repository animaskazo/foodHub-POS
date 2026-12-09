import { useEffect } from 'react';
import { useBlocker, useLocation } from 'react-router-dom';
import { CheckCircle2, CircleAlert, TriangleAlert, Info } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import ConfirmModal from '@/components/ui/ConfirmModal';
import { Breadcrumbs, getBreadcrumbs } from '@/components/ui/Breadcrumbs';
import { PageLoader } from '@/components/ui/Spinner';

/*
 * Sistema de Configuración
 * - SettingsPage   → breadcrumb + h1 + descripción, mismo ancho y padding en todas las vistas.
 * - SettingsCard   → h2: una sección = una card. Sin cards anidadas.
 * - SettingsBlock  → h3: bloque dentro de una card, separado por una línea.
 * - Guardado: los switches se guardan al instante (saveInstantly → aviso «Cambio guardado»);
 *   el resto va a un borrador (useSettingsDraft) y se guarda con SettingsSaveBar.
 */

// Todas las vistas de Configuración comparten el mismo ancho (max-w-4xl).
export function SettingsPage({ title, description, actions, children, className }) {
  const location = useLocation();
  const crumbs = getBreadcrumbs(location.pathname, location.search);
  return (
    <div className="min-h-full bg-gray-50 px-4 pb-8 pt-4 sm:px-6 md:px-8">
      <div className={cn('mx-auto w-full max-w-4xl', className)}>
        <Breadcrumbs items={crumbs} />
        <header className="mb-6 mt-2 flex flex-col gap-3 md:mb-8 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-gray-900 md:text-3xl">{title}</h1>
            {description && <p className="mt-2 text-sm leading-relaxed text-gray-500 md:text-[15px]">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div>}
        </header>
        <div className="space-y-6">{children}</div>
      </div>
    </div>
  );
}

export function SettingsLoading() {
  return <PageLoader />;
}

export function SettingsCard({ title, description, actions, children, className, bodyClassName }) {
  return (
    <section className={cn('rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6 md:p-8', className)}>
      {(title || actions) && (
        <header className={cn('flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between', children && 'mb-6')}>
          <div className="min-w-0">
            {title && <h2 className="text-lg font-semibold text-gray-900">{title}</h2>}
            {description && <p className="mt-1 text-sm text-gray-500">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      {children && <div className={cn('space-y-6', bodyClassName)}>{children}</div>}
    </section>
  );
}

export function SettingsBlock({ title, description, actions, children, className, first = false }) {
  return (
    <div className={cn(!first && 'border-t border-gray-100 pt-6', className)}>
      {(title || actions) && (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h3 className="text-sm font-semibold text-gray-900">{title}</h3>}
            {description && <p className="mt-1 text-xs leading-relaxed text-gray-500">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn(title || description ? 'mt-4' : '')}>{children}</div>
    </div>
  );
}

// Campo de formulario: etiqueta, control y ayuda con la misma escala en todas las vistas.
export function SettingsField({ label, hint, htmlFor, children, className, action }) {
  return (
    <div className={className}>
      {(label || action) && (
        <div className="mb-2 flex items-center justify-between gap-3">
          {label && <label htmlFor={htmlFor} className="text-sm font-medium text-gray-900">{label}</label>}
          {action}
        </div>
      )}
      {children}
      {hint && <p className="mt-1.5 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

const fieldClass = 'w-full rounded-xl border border-gray-300 bg-white px-4 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-black disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500';

export function SettingsInput({ className, ...props }) {
  return <input {...props} className={cn(fieldClass, 'h-11', className)} />;
}

export function SettingsTextarea({ className, ...props }) {
  return <textarea {...props} className={cn(fieldClass, 'resize-y py-3', className)} />;
}

export function SettingsSelect({ className, children, ...props }) {
  return <select {...props} className={cn(fieldClass, 'h-11 pr-8', className)}>{children}</select>;
}

// Selector segmentado accesible (sub-vistas dentro de una card).
export function SettingsSegmented({ label, options, value, onChange, className }) {
  return (
    <div role="tablist" aria-label={label} className={cn('grid gap-1 rounded-full bg-gray-100 p-1', className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((option) => {
        const selected = option.value === value;
        const Icon = option.icon;
        return (
          <button key={option.value} type="button" role="tab" aria-selected={selected}
            onClick={() => onChange(option.value)}
            className={cn('flex min-h-10 items-center justify-center gap-2 rounded-full px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-black',
              selected ? 'bg-white text-black shadow-sm' : 'text-gray-500 hover:text-black')}>
            {Icon && <Icon className="size-4" aria-hidden="true" />}
            {option.label}
            {option.badge}
          </button>
        );
      })}
    </div>
  );
}

// Mensaje de estado con color semántico, icono y texto. Sin parpadeo.
const statusTones = {
  success: { icon: CheckCircle2, className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  error: { icon: CircleAlert, className: 'border-red-200 bg-red-50 text-red-800' },
  warning: { icon: TriangleAlert, className: 'border-amber-200 bg-amber-50 text-amber-800' },
  info: { icon: Info, className: 'border-gray-200 bg-gray-50 text-gray-700' },
};

export function SettingsStatus({ tone = 'info', title, children, action, className }) {
  const { icon: Icon, className: toneClass } = statusTones[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('flex items-start gap-3 rounded-xl border p-4 text-sm', toneClass, className)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={cn(title && 'mt-0.5', 'text-xs opacity-90')}>{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

// Avisa antes de salir con cambios sin guardar: navegación interna (incluido Atrás) y cierre de pestaña.
function useLeaveGuard(dirty) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    dirty && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search));

  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (event) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  return {
    pending: blocker.state === 'blocked',
    cancel: () => blocker.reset?.(),
    leave: () => blocker.proceed?.(),
  };
}

// Barra de guardar sticky: aparece con cambios pendientes y se queda visible hasta guardar o descartar.
export function SettingsSaveBar({ dirty, saving = false, onSave, onDiscard, saveDisabled = false,
  saveLabel = 'Guardar cambios', message = 'Tienes cambios sin guardar' }) {
  const guard = useLeaveGuard(dirty);

  // Oculta la burbuja de feedback mientras la barra está visible.
  useEffect(() => {
    if (!dirty) return undefined;
    window.dispatchEvent(new CustomEvent('editor-footer', { detail: { open: true } }));
    return () => window.dispatchEvent(new CustomEvent('editor-footer', { detail: { open: false } }));
  }, [dirty]);

  return (
    <>
      {dirty && (
        // z-[45]: por encima de todo el contenido (cards, mapas, header z-40); por debajo de modales y menú móvil (z-50).
        <div className="sticky bottom-4 z-[45] mt-6 pb-[env(safe-area-inset-bottom)]">
          <div role="status" className="flex flex-col gap-3 rounded-2xl border border-gray-900 bg-white px-4 py-3 shadow-[0_8px_24px_-6px_rgba(0,0,0,0.25)] sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="flex items-center gap-2 text-sm font-medium text-gray-900">
              <span className="size-2 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
              {message}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="flex-1 sm:flex-none" onClick={onDiscard} disabled={saving}>
                Descartar
              </Button>
              <Button size="sm" className="flex-1 sm:flex-none" onClick={onSave} disabled={saveDisabled}
                loading={saving} loadingText="Guardando…">
                {saveLabel}
              </Button>
            </div>
          </div>
        </div>
      )}
      <ConfirmModal
        isOpen={guard.pending}
        onClose={guard.cancel}
        onConfirm={guard.leave}
        icon={TriangleAlert}
        title="¿Salir sin guardar?"
        description="Tienes cambios sin guardar en esta pantalla. Si sales ahora, se perderán."
        confirmLabel="Salir sin guardar"
        cancelLabel="Seguir editando"
        confirmVariant="destructive-solid"
      />
    </>
  );
}
