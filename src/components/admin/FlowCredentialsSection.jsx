import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/Spinner';
import Skeleton from '@/components/ui/Skeleton';
import {
  getFlowCredentials,
  removeFlowCredentials,
  saveFlowCredentials,
} from '../../services/flowCredentialsService';

const EMPTY_FORM = { apiKey: '', secretKey: '', environment: 'sandbox' };

export default function FlowCredentialsSection() {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState({ configured: false, environment: null, apiKeyLast4: null });
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    let active = true;
    getFlowCredentials()
      .then((data) => { if (active) setStatus(data); })
      .catch((error) => { if (active) toast.error(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const handleSave = async (event) => {
    event.preventDefault();
    if (!form.apiKey.trim() || !form.secretKey.trim()) {
      toast.error('Ingresa la API Key y el Secret Key de Flow.');
      return;
    }
    setSaving(true);
    try {
      const data = await saveFlowCredentials(form);
      setStatus(data);
      setForm(EMPTY_FORM);
      toast.success('Cuenta de Flow conectada. Las ventas online de Flow se cobrarán en tu cuenta.');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!window.confirm('¿Quitar tu cuenta de Flow? Las ventas volverán a la cuenta predeterminada de FoodHub.')) return;
    setRemoving(true);
    try {
      const data = await removeFlowCredentials();
      setStatus(data);
      toast.success('Volviste a la cuenta predeterminada de FoodHub.');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setRemoving(false);
    }
  };

  const usingOwnAccount = status.configured;

  return (
    <div className="space-y-4">
      <div>
        <h3 className="flex items-center gap-2 font-bold text-gray-900 text-lg">
          <KeyRound className="w-5 h-5 shrink-0" aria-hidden="true" />
          Cuenta de Flow
        </h3>
        <p className="text-gray-500 text-sm mt-1">
          Por defecto los pagos con Flow van a la cuenta de FoodHub. Si ingresas tus propias credenciales, tus ventas online con Flow se depositan en tu cuenta.
        </p>
      </div>

      {loading ? (
        <Skeleton className="h-16 w-full rounded-2xl" />
      ) : (
        <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-gray-900">
              {usingOwnAccount ? `Usando tu cuenta Flow (terminada en ${status.apiKeyLast4})` : 'Usando la cuenta FoodHub'}
            </p>
            <p className="text-xs text-gray-500 mt-0.5">
              Ambiente: {usingOwnAccount ? (status.environment === 'production' ? 'Producción' : 'Pruebas (sandbox)') : 'Predeterminado'}
            </p>
          </div>
          {usingOwnAccount && (
            <Button variant="outline" size="sm" onClick={handleRemove} loading={removing} loadingText="Quitando...">
              Usar cuenta FoodHub
            </Button>
          )}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        <div>
          <label htmlFor="flow-api-key" className="text-sm font-semibold text-gray-700 mb-2 block">API Key de Flow</label>
          <Input id="flow-api-key" autoComplete="off" value={form.apiKey} onChange={(e) => setForm({ ...form, apiKey: e.target.value })} placeholder={usingOwnAccount ? 'Ingresa una nueva para reemplazarla' : 'Ej: 1A2B3C...'} />
        </div>
        <div>
          <label htmlFor="flow-secret-key" className="text-sm font-semibold text-gray-700 mb-2 block">Secret Key de Flow</label>
          <Input id="flow-secret-key" type="password" autoComplete="new-password" value={form.secretKey} onChange={(e) => setForm({ ...form, secretKey: e.target.value })} />
        </div>
        <div>
          <label htmlFor="flow-environment" className="text-sm font-semibold text-gray-700 mb-2 block">Ambiente</label>
          <select id="flow-environment" value={form.environment} onChange={(e) => setForm({ ...form, environment: e.target.value })} className="h-10 w-full rounded-md border border-gray-200 bg-white px-3 text-sm">
            <option value="sandbox">Pruebas (sandbox)</option>
            <option value="production">Producción</option>
          </select>
        </div>
        <div className="flex justify-end">
          <Button type="submit" loading={saving} loadingText="Validando..." disabled={loading}>
            {usingOwnAccount ? 'Reemplazar credenciales' : 'Conectar mi cuenta de Flow'}
          </Button>
        </div>
        <p className="text-xs text-gray-400">Validamos las credenciales con Flow antes de guardarlas. Nunca se muestran completas.</p>
      </form>
    </div>
  );
}
