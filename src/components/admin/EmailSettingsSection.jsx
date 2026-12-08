import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import ReviewRequestSettings from './ReviewRequestSettings';
import { Switch } from '@/components/ui/switch';
import { SettingsOptionRow } from '@/components/ui/SettingsOptionRow';
import { Spinner } from '@/components/ui/Spinner';
import Skeleton from '@/components/ui/Skeleton';
import {
  EMAIL_CHANNELS,
  getEmailSettings,
  setEmailSettings,
} from '../../services/emailSettingsService';

const EMAIL_ROWS = [
  { key: 'sale_notification_channels', title: 'Aviso de cada venta', description: 'Te llega un resumen de cada venta.' },
  { key: 'customer_receipt_channels', title: 'Confirmación de pedido', description: 'El cliente recibe el detalle de su compra.' },
  { key: 'order_ready_channels', title: 'Pedido listo', description: 'Avisa al cliente cuando puede retirar o va en camino.' },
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

  const save = async (key, prefs) => {
    setSavingKey(key);
    try {
      const updated = await setEmailSettings(prefs);
      setSettings(updated);
      return true;
    } catch (error) {
      toastFor(error);
      return false;
    } finally {
      setSavingKey(null);
    }
  };

  const toggleChannel = (rowKey, channel, checked) => {
    const current = settings?.[rowKey] || [];
    const next = checked
      ? EMAIL_CHANNELS.map((c) => c.key).filter((k) => current.includes(k) || k === channel)
      : current.filter((k) => k !== channel);
    save(`${rowKey}:${channel}`, { [rowKey]: next });
  };

  const saveRecipient = async () => {
    const value = recipient.trim();
    if (value && !EMAIL_RE.test(value)) {
      setRecipientError('Revisa el formato del correo.');
      return;
    }
    setRecipientError('');
    if (value === (settings?.sale_notification_to || '')) return;
    const ok = await save('sale_notification_to', { sale_notification_to: value || null });
    if (!ok) setRecipient(settings?.sale_notification_to || '');
  };

  const disabled = !canEdit || savingKey !== null;

  if (loading || !settings) {
    return (
      <div className="p-6 md:p-8 space-y-6" aria-busy="true">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-8 p-6 md:p-8 animate-in fade-in">
      <ReviewRequestSettings organizationId={organizationId} canEdit={canEdit} />

      <section className="space-y-6 border-t border-gray-100 pt-8">
        <div>
          <h3 className="text-base font-bold text-gray-900">Correos de ventas</h3>
          <p className="mt-1 text-sm text-gray-500">Elige qué correos llegan según cómo se entrega cada venta: app, POS web, tienda online y WhatsApp.</p>
        </div>

        {EMAIL_ROWS.map((row, index) => {
          const channels = settings[row.key] || [];
          return (
            <div key={row.key} className={index > 0 ? 'border-t border-gray-100 pt-6' : ''}>
              <h4 className="text-sm font-semibold text-gray-900">{row.title}</h4>
              <p className="mt-0.5 text-xs text-gray-500">{row.description}</p>

              <div className="mt-2">
                {EMAIL_CHANNELS.map((channel) => {
                  const key = `${row.key}:${channel.key}`;
                  return (
                    <SettingsOptionRow
                      key={channel.key}
                      className="py-3 border-b border-gray-100 last:border-b-0"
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
                <div className="mt-4 space-y-2">
                  <label htmlFor="sale-notification-to" className="block text-sm font-semibold text-gray-700">Enviar a</label>
                  <div className="flex items-center gap-2">
                    <input
                      id="sale-notification-to"
                      type="email"
                      value={recipient}
                      disabled={disabled}
                      placeholder="Correo del negocio"
                      onChange={(e) => { setRecipient(e.target.value); setRecipientError(''); }}
                      onBlur={saveRecipient}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); saveRecipient(); } }}
                      className="w-full rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-black disabled:opacity-60"
                    />
                    {savingKey === 'sale_notification_to' && <Spinner size="xs" />}
                  </div>
                  {recipientError
                    ? <p className="text-xs text-red-600">{recipientError}</p>
                    : <p className="text-xs text-gray-500">Vacío = el correo del negocio.</p>}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
