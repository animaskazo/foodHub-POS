import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

// Encabezado de módulo: título y descripción con la misma escala en todas las vistas.
export function SettingsSection({ title, description, actions, children, className }) {
  return (
    <section className={cn('space-y-6', className)}>
      {(title || actions) && (
        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            {title && <h3 className="text-base font-bold text-gray-900">{title}</h3>}
            {description && <p className="mt-1 text-sm text-gray-500">{description}</p>}
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

// Bloque dentro de un módulo: subtítulo y separador superior, sin card propia.
export function SettingsBlock({ title, description, children, className }) {
  return (
    <div className={cn('border-t border-gray-100 pt-6', className)}>
      {title && <h4 className="text-sm font-semibold text-gray-900">{title}</h4>}
      {description && <p className="mt-1 text-sm text-gray-500">{description}</p>}
      <div className={cn(title || description ? 'mt-4' : '')}>{children}</div>
    </div>
  );
}

// Barra de guardar: solo aparece cuando hay cambios pendientes.
export function SettingsSaveBar({ dirty, saving = false, onSave, onDiscard, saveLabel = 'Guardar cambios' }) {
  if (!dirty) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-6 py-3 md:px-8">
        <p className="text-sm text-gray-600">Tienes cambios sin guardar.</p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={onDiscard} disabled={saving}>Descartar</Button>
          <Button size="sm" onClick={onSave} loading={saving} loadingText="Guardando...">{saveLabel}</Button>
        </div>
      </div>
    </div>
  );
}
