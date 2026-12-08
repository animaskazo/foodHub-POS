import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import Skeleton from '@/components/ui/Skeleton';
import { getReviewSettings, sendReviewTestEmail, updateReviewSettings } from '../../services/orderReviewService';

export default function ReviewRequestSettings({ organizationId, canEdit }) {
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [delay, setDelay] = useState('60');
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
      })
      .catch((error) => { if (active) toast.error(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [organizationId]);

  const handleSave = async () => {
    const minutes = Number(delay);
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 1440) {
      toast.error('El tiempo debe estar entre 5 y 1440 minutos.');
      return;
    }
    setSaving(true);
    try {
      await updateReviewSettings(organizationId, { enabled, delayMinutes: minutes });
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

  if (loading) return <Skeleton className="h-28 w-full rounded-2xl" />;

  return (
    <div className="rounded-2xl border border-gray-200 p-5 space-y-4">
      <div>
        <h4 className="font-bold text-gray-900">Pedir reseña</h4>
        <p className="text-sm text-gray-500">Después del pedido, enviamos un correo al cliente para que califique su experiencia.</p>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-sm font-semibold text-gray-700">Enviar solicitud de reseña</span>
        <Switch checked={enabled} onCheckedChange={setEnabled} disabled={!canEdit} />
      </div>
      <div>
        <label htmlFor="review-delay" className="text-sm font-semibold text-gray-700 mb-2 block">Enviar después de (minutos)</label>
        <Input id="review-delay" type="number" min={5} max={1440} value={delay} onChange={(e) => setDelay(e.target.value)} disabled={!canEdit} className="max-w-[160px]" />
      </div>
      {canEdit && (
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={handleTest} loading={testing} loadingText="Enviando...">Enviar correo de prueba</Button>
          <Button onClick={handleSave} loading={saving} loadingText="Guardando...">Guardar</Button>
        </div>
      )}
    </div>
  );
}
