import { cn } from '@/lib/utils';

// Acciones del bloque seleccionado en el editor (imagen, botón, producto).
// Siempre con ícono y texto, para que quede claro qué hace cada una.
// actions: [{ label, icon, onClick, destructive }]
export default function BlockActions({ actions, className }) {
  return (
    <span contentEditable={false} role="toolbar" aria-label="Acciones del bloque"
      className={cn('fh-block-actions', className)}
      onMouseDown={(event) => event.preventDefault()}>
      {actions.map(({ label, icon: Icon, onClick, destructive }) => (
        <button key={label} type="button" onClick={onClick}
          className={cn('fh-block-action', destructive && 'fh-block-action-destructive')}>
          <Icon className="size-4" aria-hidden="true" />
          {label}
        </button>
      ))}
    </span>
  );
}
