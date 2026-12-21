// Últimos errores técnicos de la sesión, para adjuntarlos a un ticket de soporte.
// Solo se guarda en memoria (nunca se envía solo) y se recorta para no incluir datos de más.

const MAX_ERRORS = 10;
const recent = [];
let installed = false;

const clip = (value, max) => (value.length > max ? `${value.slice(0, max)}…` : value);

export function recordClientError(error, source = 'error') {
  try {
    const message = clip(String(error?.message || error || 'Error desconocido'), 500);
    const stack = error?.stack ? clip(String(error.stack).split('\n').slice(0, 4).join('\n'), 800) : null;
    recent.push({ at: new Date().toISOString(), source, path: window.location.pathname, message, stack });
    if (recent.length > MAX_ERRORS) recent.shift();
  } catch {
    // Registrar un error nunca debe romper la app.
  }
}

export function getRecentClientErrors() {
  return recent.slice();
}

export function installClientErrorCapture() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (event) => recordClientError(event.error || event.message, 'error'));
  window.addEventListener('unhandledrejection', (event) => recordClientError(event.reason, 'promise'));
  const originalConsoleError = console.error;
  console.error = (...args) => {
    const error = args.find((arg) => arg instanceof Error);
    recordClientError(error || args.map((arg) => (typeof arg === 'string' ? arg : '')).join(' ').trim() || 'console.error', 'console');
    originalConsoleError(...args);
  };
}
