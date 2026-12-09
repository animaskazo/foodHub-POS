import React, { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useAuth } from '../components/AuthContext';
import { getShiftSettings, updateShiftSettings } from '../services/shiftService';
import { SettingsOptionRow } from '@/components/ui/SettingsOptionRow';
import { Switch } from '@/components/ui/switch';
import { SettingsPage, SettingsCard, SettingsBlock, SettingsLoading } from '@/components/settings/SettingsPrimitives';
import { saveInstantly } from '@/components/settings/settingsSave';

const DEFAULTS = {
  shifts_enabled: false,
  block_pos_when_closed: true,
  require_starting_cash: true,
  require_ending_cash: true,
  auto_print_z_report: false,
  allow_custom_amount: true,
};

const GROUPS = [
  { title: 'Comportamiento del POS', rows: [
    { key: 'block_pos_when_closed', title: 'Bloquear POS si la caja está cerrada',
      description: 'Impide registrar ventas si no hay un turno de caja abierto.' },
  ] },
  { title: 'Control de efectivo', rows: [
    { key: 'require_starting_cash', title: 'Exigir efectivo inicial',
      description: 'El cajero registra con cuánto efectivo (sencillo) abre el día.' },
    { key: 'require_ending_cash', title: 'Exigir efectivo final',
      description: 'El cajero registra cuánto efectivo hay en caja antes de cerrarla.' },
  ] },
  { title: 'Impresión', rows: [
    { key: 'auto_print_z_report', title: 'Imprimir reporte Z al cerrar',
      description: 'Imprime automáticamente un resumen de las ventas del día al cerrar la caja.' },
  ] },
];

const ShiftsSettingsView = () => {
  useDocumentTitle('Caja y turnos');
  const { organization } = useAuth();
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState(DEFAULTS);

  useEffect(() => {
    if (!organization?.id) return;
    let cancelled = false;
    getShiftSettings(organization.id).then((data) => {
      if (cancelled) return;
      if (data === null) toast.error('No se pudo cargar la configuración de caja');
      setSettings({ ...DEFAULTS, ...(data || {}) });
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [organization?.id]);

  // Cada switch se guarda al instante; si falla, vuelve a su valor anterior.
  const toggle = (key, value) => {
    const previous = settings[key];
    setSettings((prev) => ({ ...prev, [key]: value }));
    saveInstantly(() => updateShiftSettings(organization.id, { [key]: value }), {
      onError: () => setSettings((prev) => ({ ...prev, [key]: previous })),
    });
  };

  const renderSwitch = (key) => (labelProps) => (
    <Switch {...labelProps} checked={!!settings[key]} onCheckedChange={(checked) => toggle(key, checked)} />
  );

  if (loading) {
    return <SettingsLoading />;
  }

  return (
    <SettingsPage
      title="Caja y turnos"
      description="Controla la apertura y cierre de caja y qué puede cobrar el vendedor en el POS."
    >
      <SettingsCard title="Punto de venta" description="Opciones de cobro en el POS. Se guardan al instante.">
        <SettingsOptionRow
          title="Permitir monto libre"
          description="El vendedor puede cobrar un monto que no está en los productos, con una descripción opcional. No pasa por cocina ni descuenta stock."
          control={renderSwitch('allow_custom_amount')}
        />
      </SettingsCard>

      <SettingsCard>
        <SettingsOptionRow
          title="Módulo de turnos"
          description="Activa el control de apertura y cierre de caja en el Dashboard."
          control={renderSwitch('shifts_enabled')}
        />
      </SettingsCard>

      {settings.shifts_enabled && (
        <SettingsCard title="Reglas del turno" description="Qué se exige al abrir y cerrar la caja.">
          {GROUPS.map((group, index) => (
            <SettingsBlock key={group.title} title={group.title} first={index === 0}>
              <div className="divide-y divide-gray-100">
                {group.rows.map((row) => (
                  <SettingsOptionRow key={row.key} className="py-4 first:pt-0 last:pb-0"
                    title={row.title} description={row.description} control={renderSwitch(row.key)} />
                ))}
              </div>
            </SettingsBlock>
          ))}
        </SettingsCard>
      )}
    </SettingsPage>
  );
};

export default ShiftsSettingsView;
