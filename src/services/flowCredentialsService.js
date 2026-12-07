import { supabase } from '../lib/supabase';

async function callFlowCredentials(body) {
  const { data, error } = await supabase.functions.invoke('flow-credentials', { body });
  if (error) {
    let message = 'No se pudo completar la acción con Flow.';
    try {
      const payload = await error.context?.json?.();
      if (payload?.error) message = payload.error;
    } catch {
      // Sin cuerpo JSON: mantenemos el mensaje genérico.
    }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export function getFlowCredentials() {
  return callFlowCredentials({ action: 'status' });
}

export function saveFlowCredentials({ apiKey, secretKey, environment }) {
  return callFlowCredentials({ action: 'save', apiKey, secretKey, environment });
}

export function removeFlowCredentials() {
  return callFlowCredentials({ action: 'remove' });
}
