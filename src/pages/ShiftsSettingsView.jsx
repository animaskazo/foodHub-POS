import { SettingsOptionRow } from '@/components/ui/SettingsOptionRow';
import React, { useState, useEffect } from 'react';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useAuth } from '../components/AuthContext';
import { supabase } from '../lib/supabase';
import { toast } from 'sonner';
import { Save, Loader2 } from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import PageHeader from '../components/ui/PageHeader';

const ShiftsSettingsView = () => {
  useDocumentTitle('Ajustes de Caja y Turnos');
  const { organization } = useAuth();
  
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState({
    shifts_enabled: false,
    block_pos_when_closed: true,
    require_starting_cash: true,
    require_ending_cash: true,
    auto_print_z_report: false,
  });

  useEffect(() => {
    if (organization?.id) {
      loadSettings();
    }
  }, [organization?.id]);

  const loadSettings = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('organizations')
        .select('settings')
        .eq('id', organization.id)
        .single();
        
      if (error) throw error;
      
      if (data?.settings) {
        setSettings({
          ...settings,
          ...data.settings
        });
      }
    } catch (error) {
      console.error('Error cargando ajustes:', error);
      toast.error('Error al cargar la configuración de caja');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      
      // Update organization settings jsonb
      const { data: orgData } = await supabase
        .from('organizations')
        .select('settings')
        .eq('id', organization.id)
        .single();
        
      const newSettings = {
        ...(orgData?.settings || {}),
        ...settings
      };

      const { error } = await supabase
        .from('organizations')
        .update({ settings: newSettings })
        .eq('id', organization.id);

      if (error) throw error;
      toast.success('Configuración de caja guardada exitosamente');
    } catch (error) {
      console.error('Error guardando ajustes:', error);
      toast.error('Error al guardar la configuración');
    } finally {
      setSaving(false);
    }
  };

  const SettingRow = ({ title, description, checked, onChange }) => (
    <SettingsOptionRow
      className="py-4 border-b border-gray-100 last:border-b-0"
      title={title}
      description={description}
      control={(labelProps) => (
        <Switch {...labelProps}
          checked={checked}
          onCheckedChange={onChange}
          className="mt-1"
        />
      )}
    />
  );

  if (loading) {
    return (
      <Loader2 className="h-8 w-8 animate-spin" />
    );
  }

  return (
    <div className="min-h-full bg-gray-50 p-4 sm:p-6 md:p-8">
      <div className="max-w-4xl mx-auto pb-24">
        <PageHeader 
          title="Caja y turnos" 
          subtitle="Configura el comportamiento del sistema de control de caja y turnos para tus sucursales."
          actions={
            <Button 
              onClick={handleSave} 
              disabled={saving}
              className="gap-2 w-full sm:w-auto"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Guardar cambios
            </Button>
          }
        />

        <div className="mt-8 space-y-6">
        
        {/* Main Enable Switch */}
        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 md:p-8">
          <SettingsOptionRow
            title="Módulo de Turnos"
            description="Activa el control de apertura y cierre de caja en el Dashboard."
            control={(labelProps) => (
              <Switch {...labelProps}
                checked={settings.shifts_enabled}
                onCheckedChange={(c) => setSettings({...settings, shifts_enabled: c})}
                className="scale-110"
              />
            )}
          />
        </div>

        {/* Dependent Settings */}
        {settings.shifts_enabled && (
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 md:p-8 space-y-6 animate-in fade-in duration-300">
            <section>
              <h4 className="text-sm font-semibold text-gray-900">Comportamiento del POS</h4>
              <div className="mt-2">
                <SettingRow
                  title="Bloquear POS si la caja está cerrada"
                  description="Impide que los usuarios puedan registrar ventas si no hay un turno de caja abierto."
                  checked={settings.block_pos_when_closed}
                  onChange={(c) => setSettings({...settings, block_pos_when_closed: c})}
                />
              </div>
            </section>

            <section className="border-t border-gray-100 pt-6">
              <h4 className="text-sm font-semibold text-gray-900">Control de efectivo</h4>
              <div className="mt-2">
                <SettingRow
                  title="Exigir ingreso de efectivo inicial"
                  description="El cajero deberá registrar con cuánto dinero en efectivo (sencillo) abre el día."
                  checked={settings.require_starting_cash}
                  onChange={(c) => setSettings({...settings, require_starting_cash: c})}
                />
                <SettingRow
                  title="Exigir ingreso de efectivo final"
                  description="El cajero deberá registrar cuánto efectivo hay en caja antes de cerrarla."
                  checked={settings.require_ending_cash}
                  onChange={(c) => setSettings({...settings, require_ending_cash: c})}
                />
              </div>
            </section>

            <section className="border-t border-gray-100 pt-6">
              <h4 className="text-sm font-semibold text-gray-900">Impresión</h4>
              <div className="mt-2">
                <SettingRow
                  title="Impresión de reporte Z"
                  description="Imprimir automáticamente un resumen de las ventas del día al cerrar la caja."
                  checked={settings.auto_print_z_report}
                  onChange={(c) => setSettings({...settings, auto_print_z_report: c})}
                />
              </div>
            </section>
          </div>
        )}

        </div>
      </div>
    </div>
  );
};

export default ShiftsSettingsView;
