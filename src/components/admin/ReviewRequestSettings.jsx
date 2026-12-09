import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { SettingsOptionRow } from '@/components/ui/SettingsOptionRow';
import Skeleton from '@/components/ui/Skeleton';
import { SettingsCard, SettingsField, SettingsInput, SettingsSaveBar } from '@/components/settings/SettingsPrimitives';
import { saveInstantly } from '@/components/settings/settingsSave';
import { getReviewSettings, sendReviewTestEmail, updateReviewSettings } from '../../services/orderReviewService';

const PRESETS = [
  { minutes: 15, label: '15 min' },
  { minutes: 30, label: '30 min' },
  { minutes: 60, label: '1 h' },
  { minutes: 120, label: '2 h' },
  { minutes: 1440, label: '24 h' },
];

// El switch se guarda al instante. El tiempo de envío va al borrador y se guarda con la barra.
// `children` se renderiza después de la card y antes de la barra, para que la barra quede al final de la página.
export default function ReviewRequestSettings({ organizationId, canEdit, children }) {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [delay, setDelay] = useState('60');
  const [savedDelay, setSavedDelay] = useState(60);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!organizationId) return undefined;
    let active = true;
    getReviewSettings(organizationId)
      .then((settings) => {
        if (!active) return;
        setEnabled(settings.enabled);
        setDelay(String(settings.delayMinutes));
        setSavedDelay(settings.delayMinutes);
      })
      .catch((error) => { if (active) toast.error(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [organizationId]);

  const minutes = Number(delay);
  const validMinutes = Number.isInteger(minutes) && minutes >= 5 && minutes <= 1440;
  const dirty = !loading && minutes !== savedDelay;

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateReviewSettings(organizationId, { enabled, delayMinutes: minutes });
      setSavedDelay(minutes);
      toast.success('Cambios guardados');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = (value) => {
    setEnabled(value);
    saveInstantly(() => updateReviewSettings(organizationId, { enabled: value, delayMinutes: savedDelay }), {
      onError: () => setEnabled(!value),
    });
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
    <>
    <SettingsCard
      title="Pedir reseña"
      description="Enviamos un correo al cliente para que califique su pedido."
      actions={(
        <Button variant="outline" size="sm" onClick={handleTest} loading={testing} loadingText="Enviando…">
          Enviar correo de prueba
        </Button>
      )}
    >
      <SettingsOptionRow
        title="Enviar solicitud"
        description="Un correo por cada pedido que tenga el correo del cliente."
        control={(labelProps) => (
          <Switch {...labelProps} checked={enabled} onCheckedChange={toggleEnabled} disabled={!canEdit} />
        )}
      />

      <SettingsField
        className="border-t border-gray-100 pt-6"
        label="Enviar después de"
        htmlFor="review-delay"
        hint={validMinutes ? 'Tiempo desde que se crea el pedido.' : undefined}
      >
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
                className={`min-h-9 rounded-full border px-3.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  selected ? 'border-black bg-black text-white' : 'border-gray-300 text-gray-700 hover:border-gray-500'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex items-center gap-3">
          <SettingsInput
            id="review-delay"
            type="number"
            inputMode="numeric"
            min={5}
            max={1440}
            value={delay}
            onChange={(e) => setDelay(e.target.value)}
            disabled={controlsDisabled}
            aria-invalid={!validMinutes}
            className="max-w-[120px]"
          />
          <span className="text-sm text-gray-500">minutos</span>
        </div>
        {!validMinutes && <p className="mt-1.5 text-xs text-red-600">Ingresa entre 5 y 1440 minutos.</p>}
      </SettingsField>
    </SettingsCard>

    {children}

    <SettingsSaveBar dirty={dirty} saving={saving} onSave={handleSave}
      onDiscard={() => setDelay(String(savedDelay))} saveDisabled={!validMinutes} />
    </>
  );
}
