import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import Skeleton from '@/components/ui/Skeleton';
import { getReviewSettings, sendReviewTestEmail, updateReviewSettings } from '../../services/orderReviewService';

const PRESETS = [
  { minutes: 15, label: '15 min' },
  { minutes: 30, label: '30 min' },
  { minutes: 60, label: '1 h' },
  { minutes: 120, label: '2 h' },
  { minutes: 1440, label: '24 h' },
];

export default function ReviewRequestSettings({ organizationId, canEdit }) {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [delay, setDelay] = useState('60');
  const [saved, setSaved] = useState({ enabled: true, delay: 60 });
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (!organizationId) return undefined;
    let active = true;
    getReviewSettings(organizationId)
      .then((settings) => {
        if (!active) return;
        setEnabled(settings.enabled);
        setDelay(String(settings.delayMinutes));
        setSaved({ enabled: settings.enabled, delay: settings.delayMinutes });
      })
      .catch((error) => { if (active) toast.error(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [organizationId]);

  const minutes = Number(delay);
  const validMinutes = Number.isInteger(minutes) && minutes >= 5 && minutes <= 1440;
  const dirty = enabled !== saved.enabled || minutes !== saved.delay;

  const handleSave = async () => {
    if (!validMinutes) {
      toast.error('El tiempo debe estar entre 5 y 1440 minutos.');
      return;
    }
    setSaving(true);
    try {
      await updateReviewSettings(organizationId, { enabled, delayMinutes: minutes });
      setSaved({ enabled, delay: minutes });
      toast.success('Configuración de reseñas guardada.');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const data = await sendReviewTestEmail();
      toast.success(`Correo de prueba enviado a ${data.email}.`);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setTesting(false);
    }
  };

  if (loading) return <Skeleton className="h-64 w-full rounded-2xl" />;

  const controlsDisabled = !canEdit || !enabled;

  return (
    <section className="rounded-2xl border border-gray-200 bg-white">
      <header className="flex items-start justify-between gap-4 border-b border-gray-100 px-5 py-4">
        <div>
          <h4 className="text-sm font-semibold text-gray-900">Pedir reseña</h4>
          <p className="mt-0.5 text-xs text-gray-500">Enviamos un correo al cliente para que califique su pedido.</p>
        </div>
        <span className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600'}`}>
          {enabled ? 'Activo' : 'Apagado'}
        </span>
      </header>

      <div className="space-y-6 px-5 py-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-gray-900">Enviar solicitud</p>
            <p className="text-xs text-gray-500">Un correo por cada pedido con correo del cliente.</p>
          </div>
          <Switch
            checked={enabled}
            onCheckedChange={setEnabled}
            disabled={!canEdit}
            aria-label="Enviar solicitud de reseña"
          />
        </div>

        <div className="space-y-3">
          <div>
            <p className="text-sm font-medium text-gray-900">Enviar después de</p>
            <p className="text-xs text-gray-500">Tiempo desde que se crea el pedido.</p>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Tiempos rápidos">
            {PRESETS.map((preset) => {
              const selected = minutes === preset.minutes;
              return (
                <button
                  key={preset.minutes}
                  type="button"
                  disabled={controlsDisabled}
                  aria-pressed={selected}
                  onClick={() => setDelay(String(preset.minutes))}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    selected ? 'border-black bg-black text-white' : 'border-gray-200 text-gray-700 hover:border-gray-400'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            <Input
              id="review-delay"
              type="number"
              inputMode="numeric"
              min={5}
              max={1440}
              value={delay}
              onChange={(e) => setDelay(e.target.value)}
              disabled={controlsDisabled}
              aria-label="Minutos"
              aria-invalid={!validMinutes}
              className="max-w-[120px]"
            />
            <span className="text-sm text-gray-500">minutos</span>
          </div>
          {!validMinutes && <p className="text-xs text-red-600">Entre 5 y 1440 minutos.</p>}
        </div>
      </div>

      <footer className="flex flex-col-reverse gap-2 border-t border-gray-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="outline" onClick={handleTest} loading={testing} loadingText="Enviando...">
          Enviar correo de prueba
        </Button>
        {canEdit && (
          <Button
            onClick={handleSave}
            disabled={!dirty || !validMinutes}
            loading={saving}
            loadingText="Guardando..."
          >
            {dirty ? 'Guardar cambios' : 'Cambios guardados'}
          </Button>
        )}
      </footer>
    </section>
  );
}
