import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Store, Clock, CalendarClock, CalendarDays, Timer } from 'lucide-react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { getOrganizationDetails, updateOrganizationDetails } from '@/services/organizationService';
import { Switch } from '@/components/ui/switch';
import { SettingsOptionRow } from '@/components/ui/SettingsOptionRow';
import {
  SettingsPage, SettingsCard, SettingsField, SettingsInput, SettingsSelect, SettingsSegmented,
  SettingsSaveBar, SettingsLoading,
} from '@/components/settings/SettingsPrimitives';
import { useSettingsDraft, useInstantFields } from '@/components/settings/settingsSave';
import { useOrganizationSettings } from '@/components/settings/useOrganizationSettings';
import Modal from '@/components/ui/Modal';
import { Button } from '@/components/ui/button';

const DAYS = { mon: 'Lunes', tue: 'Martes', wed: 'Miércoles', thu: 'Jueves', fri: 'Viernes', sat: 'Sábado', sun: 'Domingo' };

const DEFAULT_HOURS = Object.fromEntries(Object.keys(DAYS).map((day) => [day, { open: '09:00', close: '22:00', closed: day === 'sun' }]));

const PREP_TIMES = [0, 5, 10, 15, 20, 25, 30, 40, 60];

const hoursOrDefault = (value) => (value && Object.keys(value).length > 0 ? value : DEFAULT_HOURS);

const EMPTY = { businessHours: DEFAULT_HOURS, pickupHours: DEFAULT_HOURS, closedMessage: '', prepTime: 0 };

