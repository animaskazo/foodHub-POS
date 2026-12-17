import React from 'react';

// Ilustración del anuncio de email marketing: una fila de bandeja de entrada y el correo abierto.
// Decorativa (aria-hidden); el texto del modal describe la función.
// Las tarjetas van escalonadas para que la X del modal no tape la fila de bandeja en móvil.
export function MarketingAnnouncementArt() {
  return (
    <div aria-hidden="true" className="relative flex aspect-[3/2] w-full items-center justify-center overflow-hidden bg-gradient-to-br from-rose-50 via-white to-gray-100 px-8">
      <div className="w-full max-w-xs space-y-3">
        <div className="mr-8 flex items-center gap-3 rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-gray-200">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-rose-600 text-xs font-bold text-white">T</span>
          <span className="min-w-0">
            <span className="block truncate text-xs font-semibold text-gray-900">Tu restaurante</span>
            <span className="block truncate text-[11px] text-gray-600">Camila, esta semana tienes 20% de descuento</span>
          </span>
        </div>
        <div className="ml-8 rounded-2xl bg-white px-5 py-4 text-center shadow-sm ring-1 ring-gray-200">
          <p className="text-base font-extrabold leading-tight text-gray-900">20% de descuento</p>
          <p className="mt-1 hidden text-[11px] leading-4 text-gray-600 sm:block">en tu próximo pedido online, hasta el domingo.</p>
          <span className="mt-3 inline-block rounded-full bg-rose-600 px-4 py-1.5 text-[11px] font-bold text-white">Pedir ahora</span>
        </div>
      </div>
    </div>
  );
}
