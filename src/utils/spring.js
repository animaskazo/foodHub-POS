// Resorte físico para animaciones interrumpibles (estilo Apple: damping ratio + response).
// - damping 1 = sin rebote (por defecto); < 1 = rebota (solo tras un gesto con impulso).
// - response = rapidez en segundos (no es una duración fija).
// Siempre parte del valor actual y conserva la velocidad, así se puede redirigir a mitad de camino.
export function animateSpring({ from, to, velocity = 0, response = 0.35, damping = 1, onUpdate, onComplete }) {
  const stiffness = (2 * Math.PI / response) ** 2;
  const friction = (4 * Math.PI * damping) / response;
  let position = from;
  let speed = velocity;
  let last = performance.now();
  let frame = 0;

  const tick = (now) => {
    const elapsed = Math.min(0.064, (now - last) / 1000);
    last = now;
    // Subpasos fijos para que el resorte sea estable aunque baje la tasa de cuadros.
    const steps = Math.max(1, Math.ceil(elapsed * 240));
    const step = elapsed / steps;
    for (let i = 0; i < steps; i += 1) {
      const acceleration = -stiffness * (position - to) - friction * speed;
      speed += acceleration * step;
      position += speed * step;
    }
    if (Math.abs(speed) < 2 && Math.abs(position - to) < 0.5) {
      onUpdate(to);
      onComplete?.();
      return;
    }
    onUpdate(position);
    frame = requestAnimationFrame(tick);
  };

  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}

// Distancia que recorrería un gesto con esta velocidad (px/s) al desacelerar, como el scroll.
export const projectMomentum = (velocity, decelerationRate = 0.99) =>
  ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);

// Resistencia progresiva al pasar un borde: cuanto más se arrastra, menos sigue al dedo.
export const rubberband = (overshoot, dimension, constant = 0.55) =>
  (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
