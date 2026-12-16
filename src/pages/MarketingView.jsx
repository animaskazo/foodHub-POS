import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Copy, Mail, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/AuthContext';
import PageHeader from '@/components/ui/PageHeader';
import Modal from '@/components/ui/Modal';
import ConfirmModal from '@/components/ui/ConfirmModal';
import { Button } from '@/components/ui/button';
import { ActionDropdown } from '@/components/ui/ActionDropdown';
import { SectionLoader } from '@/components/ui/Spinner';
import { cn } from '@/lib/utils';
import {
  createCampaign, deleteCampaign, duplicateCampaign, getAudienceCustomers, getCampaign, getEmailBrand,
  isMarketingNotEnabled, listCampaigns,
} from '@/services/marketingService';
import { CAMPAIGN_STATUS, CAMPAIGN_TEMPLATES, splitAudience } from '@/utils/marketing';

const dateFormat = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', year: 'numeric' });

function StatusBadge({ status }) {
  const meta = CAMPAIGN_STATUS[status] || CAMPAIGN_STATUS.draft;
  return <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold', meta.className)}>{meta.label}</span>;
}

function campaignDetail(campaign) {
  if (campaign.status === 'draft') return `Editada el ${dateFormat.format(new Date(campaign.updated_at))}`;
  const date = campaign.sent_at ? dateFormat.format(new Date(campaign.sent_at)) : null;
  const reach = `${campaign.sent_count} de ${campaign.recipient_count} enviados`;
  return date ? `${reach} · ${date}` : reach;
}

