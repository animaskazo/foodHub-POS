import React from 'react';
import { Star } from 'lucide-react';

// Ilustración del anuncio de reseñas: dos reseñas de ejemplo con estrellas.
// Decorativa (aria-hidden); el texto del modal describe la función.
const SAMPLE_REVIEWS = [
  { name: 'Camila R.', stars: 5, text: 'Llegó caliente y antes de lo esperado. ¡Volveremos a pedir!' },
  { name: 'Diego M.', stars: 4, text: 'Muy rica la pizza, el retiro fue rapidísimo.' },
];

function Stars({ value }) {
  return (
    <span className="flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`size-3.5 ${n <= value ? 'fill-amber-400 text-amber-400' : 'text-gray-300'}`} strokeWidth={2} />
      ))}
    </span>
  );
}

export function ReviewsAnnouncementArt() {
  return (
    <div aria-hidden="true" className="relative flex aspect-[3/2] w-full items-center justify-center overflow-hidden bg-gradient-to-br from-amber-50 via-white to-gray-100 px-8">
      <div className="w-full max-w-xs space-y-3">
        <div className="flex items-center justify-between rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-gray-200">
          <span className="text-3xl font-semibold tracking-tight text-gray-900">4,8</span>
          <span className="flex flex-col items-end gap-1">
            <Stars value={5} />
            <span className="text-[11px] text-gray-500">32 reseñas este mes</span>
          </span>
        </div>
        {SAMPLE_REVIEWS.map((review, index) => (
          <div key={review.name} className={`rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-gray-200 ${index === 1 ? 'ml-6' : 'mr-6'}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-gray-900">{review.name}</span>
              <Stars value={review.stars} />
            </div>
            <p className="mt-1 text-[11px] leading-4 text-gray-600">{review.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
