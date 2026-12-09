import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { getFirstOrganizationId, getOrganizationDetails } from '@/services/organizationService';

// Carga la organización del usuario para las páginas de Configuración.
export function useOrganizationSettings() {
  const [state, setState] = useState({ loading: true, orgId: null, org: null });

  const load = useCallback(async () => {
    try {
      const orgId = await getFirstOrganizationId();
      const org = orgId ? await getOrganizationDetails(orgId) : null;
      setState({ loading: false, orgId, org });
    } catch (error) {
      console.error('Error loading organization settings:', error);
      toast.error('No se pudo cargar la configuración');
      setState({ loading: false, orgId: null, org: null });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return { ...state, reload: load };
}
