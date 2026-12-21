import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { animateSpring, projectMomentum, rubberband } from '@/utils/spring';

const matches = (query) => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches;
const isDesktop = () => matches('(min-width: 640px)');
const prefersReducedMotion = () => matches('(prefers-reduced-motion: reduce)');

/*
 * Hoja que sube desde abajo (en escritorio, tarjeta centrada).
 * - Entra y sale por el mismo camino, con un resorte sin rebote.
 * - En móvil se arrastra desde el asa: sigue al dedo 1:1, resiste hacia arriba y, al soltar,
 *   proyecta el impulso para decidir si se cierra o vuelve, heredando la velocidad del dedo.
 * - Se puede tomar a mitad de una animación: todo parte del valor actual en pantalla.
 * - Con "reducir movimiento" solo hace un fundido.
 */
// width: clase de ancho máximo en pantallas grandes (en celular ocupa todo el ancho).
export default function BottomSheet({ isOpen, onClose, labelledBy, children, width = 'sm:max-w-md' }) {
  const [mounted, setMounted] = useState(isOpen);
  if (isOpen && !mounted) setMounted(true);

  const panelRef = useRef(null);
  const scrimRef = useRef(null);
  const offset = useRef(null); // desplazamiento actual en px (null = aún no se ha mostrado)
  const stopAnimation = useRef(null);
  const releaseVelocity = useRef(0);
  const drag = useRef(null);
  const onCloseRef = useRef(onClose);
  const returnFocus = useRef(null);

  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  const hiddenOffset = useCallback(() => {
    if (isDesktop()) return 40;
    return (panelRef.current?.offsetHeight || window.innerHeight) + 24;
  }, []);

  const paint = useCallback((value) => {
    const panel = panelRef.current;
    if (!panel) return;
    const progress = Math.min(1, Math.max(0, value / hiddenOffset()));
    const reduced = prefersReducedMotion();
    panel.style.transform = reduced ? 'none' : `translate3d(0, ${value}px, 0)`;
    panel.style.opacity = reduced || isDesktop() ? String(1 - progress) : '1';
    if (scrimRef.current) scrimRef.current.style.opacity = String(1 - progress);
  }, [hiddenOffset]);

  const animateTo = useCallback((target, { velocity = 0, response = 0.36, damping = 1, onComplete } = {}) => {
    stopAnimation.current?.();
    stopAnimation.current = animateSpring({
      from: offset.current ?? target,
      to: target,
      velocity: prefersReducedMotion() ? 0 : velocity,
      response: prefersReducedMotion() ? 0.25 : response,
      damping: prefersReducedMotion() ? 1 : damping,
      onUpdate: (value) => { offset.current = value; paint(value); },
      onComplete,
    });
  }, [paint]);

  // Entrada y salida (interrumpibles: si se reabre mientras se cierra, vuelve desde donde está).
  useLayoutEffect(() => {
    if (!mounted) return undefined;
    if (isOpen) {
      if (offset.current === null) {
        offset.current = hiddenOffset();
        paint(offset.current);
      }
      animateTo(0, { response: 0.38 });
    } else {
      const velocity = releaseVelocity.current;
      releaseVelocity.current = 0;
      animateTo(hiddenOffset(), {
        velocity,
        response: 0.32,
        onComplete: () => { offset.current = null; setMounted(false); },
      });
    }
    return undefined;
  }, [isOpen, mounted, animateTo, hiddenOffset, paint]);

  useEffect(() => () => stopAnimation.current?.(), []);

  // Mientras está abierta: Escape cierra, el fondo no hace scroll y el foco vuelve al cerrar.
  useEffect(() => {
    if (!isOpen) return undefined;
    returnFocus.current = document.activeElement;
    const onKeyDown = (event) => { if (event.key === 'Escape') onCloseRef.current(); };
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    const focusTimer = setTimeout(() => {
      const panel = panelRef.current;
      const target = panel?.querySelector('[data-autofocus]') || panel;
      target?.focus({ preventScroll: true });
    }, 60);
    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = overflow;
      window.removeEventListener('keydown', onKeyDown);
      returnFocus.current?.focus?.({ preventScroll: true });
    };
  }, [isOpen]);

  const onPointerDown = (event) => {
    if (isDesktop() || event.button !== 0) return;
    if (event.target.closest('button, a, input, textarea, select, label')) return;
    stopAnimation.current?.();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      startY: event.clientY,
      startOffset: offset.current ?? 0,
      height: panelRef.current?.offsetHeight || window.innerHeight,
      samples: [{ t: event.timeStamp, y: event.clientY }],
    };
  };

  const onPointerMove = (event) => {
    const state = drag.current;
    if (!state) return;
    const raw = state.startOffset + (event.clientY - state.startY);
    const value = raw < 0 ? -rubberband(-raw, state.height) : raw;
    offset.current = value;
    paint(value);
    state.samples.push({ t: event.timeStamp, y: event.clientY });
    if (state.samples.length > 6) state.samples.shift();
  };

  const onPointerUp = (event) => {
    const state = drag.current;
    drag.current = null;
    if (!state) return;
    const recent = state.samples.filter((sample) => event.timeStamp - sample.t < 120);
    const first = recent[0] || state.samples[0];
    const last = recent[recent.length - 1] || first;
    const elapsed = Math.max(1, last.t - first.t) / 1000;
    const velocity = (last.y - first.y) / elapsed;
    const projected = (offset.current ?? 0) + projectMomentum(velocity);
    if (projected > state.height * 0.4) {
      releaseVelocity.current = velocity;
      onCloseRef.current();
    } else {
      // Vuelve a su lugar con un leve rebote: el gesto traía impulso.
      animateTo(0, { velocity, response: 0.3, damping: 0.8 });
    }
  };

  if (!mounted) return null;

  return createPortal(
    <div data-capture-ignore className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-6">
      <div
        ref={scrimRef}
        className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
        style={{ opacity: 0 }}
        onClick={() => onCloseRef.current()}
        aria-hidden="true"
      />
      <section
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={`relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-[#f2f2f7] shadow-[0_-12px_40px_rgba(0,0,0,0.18)] outline-none sm:rounded-[28px] sm:shadow-2xl ${width}`}
        style={{ transform: 'translate3d(0, 100%, 0)', willChange: 'transform' }}
      >
        <div
          className="flex shrink-0 cursor-grab touch-none justify-center pb-1 pt-2.5 active:cursor-grabbing sm:hidden"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          aria-hidden="true"
        >
          <span className="h-[5px] w-9 rounded-full bg-black/20" />
        </div>
        {typeof children === 'function'
          ? children({ dragHandlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp } })
          : children}
      </section>
    </div>,
    document.body,
  );
}
