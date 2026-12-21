import { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';

// Guarda un switch al instante y confirma con un aviso mini. Si falla, ejecuta onError (revertir).
export async function saveInstantly(save, { onError, successMessage = 'Cambio guardado' } = {}) {
  try {
    await save();
    toast.success(successMessage, { id: 'settings-instant-save', duration: 1800 });
    return true;
  } catch (error) {
    onError?.(error);
    toast.error(error?.message || 'No se pudo guardar el cambio', { id: 'settings-instant-save' });
    return false;
  }
}

const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Borrador de un formulario: compara contra lo guardado para saber si hay cambios.
export function useSettingsDraft(initial) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const dirty = useMemo(() => !sameValue(saved, draft), [saved, draft]);
  const setField = useCallback((key, value) => setDraft((prev) => ({ ...prev, [key]: value })), []);
  // load(): datos recién leídos del servidor. commit(): marca el borrador actual como guardado.
  const load = useCallback((data) => { setSaved(data); setDraft(data); }, []);
  const commit = useCallback((data) => { setSaved(data ?? draft); if (data) setDraft(data); }, [draft]);
  const discard = useCallback(() => setDraft(saved), [saved]);
  // Para campos que se guardan solos (switches): actualiza ambos para que no cuenten como cambio pendiente.
  const setSavedField = useCallback((key, value) => {
    setSaved((prev) => ({ ...prev, [key]: value }));
    setDraft((prev) => ({ ...prev, [key]: value }));
  }, []);
  return { draft, setDraft, setField, saved, dirty, load, commit, discard, setSavedField };
}

// Switches que se guardan al instante. persist(patch) escribe en el servidor;
// si falla, el switch vuelve a su valor anterior.
export function useInstantFields(initial, persist) {
  const [values, setValues] = useState(initial);
  const toggle = (key, value, successMessage) => {
    const previous = values[key];
    setValues((prev) => ({ ...prev, [key]: value }));
    return saveInstantly(() => persist({ [key]: value }), {
      successMessage,
      onError: () => setValues((prev) => ({ ...prev, [key]: previous })),
    });
  };
  // Varios switches que dependen entre sí, en un solo guardado: si falla, vuelven todos.
  const toggleMany = (patch, successMessage) => {
    const previous = Object.fromEntries(Object.keys(patch).map((key) => [key, values[key]]));
    setValues((prev) => ({ ...prev, ...patch }));
    return saveInstantly(() => persist(patch), {
      successMessage,
      onError: () => setValues((prev) => ({ ...prev, ...previous })),
    });
  };
  return { values, toggle, toggleMany, reset: setValues };
}
