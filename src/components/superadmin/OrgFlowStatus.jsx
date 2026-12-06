import React, { useEffect, useState } from 'react';
import { CreditCard } from 'lucide-react';
import { supabase } from '../../lib/supabase';

const formatDate = (value) => value
  ? new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeZone: 'America/Santiago' }).format(new Date(value))
  : '—';

const Row = ({ label, value }) => (
  <div className="p-4 sm:p-5">
    <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</dt>
    <dd className="mt-2 break-all text-sm font-medium text-gray-950">{value || '—'}</dd>
  </div>
);

export default function OrgFlowStatus({ organizationId }) {
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError('');
      const { data, error: readError } = await supabase.from('organization_subscriptions')
        .select('status, flow_customer_id, flow_subscription_id, flow_status, flow_morose, flow_plan_name, next_payment_at, current_period_end, last_flow_sync_at, payment_failure_reason')
        .eq('organization_id', organizationId)
        .maybeSingle();
      if (cancelled) return;
      if (readError) setError('No se pudo leer el estado de Flow.');
      setRecord(data || null);
      setLoading(false);
    };
    load();
    return () => { cancelled = true; };
  }, [organizationId]);

  const flowActive = Boolean(record?.flow_subscription_id) && Number(record?.flow_status) === 1 && !record?.flow_morose;
  const verdict = !record
    ? 'Sin registro de suscripción.'
    : flowActive
      ? 'Suscripción activa en Flow y vinculada en la app.'
      : record.flow_subscription_id
        ? 'Suscripción vinculada, pero Flow no la reporta como activa.'
        : record.flow_customer_id
          ? 'Cliente vinculado en Flow, sin suscripción vinculada.'
          : 'Sin cliente ni suscripción vinculados en Flow.';

  return (
    <section className="rounded-xl border bg-gray-50 p-4 md:col-span-3" aria-busy={loading}>
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700"><CreditCard className="h-5 w-5" /></div>
        <div>
          <h3 className="font-semibold text-gray-950">Suscripción en Flow</h3>
          <p className="mt-1 text-sm text-gray-600">Solo lectura. Muestra lo que la app tiene guardado para este negocio.</p>
        </div>
      </div>

      {loading && <p className="mt-4 text-sm text-gray-500">Cargando estado de Flow…</p>}
      {error && <p className="mt-4 text-sm text-red-700">{error}</p>}

      {!loading && !error && (
        <>
          <p className={`mt-4 rounded-xl border p-3 text-sm font-medium ${flowActive ? 'border-emerald-200 bg-emerald-50 text-emerald-950' : 'border-amber-200 bg-amber-50 text-amber-950'}`}>{verdict}</p>
          <dl className="mt-4 grid divide-y rounded-xl border bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 md:grid-cols-3">
            <Row label="Estado en la app" value={record?.status} />
            <Row label="Estado en Flow" value={record?.flow_subscription_id ? (Number(record.flow_status) === 1 ? 'Activa (1)' : `Código ${record.flow_status ?? '—'}`) : null} />
            <Row label="Morosa" value={record?.flow_morose ? 'Sí' : 'No'} />
            <Row label="Plan" value={record?.flow_plan_name} />
            <Row label="Próximo cobro" value={formatDate(record?.next_payment_at)} />
            <Row label="Fin de periodo" value={formatDate(record?.current_period_end)} />
            <Row label="ID cliente Flow" value={record?.flow_customer_id} />
            <Row label="ID suscripción Flow" value={record?.flow_subscription_id} />
            <Row label="Última sincronización" value={formatDate(record?.last_flow_sync_at)} />
            <Row label="Motivo de fallo" value={record?.payment_failure_reason} />
          </dl>
        </>
      )}
    </section>
  );
}
