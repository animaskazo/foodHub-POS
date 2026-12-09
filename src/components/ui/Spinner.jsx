import { Loader2 } from 'lucide-react';

const sizeMap = {
  xs: 'h-3 w-3',
  sm: 'h-4 w-4',
  md: 'h-6 w-6',
  lg: 'h-8 w-8',
  xl: 'h-10 w-10',
  '2xl': 'h-12 w-12',
};

export function Spinner({
  size = 'md',
  variant = 'center',
  className = '',
}) {
  const baseClasses = 'animate-spin text-black';
  const sizeClasses = sizeMap[size] || sizeMap.md;

  const variantClasses = {
    center: 'mx-auto',
    inline: 'inline-block',
    button: 'mr-2 shrink-0',
    absolute: 'absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2',
  }[variant] || '';

  return (
    <Loader2
      className={`${baseClasses} ${sizeClasses} ${variantClasses} ${className}`}
      aria-hidden="true"
    />
  );
}

/*
 * Posición estándar de los cargadores (siempre centrados):
 * - PageLoader: la página entera está cargando. Centrado en el área de contenido
 *   (dentro del Layout) o en la ventana (vistas fuera del Layout).
 * - SectionLoader: carga una parte (card, tabla, modal, pestaña). Centrado en su contenedor.
 */
export function PageLoader({ label = 'Cargando…' }) {
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center" role="status" aria-live="polite">
      <Spinner size="lg" variant="center" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function SectionLoader({ label, size = 'md', className = '' }) {
  return (
    <div className={`flex w-full flex-col items-center justify-center gap-2 py-12 text-sm text-gray-500 ${className}`} role="status" aria-live="polite">
      <Spinner size={size} variant="center" />
      {label ? <span>{label}</span> : <span className="sr-only">Cargando…</span>}
    </div>
  );
}

// Compatibilidad: cargador centrado de sección con altura mínima.
export function FullScreenSpinner({ size = 'lg', className = '' }) {
  return <SectionLoader size={size} className={`min-h-[200px] ${className}`} />;
}

export function ButtonSpinner({ size = 'sm', className = '' }) {
  return <Spinner size={size} variant="button" className={className} />;
}

export function InlineSpinner({ size = 'sm', className = '' }) {
  return <Spinner size={size} variant="inline" className={className} />;
}