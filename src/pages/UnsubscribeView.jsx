import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { MailX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import SeoNoIndex from '@/components/SeoNoIndex';
import { unsubscribeFromMarketing } from '@/services/marketingService';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Página pública a la que lleva "Dejar de recibir estos correos".
// Pide confirmar con un clic para que los antivirus que abren enlaces no den de baja a nadie.
export default function UnsubscribeView() {
  const { token } = useParams();
  const [state, setState] = useState({ status: 'loading' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!UUID_RE.test(token || '')) {
      setState({ status: 'not_found' });
      return;
    }
    unsubscribeFromMarketing(token)
      .then((result) => setState(result || { status: 'not_found' }))
      .catch(() => setState({ status: 'error' }));
  }, [token]);

  const confirm = async () => {
    setSaving(true);
    try {
      setState(await unsubscribeFromMarketing(token, true));
    } catch {
      setState((current) => ({ ...current, status: 'error' }));
    } finally {
      setSaving(false);
    }
  };

  const business = state.business_name || 'este negocio';
  const content = {
    loading: { title: 'Cargando…', body: '' },
    subscribed: { title: '¿Dejar de recibir correos?', body: `No te enviaremos más promociones de ${business}. Seguirás recibiendo los correos de tus pedidos.` },
    unsubscribed: { title: 'Listo, te diste de baja', body: `No recibirás más promociones de ${business}.` },
    not_found: { title: 'Este enlace no es válido', body: 'Revisa que hayas abierto el enlace completo desde el correo.' },
    error: { title: 'No pudimos procesar tu solicitud', body: 'Intenta de nuevo en unos minutos.' },
  }[state.status] || { title: '', body: '' };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-12">
      <SeoNoIndex />
      <div className="w-full max-w-md rounded-3xl border border-gray-200 bg-white p-8 text-center">
        <MailX className="mx-auto size-8 text-gray-900" aria-hidden="true" />
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-gray-900" aria-live="polite">{content.title}</h1>
        {content.body && <p className="mt-2 text-gray-500">{content.body}</p>}
        {state.status === 'subscribed' && (
          <Button className="mt-6 w-full" size="lg" onClick={confirm} loading={saving} loadingText="Procesando…">
            Dejar de recibir correos
          </Button>
        )}
        {state.status === 'error' && (
          <Button className="mt-6 w-full" size="lg" variant="outline" onClick={() => window.location.reload()}>Intentar de nuevo</Button>
        )}
      </div>
    </main>
  );
}
