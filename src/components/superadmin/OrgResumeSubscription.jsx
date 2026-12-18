import React, { useCallback, useEffect, useState } from 'react';
import { CreditCard, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../AuthContext';
import { Button } from '../ui/button';

const RESUMABLE_STATUSES = ['cancelled', 'expired'];

const formatDate = (value) => value
  ? new Intl.DateTimeFormat('es-CL', { dateStyle: 'long', timeZone: 'America/Santiago' }).format(
    /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00-03:00`) : new Date(value),
  )
  : '';

const chileDay = (value) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(value));

const readFunctionError = async (error, data) => {
  if (data?.error) return data.error;
  const response = error?.context;
  if (response && typeof response.clone === 'function') {
    const body = await response.clone().json().catch(() => null);
    if (body?.error) return body.error;
  }
  return error?.message || 'No se pudo retomar la suscripción.';
};

export default function OrgResumeSubscription({ organizationId }) {
  const { organization, refreshSubscription } = useAuth();
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [needsImmediateConfirmation, setNeedsImmediateConfirmation] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from('organization_subscriptions')
      .select('status, flow_plan_name, flow_plan_amount, flow_plan_currency, flow_card_type, flow_card_last4, current_period_end')
      .eq('organization_id', organizationId).maybeSingle();
    setRecord(data);
    const periodEnd = data?.current_period_end ? new Date(data.current_period_end) : null;
    setStartDate(periodEnd && periodEnd.getTime() > Date.now() ? chileDay(periodEnd) : '');
    setLoading(false);
  }, [organizationId]);

  useEffect(() => { load(); }, [load]);

  if (loading || !record || !RESUMABLE_STATUSES.includes(record.status)) return null;

  // El dato local de la tarjeta puede faltar aunque Flow la tenga: quien decide es
  // resume-flow-subscription, que consulta la tarjeta en Flow antes de crear nada.
  const hasCard = Boolean(record.flow_card_last4);
  const cardText = hasCard ? `la tarjeta terminada en ${record.flow_card_last4}` : 'la tarjeta registrada en Flow';
  const immediate = !startDate;

  const resume = async (confirmImmediateCharge = false) => {
    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke('resume-flow-subscription', {
        body: { organizationId, startDate: startDate || undefined, confirmImmediateCharge },
      });
      if (data?.requiresImmediateChargeConfirmation) {
        setNeedsImmediateConfirmation(true);
        return;
      }
      if (error || data?.error) throw new Error(await readFunctionError(error, data));
      toast.success(data.recovered
        ? `Se registró la suscripción que ya existía en Flow (${data.subscriptionId}). El primer cobro es el ${formatDate(data.startDate)}.`
        : data.immediate
        ? 'Suscripción retomada. Flow cobrará el primer importe ahora.'
        : `Suscripción retomada. El primer cobro será el ${formatDate(data.startDate)}.`);
      setConfirming(false);
      setNeedsImmediateConfirmation(false);
      if (organization?.id === organizationId) await refreshSubscription(organizationId);
      await load();
    } catch (resumeError) {
      toast.error(resumeError.message || 'No se pudo retomar la suscripción.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl bg-[#f5f5f7] p-4 md:col-span-3 md:p-5" aria-busy={saving}>
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-200 text-gray-700"><RotateCcw className="h-5 w-5" /></div>
        <div>
          <h3 className="font-semibold text-gray-950">Retomar suscripción</h3>
          <p className="mt-1 text-sm text-gray-600">
            Flow no reactiva una suscripción cancelada. Se crea una nueva con la misma tarjeta, sin que el cliente la registre otra vez.
          </p>
        </div>
      </div>

      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-gray-500">Plan</dt>
          <dd className="font-medium text-gray-900">{record.flow_plan_name || 'Sin plan registrado'}</dd>
        </div>
        <div>
          <dt className="text-gray-500">Tarjeta registrada</dt>
          <dd className="flex items-center gap-2 font-medium text-gray-900">
            <CreditCard className="h-4 w-4 text-gray-500" />
            {hasCard ? `${record.flow_card_type || 'Tarjeta'} terminada en ${record.flow_card_last4}` : 'Sin datos locales: se verificará en Flow'}
          </dd>
        </div>
      </dl>

      {!hasCard && (
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          No hay datos de la tarjeta en FoodHub. Al retomar se verifica la tarjeta registrada en Flow: si no existe, no se crea nada y el cliente debe suscribirse de nuevo.
        </p>
      )}

      <div className="mt-4 space-y-3 border-t pt-4">
          <div>
            <label htmlFor={`resume-start-${organizationId}`} className="text-sm font-medium text-gray-900">Fecha del primer cobro</label>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input
                id={`resume-start-${organizationId}`}
                type="date"
                value={startDate}
                min={chileDay(new Date())}
                onChange={(event) => { setStartDate(event.target.value); setNeedsImmediateConfirmation(false); }}
                className="h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm"
              />
              <span className="text-sm text-gray-500">
                {immediate
                  ? 'Sin fecha: Flow cobra hoy mismo.'
                  : `El cliente se ve como activo y mantiene el acceso hasta 3 días después del primer cobro. ${record.current_period_end ? `Su período pagado termina el ${formatDate(record.current_period_end)}.` : ''}`}
              </span>
            </div>
          </div>

          {!confirming ? (
            <Button disabled={saving} onClick={() => setConfirming(true)}><RotateCcw className="h-4 w-4" />Retomar suscripción</Button>
          ) : (
            <div className="rounded-xl border border-gray-300 bg-white p-4">
              <p className="font-semibold text-gray-950">
                {needsImmediateConfirmation || immediate ? '¿Cobrar ahora con la tarjeta registrada?' : '¿Crear la suscripción nueva?'}
              </p>
              <p className="mt-1 text-sm text-gray-700">
                {needsImmediateConfirmation || immediate
                  ? `No hay un período pagado vigente. Flow cobrará ${record.flow_plan_name || 'el plan'} a ${cardText} en cuanto se cree.`
                  : `Flow cobrará ${record.flow_plan_name || 'el plan'} a ${cardText} el ${formatDate(startDate)}, y seguirá cada mes.`}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button disabled={saving} onClick={() => resume(needsImmediateConfirmation || immediate)}>
                  {saving ? 'Creando…' : 'Sí, retomar'}
                </Button>
                <Button variant="outline" disabled={saving} onClick={() => { setConfirming(false); setNeedsImmediateConfirmation(false); }}>Volver</Button>
              </div>
            </div>
          )}
      </div>
    </section>
  );
}
