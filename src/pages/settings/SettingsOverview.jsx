import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useAuth } from '@/components/AuthContext';
import { SettingsPage, SettingsLoading } from '@/components/settings/SettingsPrimitives';
import { useOrganizationSettings } from '@/components/settings/useOrganizationSettings';
import { visibleSettingsGroups } from '@/components/settings/settingsNav';

const toneClass = {
  success: 'bg-emerald-50 text-emerald-700',
  warning: 'bg-amber-50 text-amber-800',
  neutral: 'bg-gray-100 text-gray-600',
};

// Estado resumido de las secciones que ya tienen datos en la organización.
function statusFor(key, org) {
  if (!org) return null;
  if (key === 'hours') {
    return org.force_closed
      ? { tone: 'warning', label: 'Cerrada temporalmente' }
      : { tone: 'success', label: 'Tienda abierta' };
  }
  if (key === 'payments') {
    const active = [org.accepts_online_payments !== false && 'Klap', org.flow_payments_enabled && 'Flow'].filter(Boolean);
    return active.length
      ? { tone: 'success', label: `${active.join(' y ')} ${active.length > 1 ? 'activos' : 'activo'}` }
      : { tone: 'neutral', label: 'Sin pago online' };
  }
  if (key === 'delivery') {
    const modes = Array.isArray(org.delivery_modes) ? org.delivery_modes : (org.delivery_enabled ? [org.delivery_mode || 'own'] : []);
    const labels = [modes.includes('own') && 'Propio', modes.includes('uber_direct') && 'Uber Direct'].filter(Boolean);
    return labels.length ? { tone: 'success', label: labels.join(' y ') } : { tone: 'neutral', label: 'Solo retiro' };
  }
  if (key === 'general' && (!org.address || !org.phone)) {
    return { tone: 'warning', label: 'Faltan datos de contacto' };
  }
  return null;
}

export default function SettingsOverview() {
  useDocumentTitle('Configuración');
  const { role, organization } = useAuth();
  const { loading, org } = useOrganizationSettings();
  const groups = visibleSettingsGroups({ role, organization });

  if (loading) return <SettingsLoading />;

  return (
    <SettingsPage title="Configuración" description="Ajusta cómo funciona tu negocio, tu tienda online y tus canales de venta.">
      {groups.map((group) => (
        <section key={group.key} aria-labelledby={`settings-group-${group.key}`}>
          <h2 id={`settings-group-${group.key}`} className="mb-3 text-lg font-semibold text-gray-900">{group.label}</h2>
          <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
            {group.items.map((item) => {
              const Icon = item.icon;
              const status = statusFor(item.key, org);
              return (
                <li key={item.key}>
                  <Link
                    to={item.to}
                    className="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-black sm:px-6"
                  >
                    <Icon className="size-5 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-gray-900">{item.label}</span>
                      <span className="mt-0.5 block text-xs text-gray-500">{item.description}</span>
                      {status && (
                        <span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-xs font-medium sm:hidden ${toneClass[status.tone]}`}>
                          {status.label}
                        </span>
                      )}
                    </span>
                    {status && (
                      <span className={`hidden shrink-0 rounded-full px-2.5 py-1 text-xs font-medium sm:inline-flex ${toneClass[status.tone]}`}>
                        {status.label}
                      </span>
                    )}
                    <ChevronRight className="size-4 shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </SettingsPage>
  );
}
