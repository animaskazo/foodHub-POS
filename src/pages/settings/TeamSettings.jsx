import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { User, Copy, KeyRound, Plus } from 'lucide-react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { getFirstOrganizationId, getStaff, invokeStaffAction } from '@/services/organizationService';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import ConfirmModal from '@/components/ui/ConfirmModal';
import {
  SettingsPage, SettingsCard, SettingsBlock, SettingsField, SettingsInput, SettingsStatus, SettingsLoading, SettingsSegmented,
} from '@/components/settings/SettingsPrimitives';

const ROLE_LABELS = { owner: 'Dueño', admin: 'Administrador', manager: 'Encargado', cashier: 'Vendedor', driver: 'Repartidor' };
// Roles que se pueden crear desde aquí (create-staff acepta cashier o driver).
const NEW_ROLES = [{ value: 'cashier', label: 'Vendedor' }, { value: 'driver', label: 'Repartidor' }];

export default function TeamSettings() {
  useDocumentTitle('Equipo · Configuración');
  const [loading, setLoading] = useState(true);
  const [orgId, setOrgId] = useState(null);
  const [staff, setStaff] = useState([]);
  const [busy, setBusy] = useState(null); // 'create' | member.id | null
  const [showInvite, setShowInvite] = useState(false);
  const [newMember, setNewMember] = useState({ name: '', email: '', role: 'cashier' });
  const [createdPin, setCreatedPin] = useState(null);
  const [confirmReset, setConfirmReset] = useState(null);

  const reloadStaff = async (id = orgId) => {
    if (!id) return;
    setStaff(await getStaff(id));
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const id = await getFirstOrganizationId();
        if (cancelled || !id) return;
        setOrgId(id);
        const list = await getStaff(id);
        if (!cancelled) setStaff(list);
      } catch (error) {
        console.error(error);
        toast.error('No se pudo cargar el equipo');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const handleCreate = async () => {
    const email = newMember.email.trim();
    if (!orgId || !email) return;
    setBusy('create');
    setCreatedPin(null);
    try {
      const data = await invokeStaffAction({ action: 'create', email, full_name: newMember.name.trim(), organization_id: orgId, role: newMember.role });
      setCreatedPin({ email, pin: data.pin });
      const created = NEW_ROLES.find((r) => r.value === newMember.role)?.label || 'Vendedor';
      setNewMember({ name: '', email: '', role: 'cashier' });
      setShowInvite(false);
      await reloadStaff();
      toast.success(`${created} creado`);
    } catch (e) {
      console.error(e);
      toast.error(e.message || 'No se pudo crear el vendedor');
    } finally {
      setBusy(null);
    }
  };

  const handleResetPin = async (member) => {
    setBusy(member.id);
    try {
      const data = await invokeStaffAction({ action: 'reset-pin', user_id: member.id });
      setCreatedPin({ email: null, name: member.full_name, pin: data.pin });
      setConfirmReset(null);
      toast.success('Nuevo PIN generado');
    } catch (e) {
      console.error(e);
      toast.error(e.message || 'No se pudo generar el PIN');
    } finally {
      setBusy(null);
    }
  };

  // Switch de acceso: se guarda al instante y confirma con un aviso.
  const handleToggleActive = async (member) => {
    const nextActive = member.is_active === false;
    setBusy(member.id);
    setStaff((list) => list.map((m) => (m.id === member.id ? { ...m, is_active: nextActive } : m)));
    try {
      await invokeStaffAction({ action: 'set-active', user_id: member.id, is_active: nextActive });
      await reloadStaff();
      toast.success(nextActive ? 'Acceso activado' : 'Acceso desactivado', { id: 'settings-instant-save', duration: 1800 });
    } catch (e) {
      console.error(e);
      setStaff((list) => list.map((m) => (m.id === member.id ? { ...m, is_active: !nextActive } : m)));
      toast.error(e.message || 'No se pudo actualizar');
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <SettingsLoading />;

  const pinOwner = createdPin?.email || createdPin?.name;

  return (
    <SettingsPage
      title="Equipo"
      description="Personas con acceso al POS de tu negocio."
      actions={!showInvite && (
        <Button size="sm" onClick={() => { setShowInvite(true); setCreatedPin(null); }}>
          <Plus aria-hidden="true" />
          Invitar miembro
        </Button>
      )}
    >
      {createdPin && (
        <SettingsStatus
          tone="warning"
          title={`PIN de un solo uso${pinOwner ? ` para ${pinOwner}` : ''}`}
          action={(
            <Button variant="outline" size="sm" onClick={() => { navigator.clipboard.writeText(createdPin.pin); toast.success('PIN copiado'); }}>
              <Copy aria-hidden="true" />
              Copiar
            </Button>
          )}
        >
          <span className="block text-2xl font-black tracking-[0.3em] text-gray-900">{createdPin.pin}</span>
          Entrégalo ahora: no se volverá a mostrar. Deberá cambiarlo al ingresar.
        </SettingsStatus>
      )}

      {showInvite && (
        <SettingsCard title={newMember.role === 'driver' ? 'Nuevo repartidor' : 'Nuevo vendedor'}
          description={newMember.role === 'driver'
            ? 'Se crea con un PIN de un solo uso. En la app móvil solo verá los pedidos de delivery propio para tomarlos y entregarlos con foto.'
            : 'Se crea con un PIN de un solo uso para su primer ingreso.'}>
          <SettingsSegmented label="Rol" options={NEW_ROLES} value={newMember.role}
            onChange={(role) => setNewMember({ ...newMember, role })} className="sm:max-w-xs" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SettingsField label="Nombre" htmlFor="member-name">
              <SettingsInput id="member-name" value={newMember.name} placeholder="Ej: María"
                onChange={(e) => setNewMember({ ...newMember, name: e.target.value })} />
            </SettingsField>
            <SettingsField label="Correo" htmlFor="member-email">
              <SettingsInput id="member-email" type="email" value={newMember.email} placeholder="Ej: maria@local.cl"
                onChange={(e) => setNewMember({ ...newMember, email: e.target.value })} />
            </SettingsField>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" size="sm" onClick={() => setShowInvite(false)}>Cancelar</Button>
            <Button size="sm" onClick={handleCreate} disabled={!newMember.email.trim()} loading={busy === 'create'} loadingText="Creando…">
              Crear y generar PIN
            </Button>
          </div>
        </SettingsCard>
      )}

      <SettingsCard title="Miembros" description="Resetea el PIN de un vendedor o desactiva su acceso. El acceso se guarda al instante.">
        {staff.length === 0 ? (
          <div className="py-10 text-center text-sm text-gray-500">
            <User className="mx-auto mb-2 size-6" aria-hidden="true" />
            Todavía no hay miembros en tu equipo.
          </div>
        ) : (
          <SettingsBlock first>
            <div className="divide-y divide-gray-100">
              {staff.map((member) => {
                const active = member.is_active !== false;
                const isAdmin = ['owner', 'admin'].includes(member.role);
                return (
                  <div key={member.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-4">
                      <User className="size-5 shrink-0" aria-hidden="true" />
                      <div className={`min-w-0 ${active ? '' : 'opacity-60'}`}>
                        <p className="truncate text-sm font-medium text-gray-900">{member.full_name}</p>
                        <p className="text-xs text-gray-500">{ROLE_LABELS[member.role] || 'Staff'} · {active ? 'Activo' : 'Inactivo'}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 pl-9 sm:shrink-0 sm:pl-0">
                      {!isAdmin && (
                        <Button variant="outline" size="sm" disabled={busy === member.id}
                          onClick={() => { setCreatedPin(null); setConfirmReset(member); }}>
                          <KeyRound aria-hidden="true" />
                          Resetear PIN
                        </Button>
                      )}
                      <Switch
                        aria-label={`Acceso de ${member.full_name}`}
                        checked={active}
                        disabled={busy === member.id}
                        onCheckedChange={() => handleToggleActive(member)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </SettingsBlock>
        )}
      </SettingsCard>

      <ConfirmModal
        isOpen={!!confirmReset}
        onClose={() => setConfirmReset(null)}
        onConfirm={() => confirmReset && handleResetPin(confirmReset)}
        icon={KeyRound}
        title="¿Resetear PIN?"
        description={`Se generará un PIN nuevo de un solo uso para ${confirmReset?.full_name || 'este miembro'} y deberá cambiarlo al ingresar.`}
        confirmLabel="Resetear PIN"
        loading={!!confirmReset && busy === confirmReset.id}
      />
    </SettingsPage>
  );
}
