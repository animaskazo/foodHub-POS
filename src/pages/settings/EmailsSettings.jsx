import React from 'react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useAuth } from '@/components/AuthContext';
import EmailSettingsSection from '@/components/admin/EmailSettingsSection';
import { SettingsPage, SettingsLoading, SettingsStatus } from '@/components/settings/SettingsPrimitives';
import { useOrganizationSettings } from '@/components/settings/useOrganizationSettings';
import { CLIENT_SETTINGS_ROLES } from '@/components/settings/settingsNav';

export default function EmailsSettings() {
  useDocumentTitle('Correos · Configuración');
  const { role } = useAuth();
  const { loading, orgId } = useOrganizationSettings();
  const canEdit = CLIENT_SETTINGS_ROLES.includes(role);

  if (loading) return <SettingsLoading />;

  return (
    <SettingsPage title="Correos" description="Decide qué correos se envían con cada venta y a quién te llegan los avisos.">
      {canEdit
        ? <EmailSettingsSection organizationId={orgId} canEdit={canEdit} />
        : <SettingsStatus tone="info" title="Sin permiso">Solo el dueño, un administrador o un encargado puede cambiar los correos.</SettingsStatus>}
    </SettingsPage>
  );
}