function TemplatePicker({ onClose, onPick, creating }) {
  return (
    <Modal isOpen onClose={onClose} title="Nueva campaña" maxWidth="max-w-2xl" fullScreenOnMobile>
      <div className="p-6">
        <p className="mb-4 text-sm text-gray-500">Elige un punto de partida. Podrás cambiar todo el contenido después.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          {CAMPAIGN_TEMPLATES.map((template) => (
            <button key={template.id} type="button" disabled={Boolean(creating)} onClick={() => onPick(template)}
              className="flex min-h-36 flex-col items-start rounded-2xl border border-gray-200 p-4 text-left transition-colors hover:border-gray-900 focus-visible:outline-2 focus-visible:outline-black disabled:opacity-60">
              <span className="font-semibold text-gray-900">{template.name}</span>
              <span className="mt-1 text-sm text-gray-500">{template.description}</span>
              <span className="mt-auto pt-4 text-sm font-semibold text-gray-900">
                {creating === template.id ? 'Creando…' : 'Usar'}
              </span>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

export default function MarketingView() {
  const { organization } = useAuth();
  const navigate = useNavigate();
  const [campaigns, setCampaigns] = useState(null);
  const [audience, setAudience] = useState(null);
  const [error, setError] = useState('');
  const [notEnabled, setNotEnabled] = useState(false);
  const [picking, setPicking] = useState(false);
  const [creating, setCreating] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const orgId = organization?.id;

  const load = useCallback(async () => {
    if (!orgId) return;
    setError('');
    try {
      const [rows, customers] = await Promise.all([listCampaigns(orgId), getAudienceCustomers(orgId)]);
      setCampaigns(rows);
      setAudience(splitAudience(customers));
    } catch (loadError) {
      console.error(loadError);
      if (isMarketingNotEnabled(loadError)) setNotEnabled(true);
      else setError('No se pudieron cargar las campañas. Recarga la página para intentar de nuevo.');
      setCampaigns([]);
    }
  }, [orgId]);

  useEffect(() => { load(); }, [load]);

  const handlePick = async (template) => {
    setCreating(template.id);
    try {
      const brand = await getEmailBrand(orgId);
      const id = await createCampaign(orgId, {
        name: template.id === 'blank' ? 'Campaña sin título' : template.name,
        subject: template.subject,
        preheader: template.preheader,
        content: template.content(brand.storeUrl),
      });
      navigate(`/marketing/${id}`);
    } catch (createError) {
      console.error(createError);
      toast.error('No se pudo crear la campaña.');
      setCreating(null);
    }
  };

  const handleDuplicate = async (row) => {
    try {
      const campaign = await getCampaign(row.id);
      const id = await duplicateCampaign(campaign);
      toast.success('Campaña duplicada');
      navigate(`/marketing/${id}`);
    } catch (duplicateError) {
      console.error(duplicateError);
      toast.error('No se pudo duplicar la campaña.');
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await deleteCampaign(toDelete.id);
      setCampaigns((rows) => rows.filter((row) => row.id !== toDelete.id));
      toast.success('Borrador eliminado');
      setToDelete(null);
    } catch (deleteError) {
      console.error(deleteError);
      toast.error('No se pudo eliminar el borrador.');
    } finally {
      setDeleting(false);
    }
  };

  const newButton = (
    <Button onClick={() => setPicking(true)} disabled={notEnabled || !campaigns}>
      <Plus className="size-4" aria-hidden="true" /> Nueva campaña
    </Button>
  );

  return (
    <div className="min-h-full bg-gray-50 p-6 md:p-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <PageHeader title="Email marketing" subtitle="Escribe correos con tus promociones y envíalos a tus clientes." actions={newButton} />

        {!campaigns && <SectionLoader size="lg" className="min-h-[40vh]" label="Cargando campañas…" />}

        {notEnabled && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
            <p className="font-semibold">Email marketing aún no está disponible en tu cuenta.</p>
            <p className="mt-1">Estamos terminando de activarlo. Vuelve a intentarlo más tarde.</p>
          </div>
        )}

        {error && <div className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm font-medium text-red-700">{error}</div>}

        {campaigns && audience && (
          <dl className="grid grid-cols-3 divide-x divide-gray-200 rounded-2xl border border-gray-200 bg-white">
            {[
              ['Clientes con correo', audience.reachable.length],
              ['Sin correo', audience.withoutEmail],
              ['Dados de baja', audience.unsubscribed],
            ].map(([label, value]) => (
              <div key={label} className="px-4 py-4 sm:px-6">
                <dt className="text-xs text-gray-500 sm:text-sm">{label}</dt>
                <dd className="mt-1 text-2xl font-bold tabular-nums text-gray-900">{value}</dd>
              </div>
            ))}
          </dl>
        )}

        {campaigns && !notEnabled && !error && (
          campaigns.length ? (
            <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white">
              {campaigns.map((campaign) => (
                <li key={campaign.id} className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50 sm:px-5">
                  <Link to={`/marketing/${campaign.id}`} className="min-w-0 flex-1 rounded-lg py-1 focus-visible:outline-2 focus-visible:outline-black">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold text-gray-900">{campaign.name}</span>
                      <StatusBadge status={campaign.status} />
                    </span>
                    <span className="mt-0.5 block truncate text-sm text-gray-500">{campaign.subject || 'Sin asunto'}</span>
                    <span className="mt-0.5 block text-xs text-gray-400">{campaignDetail(campaign)}</span>
                  </Link>
                  <ActionDropdown label={`Acciones de ${campaign.name}`} iconOnly actions={[
                    { label: 'Duplicar', icon: <Copy />, onClick: () => handleDuplicate(campaign) },
                    ...(campaign.status === 'draft' ? [{ label: 'Eliminar borrador', icon: <Trash2 />, destructive: true, onClick: () => setToDelete(campaign) }] : []),
                  ]}>
                    <MoreHorizontal className="size-4" aria-hidden="true" />
                  </ActionDropdown>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-6 py-14 text-center">
              <Mail className="mx-auto size-8 text-gray-900" aria-hidden="true" />
              <h2 className="mt-4 text-lg font-semibold text-gray-900">Crea tu primera campaña</h2>
              <p className="mx-auto mt-1 max-w-sm text-sm text-gray-500">
                Anuncia una promoción o un producto nuevo a los {audience?.reachable.length || 0} clientes que te dejaron su correo.
              </p>
              <div className="mt-5 flex justify-center">{newButton}</div>
            </div>
          )
        )}
      </div>

      {picking && <TemplatePicker onClose={() => setPicking(false)} onPick={handlePick} creating={creating} />}
      <ConfirmModal isOpen={Boolean(toDelete)} onClose={() => setToDelete(null)} onConfirm={handleDelete} loading={deleting}
        title="¿Eliminar este borrador?" description={toDelete ? `"${toDelete.name}" se eliminará y no se puede recuperar.` : ''}
        confirmLabel="Eliminar borrador" confirmVariant="destructive-solid" icon={Trash2} />
    </div>
  );
}
