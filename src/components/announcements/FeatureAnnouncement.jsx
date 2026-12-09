import React, { useEffect, useId, useRef } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

/*
 * Modal de anuncio de una función nueva. Mismo diseño para todos los anuncios:
 * imagen (o ilustración), etiqueta, título, descripción, acción principal y «Más tarde».
 * Se cierra con Escape, con la X o haciendo clic fuera.
 */
export function FeatureAnnouncement({
  eyebrow = 'Nuevo',
  title,
  description,
  image,
  imageAlt = '',
  media,
  primaryLabel,
  onPrimary,
  onClose,
  closeLabel = 'Cerrar anuncio',
  laterLabel = 'Más tarde',
}) {
  const id = useId();
  const primaryRef = useRef(null);

  useEffect(() => {
    primaryRef.current?.focus();
    const onKeyDown = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-gray-950/35 p-4 backdrop-blur-md"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/70 bg-white shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="absolute right-4 top-4 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-gray-600 shadow-sm transition hover:bg-white hover:text-gray-900"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        {media ?? <img src={image} alt={imageAlt} className="aspect-[3/2] w-full object-cover" />}

        <div className="px-6 pb-6 pt-5 sm:px-8 sm:pb-8">
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gray-500">{eyebrow}</span>
          <h2 id={`${id}-title`} className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">{title}</h2>
          <div id={`${id}-description`} className="mt-2 text-sm leading-6 text-gray-600">{description}</div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button ref={primaryRef} type="button" onClick={onPrimary} className="gap-2">
              {primaryLabel}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button type="button" variant="ghost" onClick={onClose}>{laterLabel}</Button>
          </div>
        </div>
      </section>
    </div>
  );
}
