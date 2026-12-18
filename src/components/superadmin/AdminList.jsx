import React from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/*
 * Piezas de lista del detalle de un negocio en el panel de superadministrador:
 * encabezado de sección, tabla de escritorio, filas agrupadas en el celular,
 * etiquetas de estado y estados vacíos. Todas van dentro de la tarjeta blanca
 * del detalle (p-4 en móvil, p-6 en escritorio), por eso las listas sangran
 * hasta el borde con márgenes negativos.
 */


export function TabIntro({ title, description, actions, className }) {
  return (
    <div className={cn('flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0">
        <h3 className="text-[20px] font-semibold tracking-[-0.01em] text-gray-950">{title}</h3>
        {description && <p className="mt-0.5 text-[13px] text-gray-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 [&>*]:max-sm:flex-1">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon, children }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
      {Icon && <Icon className="size-6 text-gray-950" aria-hidden="true" />}
      <p className="text-[14px] text-gray-500">{children}</p>
    </div>
  );
}

const TONES = {
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-800',
  red: 'bg-red-50 text-red-600',
  blue: 'bg-blue-50 text-blue-700',
  purple: 'bg-purple-50 text-purple-700',
  gray: 'bg-gray-100 text-gray-600',
};

export function Pill({ tone = 'gray', children, className }) {
  return <span className={cn('inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[12px] font-semibold', TONES[tone], className)}>{children}</span>;
}

/* Tabla de escritorio: encabezado suave, filas con separador fino y números a la derecha. */
export function DataTable({ columns, children, className }) {
  return (
    <div className={cn('-mx-6 -mb-6 hidden overflow-x-auto md:block', className)}>
      <table className="w-full border-collapse whitespace-nowrap text-left">
        <thead>
          <tr className="text-[12px] text-gray-500">
            {columns.map((column, index) => (
              <th key={column.label || index} scope="col"
                className={cn('py-3 font-medium', index === 0 ? 'pl-6 pr-3' : index === columns.length - 1 ? 'pl-3 pr-6' : 'px-3', column.align === 'right' && 'text-right')}>
                {column.srOnly ? <span className="sr-only">{column.label}</span> : column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}


export function TableEmpty({ colSpan, children, icon }) {
  return <tr className="border-t border-black/[0.06]"><td colSpan={colSpan}><EmptyState icon={icon}>{children}</EmptyState></td></tr>;
}

/* Lista del celular: filas agrupadas con el separador desde el texto, como en iOS. */
export function MobileList({ children, className }) {
  return <ul className={cn('-mx-4 md:hidden', className)}>{children}</ul>;
}

export function MobileRow({ leading, children, trailing, onClick, first, dimmed, label }) {
  const body = (
    <>
      <div className="min-w-0 flex-1">{children}</div>
      {trailing}
      {onClick && !trailing && <ChevronRight className="size-5 shrink-0 text-gray-300" aria-hidden="true" />}
    </>
  );
  return (
    <li className={cn('flex items-center pl-4', dimmed && 'opacity-60')}>
      {leading && <div className="mr-3 shrink-0">{leading}</div>}
      {onClick ? (
        <button type="button" onClick={onClick} aria-label={label}
          className={cn('sa-row flex min-h-16 min-w-0 flex-1 items-center gap-3 !rounded-none py-3 pr-4 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black', !first && 'border-t border-black/[0.06]')}>
          {body}
        </button>
      ) : (
        <div className={cn('flex min-h-16 min-w-0 flex-1 items-center gap-3 py-3 pr-4', !first && 'border-t border-black/[0.06]')}>{body}</div>
      )}
    </li>
  );
}

/* Miniatura cuadrada redondeada (productos, categorías). */
export function Thumb({ src, alt = '', fallback, className }) {
  if (src) return <img src={src} alt={alt} className={cn('size-11 shrink-0 rounded-xl bg-gray-100 object-cover ring-1 ring-black/5', className)} />;
  return fallback || <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#f5f5f7]', className)} />;
}
