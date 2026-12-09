import React from 'react';
import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useAuth } from '@/components/AuthContext';
import ReviewRequestSettings from '@/components/admin/ReviewRequestSettings';
import { buttonVariants } from '@/components/ui/button';
import { SettingsPage, SettingsCard, SettingsLoading, SettingsStatus } from '@/components/settings/SettingsPrimitives';
import { useOrganizationSettings } from '@/components/settings/useOrganizationSettings';
import { CLIENT_SETTINGS_ROLES } from '@/components/settings/settingsNav';

export default function ReviewsSettings() {
  useDocumentTitle('Reseñas · Configuración');
  const { role } = useAuth();
  const { loading, orgId } = useOrganizationSettings();
  const canEdit = CLIENT_SETTINGS_ROLES.includes(role);

  if (loading) return <SettingsLoading />;

  const receivedCard = (
    <SettingsCard
      title="Reseñas recibidas"
      description="Revisa las calificaciones y comentarios de tus clientes en Reportes."
      actions={(
        <Link to="/reports?vista=resenas" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          <Star aria-hidden="true" />
          Ver reseñas
        </Link>
      )}
    />
  );

  return (
    <SettingsPage title="Reseñas" description="Pide a tus clientes que califiquen su pedido y revisa lo que opinan.">
      {canEdit ? (
        <ReviewRequestSettings organizationId={orgId} canEdit={canEdit}>
          {receivedCard}
        </ReviewRequestSettings>
      ) : (
        <>
          <SettingsStatus tone="info" title="Sin permiso">Solo el dueño, un administrador o un encargado puede cambiar las reseñas.</SettingsStatus>
          {receivedCard}
        </>
      )}
    </SettingsPage>
  );
}
