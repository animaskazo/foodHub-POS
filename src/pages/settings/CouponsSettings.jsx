import React from 'react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import CouponsSection from '@/components/admin/CouponsSection';
import { SettingsPage, SettingsCard, SettingsLoading } from '@/components/settings/SettingsPrimitives';
import { useOrganizationSettings } from '@/components/settings/useOrganizationSettings';

export default function CouponsSettings() {
  useDocumentTitle('Cupones · Configuración');
  const { loading, orgId } = useOrganizationSettings();

  if (loading) return <SettingsLoading />;

  return (
    <SettingsPage title="Cupones" description="Crea descuentos para tus clientes. Activar o desactivar un cupón se guarda al instante.">
      <SettingsCard>
        <CouponsSection orgId={orgId} />
      </SettingsCard>
    </SettingsPage>
  );
}
