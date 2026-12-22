import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Switch } from '@/components/ui/switch';
import { SettingsOptionRow } from '@/components/ui/SettingsOptionRow';
import { Spinner } from '@/components/ui/Spinner';
import Skeleton from '@/components/ui/Skeleton';
import {
  SettingsCard, SettingsBlock, SettingsField, SettingsInput, SettingsSaveBar,
} from '@/components/settings/SettingsPrimitives';
import {
  EMAIL_CHANNELS,
  getEmailSettings,
  setEmailSettings,
} from '../../services/emailSettingsService';

const EMAIL_ROWS = [
  { key: 'sale_notification_channels', title: 'Aviso de cada venta', description: 'Te llega un resumen de cada venta.' },
  { key: 'customer_receipt_channels', title: 'Confirmación de pedido', description: 'El cliente recibe el detalle de su compra.' },
  { key: 'order_ready_channels', title: 'Pedido listo', description: 'Avisa al cliente cuando puede retirar o va en camino.' },
  // Solo delivery: sale cuando el repartidor propio toma el pedido desde la app.
  { key: 'order_on_the_way_channels', title: 'Pedido en camino', description: 'Avisa al cliente cuando el repartidor toma su pedido y sale a entregarlo.', channels: ['delivery'] },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function toastFor(error) {
  const message = String(error?.message || '');
  if (/correo/i.test(message) && /inv[aá]lid/i.test(message)) {
    toast.error('Correo inválido', { description: 'Revisa el formato del correo.' });
  } else if (/permiso/i.test(message)) {
    toast.error('Sin permiso', { description: 'Solo el dueño o un administrador puede cambiar esto.' });
  } else {
    toast.error('No se pudo guardar', { description: 'Revisa tu conexión e inténtalo de nuevo.' });
  }
}

export default function EmailSettingsSection({ organizationId, canEdit }) {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState(null);
  const [recipient, setRecipient] = useState('');
  const [recipientError, setRecipientError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const config = await getEmailSettings(organizationId);
        if (cancelled) return;
        setSettings(config);
        setRecipient(config.sale_notification_to || '');
      } catch {
        if (!cancelled) toast.error('No se pudo cargar la configuración de correos');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    if (organizationId) load();
    return () => { cancelled = true; };
  }, [organizationId]);

  // Switches de canales: guardado inmediato con aviso «Cambio guardado».
  const toggleChannel = async (rowKey, channel, checked) => {
    const current = settings?.[rowKey] || [];
    const next = checked
      ? EMAIL_CHANNELS.map((c) => c.key).filter((k) => current.includes(k) || k === channel)
      : current.filter((k) => k !== channel);
    setSavingKey(`${rowKey}:${channel}`);
    try {
      const updated = await setEmailSettings({ [rowKey]: next });
      setSettings(updated);
      toast.success('Cambio guardado', { id: 'settings-instant-save', duration: 1800 });
    } catch (error) {
      toastFor(error);
    } finally {
      setSavingKey(null);
    }
  };

  // Borrador de la página: destinatario de los avisos de venta.
  const savedRecipient = settings?.sale_notification_to || '';
  const recipientDirty = !!settings && recipient.trim() !== savedRecipient;
  const recipientValid = !recipient.trim() || EMAIL_RE.test(recipient.trim());

  const handleSave = async () => {
    if (!recipientValid) {
      setRecipientError('Revisa el formato del correo.');
      return;
    }
    setSaving(true);
    try {
      const updated = await setEmailSettings({ sale_notification_to: recipient.trim() || null });
      setSettings(updated);
      setRecipient(updated.sale_notification_to || '');
      toast.success('Cambios guardados');
    } catch (error) {
      toastFor(error);
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    setRecipient(savedRecipient);
    setRecipientError('');
  };

  const disabled = !canEdit || savingKey !== null;

  if (loading || !settings) {
    return (
      <div aria-busy="true">
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  return (
    <>
      <SettingsCard
        title="Correos de ventas"
        description="Elige qué correos llegan según cómo se entrega cada venta: app, POS web, tienda online y WhatsApp. Los cambios se guardan al instante."
      >
        {EMAIL_ROWS.map((row, index) => {
          const channels = settings[row.key] || [];
          return (
            <SettingsBlock key={row.key} first={index === 0} title={row.title} description={row.description}>
              <div className="divide-y divide-gray-100">
                {EMAIL_CHANNELS.filter((channel) => !row.channels || row.channels.includes(channel.key)).map((channel) => {
                  const key = `${row.key}:${channel.key}`;
                  return (
                    <SettingsOptionRow
                      key={channel.key}
                      className="py-3 first:pt-0 last:pb-0"
                      title={channel.label}
                      description={channel.description}
                      control={(labelProps) => (
                        <div className="flex items-center gap-2">
                          {savingKey === key && <Spinner size="xs" />}
                          <Switch
                            aria-describedby={labelProps['aria-describedby']}
                            aria-label={`${row.title}: ${channel.label}`}
                            checked={channels.includes(channel.key)}
                            disabled={disabled}
                            onCheckedChange={(checked) => toggleChannel(row.key, channel.key, checked)}
                          />
                        </div>
                      )}
                    />
                  );
                })}
              </div>

              {row.key === 'sale_notification_channels' && (
                <SettingsField
                  className="mt-4"
                  label="Enviar a"
                  htmlFor="sale-notification-to"
                  hint={recipientError ? undefined : 'Vacío = el correo del negocio.'}
                >
                  <SettingsInput
                    id="sale-notification-to"
                    type="email"
                    value={recipient}
                    disabled={!canEdit}
                    placeholder="Correo del negocio"
                    aria-invalid={!!recipientError}
                    onChange={(e) => { setRecipient(e.target.value); setRecipientError(''); }}
                    onBlur={() => setRecipientError(recipientValid ? '' : 'Revisa el formato del correo.')}
                  />
                  {recipientError && <p className="mt-1.5 text-xs text-red-600">{recipientError}</p>}
                </SettingsField>
              )}
            </SettingsBlock>
          );
        })}
      </SettingsCard>

      <SettingsSaveBar dirty={recipientDirty} saving={saving} onSave={handleSave} onDiscard={handleDiscard} saveDisabled={!recipientValid} />
    </>
  );
}
