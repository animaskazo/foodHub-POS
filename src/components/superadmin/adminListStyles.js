import { cn } from '@/lib/utils';

// Formatos y clases de las listas del detalle de un negocio (panel de superadministrador).
export const clp = (value) => `$${Math.round(Number(value) || 0).toLocaleString('es-CL')}`;
export const shortDate = (iso) => (iso ? new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export const rowClass = 'sa-row group border-t border-black/[0.06] hover:bg-gray-50/80';
export const cell = (position, align) => cn('py-3 text-[14px]', position === 'first' ? 'pl-6 pr-3' : position === 'last' ? 'pl-3 pr-6' : 'px-3', align === 'right' && 'text-right');
