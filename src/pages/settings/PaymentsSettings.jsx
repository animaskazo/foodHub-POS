import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Eye, EyeOff } from 'lucide-react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useAuth } from '@/components/AuthContext';
import { updateOrganizationDetails } from '@/services/organizationService';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/IconButton';
import { Switch } from '@/components/ui/switch';
import { SettingsOptionRow } from '@/components/ui/SettingsOptionRow';
import FlowCredentialsSection from '@/components/admin/FlowCredentialsSection';
import {
  SettingsPage, SettingsCard, SettingsBlock, SettingsField, SettingsInput, SettingsStatus, SettingsLoading,
} from '@/components/settings/SettingsPrimitives';
import { useInstantFields } from '@/components/settings/settingsSave';
import { useOrganizationSettings } from '@/components/settings/useOrganizationSettings';

// 401/403 → key inválida. 200/400 → key válida (el 400 es por datos, no por autenticación).
const validateKlapKey = async (key) => {
  try {
    const response = await fetch('https://api.pasarela.multicaja.cl/payment-gateway/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key },
      body: JSON.stringify({
        reference_id: `validation-${Date.now()}`,
        description: 'Validación de API key',
        amount: { currency: 'CLP', total: 100 },
        methods: ['tarjetas'],
        urls: { return_url: 'https://foodhub.work/validate', cancel_url: 'https://foodhub.work/validate' },
      }),
    });
    return response.status !== 401 && response.status !== 403;
  } catch {
    return false;
  }
};

export default function PaymentsSettings() {
  useDocumentTitle('Pasarelas de pago · Configuración');
  const { role } = useAuth();
  const { loading, orgId, org } = useOrganizationSettings();
  const switches = useInstantFields(
    { accepts_online_payments: true, flow_payments_enabled: false },
    (patch) => updateOrganizationDetails(orgId, patch),
  );

  // Credenciales: acción inmediata y validada, igual que Flow. No pasan por la barra de guardar.
  const [klapKey, setKlapKey] = useState('');
  const [savedKlapKey, setSavedKlapKey] = useState('');
  const [klapStatus, setKlapStatus] = useState(null); // null | 'invalid'
  const [klapSaving, setKlapSaving] = useState(false);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    if (!org) return;
    switches.reset({
      accepts_online_payments: org.accepts_online_payments !== false,
      flow_payments_enabled: org.flow_payments_enabled === true,
    });
    setKlapKey(org.klap_api_key || '');
    setSavedKlapKey(org.klap_api_key || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org]);

  const saveKlapKey = async (useGlobal = false) => {
    const key = useGlobal ? '' : klapKey.trim();
    setKlapSaving(true);
    try {
      if (key && !(await validateKlapKey(key))) {
        setKlapStatus('invalid');
        return;
      }
      await updateOrganizationDetails(orgId, { klap_api_key: key || null });
      setKlapKey(key);
      setSavedKlapKey(key);
      setKlapStatus(null);
      toast.success(key ? 'API key de Klap guardada' : 'Usando la key global de la plataforma');
    } catch (error) {
      console.error('Error saving Klap API key:', error);
      toast.error('No se pudo guardar la API key');
    } finally {
      setKlapSaving(false);
    }
  };

  if (loading) return <SettingsLoading />;

  const keyChanged = klapKey.trim() !== savedKlapKey;

  return (
    <SettingsPage title="Pasarelas de pago" description="Activa Klap o Flow para cobrar online. El cliente elige cuál usar.">
      <SettingsCard title="Klap" description="Cobra con tarjeta de crédito o débito a través de Multicaja.">
        <SettingsOptionRow
          title="Activar Klap"
          description="Tus clientes podrán elegir Klap al pagar su pedido online."
          control={(labelProps) => (
            <Switch {...labelProps} checked={switches.values.accepts_online_payments}
              onCheckedChange={(checked) => switches.toggle('accepts_online_payments', checked, checked ? 'Klap activado' : 'Klap desactivado')} />
          )}
        />
        <SettingsBlock title="Credenciales" description="Usa tu propia API key. Si no ingresas una, se usa la predeterminada de la plataforma.">
          <SettingsField label="API key" htmlFor="klap-api-key" hint="Validamos la API key con Klap antes de guardarla.">
            <div className="relative">
              <SettingsInput
                id="klap-api-key"
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                value={klapKey}
                onChange={(e) => { setKlapKey(e.target.value); setKlapStatus(null); }}
                placeholder="Pega tu API key aquí…"
                className="pr-12 font-mono"
              />
              <IconButton
                label={showKey ? 'Ocultar API key' : 'Mostrar API key'}
                variant="ghost"
                size="icon-sm"
                onClick={() => setShowKey(!showKey)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2"
              >
                {showKey ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </IconButton>
            </div>
          </SettingsField>
          {klapStatus === 'invalid' && (
            <SettingsStatus tone="error" className="mt-3" title="API key inválida o no accesible">
              Revisa que la copiaste completa. No se guardó.
            </SettingsStatus>
          )}
          <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {savedKlapKey && (
              <Button variant="outline" size="sm" disabled={klapSaving} onClick={() => saveKlapKey(true)}>
                Usar key global
              </Button>
            )}
            <Button size="sm" onClick={() => saveKlapKey(false)} disabled={!keyChanged || !klapKey.trim()}
              loading={klapSaving} loadingText="Validando…">
              Validar y guardar
            </Button>
          </div>
        </SettingsBlock>
      </SettingsCard>

      <SettingsCard title="Flow" description="Cobra con tarjeta de crédito o débito con Flow. Puedes tener Klap y Flow activos al mismo tiempo.">
        <SettingsOptionRow
          title="Activar Flow"
          description="Tus clientes podrán elegir Flow al pagar su pedido online."
          control={(labelProps) => (
            <Switch {...labelProps} checked={switches.values.flow_payments_enabled}
              onCheckedChange={(checked) => switches.toggle('flow_payments_enabled', checked, checked ? 'Flow activado' : 'Flow desactivado')} />
          )}
        />
        {['owner', 'admin'].includes(role) && (
          <div className="border-t border-gray-100 pt-6">
            <FlowCredentialsSection />
          </div>
        )}
      </SettingsCard>

      <SettingsCard title="¿Cómo funcionan los pagos online?">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-gray-700">
          <li>El cliente elige pagar online en el checkout (Klap o Flow).</li>
          <li>Es redirigido a la página de pago de la pasarela.</li>
          <li>Ingresa los datos de su tarjeta.</li>
          <li>La pasarela confirma el pago y notifica a FoodHub.</li>
          <li>El pedido se marca como pagado automáticamente.</li>
        </ol>
        <p className="text-xs text-gray-500">
          Si no tienes credenciales propias, se usa la cuenta de la plataforma. Para obtener las tuyas, contacta a Klap o a Flow.
        </p>
      </SettingsCard>
    </SettingsPage>
  );
}