export default function HoursSettings() {
  useDocumentTitle('Horarios · Configuración');
  const { loading, orgId, org } = useOrganizationSettings();
  const { draft, setField, setDraft, dirty, load, commit, discard } = useSettingsDraft(EMPTY);
  const [saving, setSaving] = useState(false);
  const [hoursTab, setHoursTab] = useState('comercial');

  // show_closed_banner y schedule_from_next_open_day viven en el jsonb settings:
  // se mezclan con lo que haya en el servidor. El resto son columnas. Todo va en un solo update.
  const SETTINGS_KEYS = ['show_closed_banner', 'schedule_from_next_open_day'];
  const persist = async (patch) => {
    const columns = Object.fromEntries(Object.entries(patch).filter(([key]) => !SETTINGS_KEYS.includes(key)));
    const settingsPatch = Object.fromEntries(Object.entries(patch).filter(([key]) => SETTINGS_KEYS.includes(key)));
    if (Object.keys(settingsPatch).length > 0) {
      const current = await getOrganizationDetails(orgId);
      const settings = current?.settings && typeof current.settings === 'object' ? current.settings : {};
      columns.settings = { ...settings, ...settingsPatch };
    }
    await updateOrganizationDetails(orgId, columns);
  };
  const switches = useInstantFields(
    { force_closed: false, show_closed_banner: true, instant_enabled: true, scheduling_enabled: false, schedule_from_next_open_day: false },
    persist,
  );
  // Aviso cuando un switch se apagó solo por depender de otro.
  const [autoNotice, setAutoNotice] = useState(null);

  const NEXT_DAY = 'schedule_from_next_open_day';

  const toggleNextOpenDay = async (checked) => {
    if (checked && switches.values.instant_enabled) {
      const ok = await switches.toggleMany({ [NEXT_DAY]: true, instant_enabled: false }, 'Cambios guardados');
      if (ok) setAutoNotice('instant-off');
      return;
    }
    switches.toggle(NEXT_DAY, checked);
  };

  const toggleInstant = async (checked) => {
    if (checked && switches.values[NEXT_DAY]) {
      const ok = await switches.toggleMany({ instant_enabled: true, [NEXT_DAY]: false }, 'Cambios guardados');
      if (ok) setAutoNotice('next-day-off');
      return;
    }
    switches.toggle('instant_enabled', checked);
  };

  const toggleScheduling = async (checked) => {
    if (!checked && switches.values[NEXT_DAY]) {
      const ok = await switches.toggleMany({ scheduling_enabled: false, [NEXT_DAY]: false }, 'Cambios guardados');
      if (ok) setAutoNotice(switches.values.instant_enabled ? 'next-day-off-scheduling' : 'no-orders');
      return;
    }
    switches.toggle('scheduling_enabled', checked);
  };

  useEffect(() => {
    if (!org) return;
    load({
      businessHours: hoursOrDefault(org.business_hours),
      pickupHours: hoursOrDefault(org.pickup_hours),
      closedMessage: org.closed_message || '',
      prepTime: org.prep_time != null ? org.prep_time : 0,
    });
    switches.reset({
      force_closed: org.force_closed === true,
      show_closed_banner: org.settings?.show_closed_banner !== false,
      instant_enabled: org.instant_enabled !== false,
      scheduling_enabled: org.scheduling_enabled === true,
      schedule_from_next_open_day: org.settings?.schedule_from_next_open_day === true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org, load]);

  const updateDay = (key) => (dayKey, field, value) => {
    setDraft((prev) => ({ ...prev, [key]: { ...prev[key], [dayKey]: { ...(prev[key][dayKey] || DEFAULT_HOURS[dayKey]), [field]: value } } }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateOrganizationDetails(orgId, {
        business_hours: draft.businessHours,
        pickup_hours: draft.pickupHours,
        closed_message: draft.closedMessage.trim() || null,
        prep_time: draft.prepTime,
      });
      commit();
      toast.success('Cambios guardados');
    } catch (error) {
      console.error(error);
      toast.error('No se pudieron guardar los cambios. Intenta nuevamente.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <SettingsLoading />;

  const renderDayRow = (dayKey, dayData, onChange) => (
    <div key={dayKey} className="flex flex-col justify-between gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center">
      <span className="min-w-[130px] text-sm font-medium text-gray-900">{DAYS[dayKey]}</span>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {!dayData.closed && (
          <div className="flex items-center gap-2">
            <SettingsInput type="time" aria-label={`${DAYS[dayKey]}: abre`} value={dayData.open || '09:00'}
              onChange={(e) => onChange(dayKey, 'open', e.target.value)} className="w-[120px] px-3" />
            <span className="text-xs text-gray-500">a</span>
            <SettingsInput type="time" aria-label={`${DAYS[dayKey]}: cierra`} value={dayData.close || '22:00'}
              onChange={(e) => onChange(dayKey, 'close', e.target.value)} className="w-[120px] px-3" />
          </div>
        )}
        <SettingsSegmented
          label={`${DAYS[dayKey]}: estado`}
          className="w-full sm:w-[200px]"
          value={dayData.closed ? 'closed' : 'open'}
          onChange={(value) => onChange(dayKey, 'closed', value === 'closed')}
          options={[{ value: 'open', label: 'Abierto' }, { value: 'closed', label: 'Cerrado' }]}
        />
      </div>
    </div>
  );

  const hoursKey = hoursTab === 'comercial' ? 'businessHours' : 'pickupHours';

  return (
    <SettingsPage title="Horarios" description="Cuándo recibe pedidos tu local y cuándo se puede retirar.">
      <SettingsCard title="Estado de la tienda" description="Cierra la tienda online por un tiempo o controla el aviso de horario cerrado.">
        <div className="divide-y divide-gray-100">
          <SettingsOptionRow
            className="pb-4"
            title="Cerrar tienda temporalmente"
            description="Tus clientes verán el menú, pero no podrán hacer pedidos (ni para ahora ni programados)."
            icon={Store}
            control={(labelProps) => (
              <Switch {...labelProps} checked={switches.values.force_closed}
                onCheckedChange={(checked) => switches.toggle('force_closed', checked, checked ? 'Tienda cerrada temporalmente' : 'Tienda abierta nuevamente')} />
            )}
          />
          {switches.values.force_closed && (
            <div className="py-4">
              <SettingsField label="Mensaje para el cliente (opcional)" htmlFor="closed-message">
                <SettingsInput id="closed-message" value={draft.closedMessage} placeholder="Ej: Volvemos el miércoles, ¡gracias!"
                  onChange={(e) => setField('closedMessage', e.target.value)} />
              </SettingsField>
            </div>
          )}
          <SettingsOptionRow
            className="pt-4"
            title="Mostrar aviso de horario cerrado"
            description="Muestra la barra de aviso cuando el local está fuera del horario comercial. No cambia si puede recibir pedidos."
            control={(labelProps) => (
              <Switch {...labelProps} checked={switches.values.show_closed_banner}
                onCheckedChange={(checked) => switches.toggle('show_closed_banner', checked)} />
            )}
          />
        </div>
      </SettingsCard>

      <SettingsCard title="Tipos de pedido" description="Qué pedidos pueden hacer tus clientes y con cuánta anticipación.">
        <div className="divide-y divide-gray-100">
          <SettingsOptionRow
            className="pb-4"
            title="Pedidos para ahora"
            description="Recibe pedidos inmediatos cuando el local está dentro del horario comercial."
            icon={Clock}
            control={(labelProps) => (
              <Switch {...labelProps} checked={switches.values.instant_enabled}
                onCheckedChange={toggleInstant} />
            )}
          />
          <SettingsOptionRow
            className="py-4"
            title="Pedidos programados"
            description="Permite agendar pedidos para una hora futura dentro del horario de retiro, aunque el local esté cerrado ahora."
            icon={CalendarClock}
            control={(labelProps) => (
              <Switch {...labelProps} checked={switches.values.scheduling_enabled}
                onCheckedChange={toggleScheduling} />
            )}
          />
          <SettingsOptionRow
            className="py-4"
            title="Programar desde el próximo día abierto"
            description={switches.values.scheduling_enabled
              ? 'Tus clientes no podrán programar para hoy: el primer día disponible será el próximo día que abra tu local. Al activarlo se desactiva Pedidos para ahora.'
              : 'Activa Pedidos programados para usar esta opción.'}
            icon={CalendarDays}
            control={(labelProps) => (
              <Switch {...labelProps} checked={switches.values[NEXT_DAY]} disabled={!switches.values.scheduling_enabled}
                onCheckedChange={toggleNextOpenDay} />
            )}
          />
          <SettingsOptionRow
            className="pt-4"
            title="Tiempo de preparación"
            description="Minutos de anticipación que necesita tu local antes de que el cliente pueda agendar o retirar."
            icon={Timer}
            control={(labelProps) => (
              <SettingsSelect {...labelProps} value={draft.prepTime} onChange={(e) => setField('prepTime', Number(e.target.value))} className="h-10 w-28">
                {PREP_TIMES.map((m) => <option key={m} value={m}>{m} min</option>)}
              </SettingsSelect>
            )}
          />
        </div>
      </SettingsCard>

      <SettingsCard
        title="Horario semanal"
        description={hoursTab === 'comercial'
          ? 'Horario en que tu local acepta pedidos para ahora. Los programados pueden seguir disponibles fuera de este horario.'
          : 'Horarios de retiro para pedidos programados. Tus clientes pueden agendar aunque el local esté cerrado en ese momento.'}
      >
        <SettingsSegmented
          label="Tipo de horario"
          value={hoursTab}
          onChange={setHoursTab}
          options={[{ value: 'comercial', label: 'Horario comercial' }, { value: 'retiro', label: 'Horario de retiro' }]}
        />
        <div className="divide-y divide-gray-100">
          {Object.keys(DAYS).map((dayKey) => renderDayRow(dayKey, draft[hoursKey][dayKey] || DEFAULT_HOURS[dayKey], updateDay(hoursKey)))}
        </div>
      </SettingsCard>

      <SettingsSaveBar dirty={dirty} saving={saving} onSave={handleSave} onDiscard={discard} />
      <AutoChangeNotice notice={autoNotice} onClose={() => setAutoNotice(null)} />
    </SettingsPage>
  );
}

const AUTO_NOTICES = {
  'instant-off': {
    title: 'Se desactivó Pedidos para ahora',
    body: [
      'Activaste Programar desde el próximo día abierto. Para que tus clientes no puedan pedir para hoy, desactivamos Pedidos para ahora.',
      'Desde ahora, en tu tienda online solo se podrán programar pedidos a partir del próximo día que abra tu local.',
      'Si vuelves a activar Pedidos para ahora, esta opción se desactivará.',
    ],
  },
  'next-day-off': {
    title: 'Se desactivó Programar desde el próximo día abierto',
    body: [
      'Activaste Pedidos para ahora, así que tus clientes ya pueden pedir para hoy.',
      'Por eso desactivamos Programar desde el próximo día abierto. Los pedidos programados vuelven a estar disponibles desde hoy.',
    ],
  },
  'next-day-off-scheduling': {
    title: 'Se desactivó Programar desde el próximo día abierto',
    body: [
      'Desactivaste Pedidos programados, así que esta opción ya no aplica y también se desactivó.',
      'Tus clientes solo podrán hacer pedidos para ahora, dentro del horario comercial.',
    ],
  },
  'no-orders': {
    title: 'Tu tienda online no está recibiendo pedidos',
    body: [
      'Desactivaste Pedidos programados, así que Programar desde el próximo día abierto también se desactivó.',
      'Como Pedidos para ahora también está desactivado, tus clientes no pueden hacer pedidos en la tienda online. Activa alguno de los dos para volver a recibirlos.',
    ],
  },
};

function AutoChangeNotice({ notice, onClose }) {
  const content = notice ? AUTO_NOTICES[notice] : null;
  return (
    <Modal isOpen={!!content} onClose={onClose} hideHeader maxWidth="max-w-md">
      {content && (
        <div className="p-6">
          <h2 className="text-lg font-semibold text-gray-950">{content.title}</h2>
          <div className="mt-3 space-y-2">
            {content.body.map((line) => <p key={line} className="text-sm leading-6 text-gray-600">{line}</p>)}
          </div>
          <Button className="mt-6 w-full" onClick={onClose} data-autofocus>Entendido</Button>
        </div>
      )}
    </Modal>
  );
}
