import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Film, Store, Copy, ExternalLink, Download, Globe } from 'lucide-react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { getOrganizationDetails, updateOrganizationDetails } from '@/services/organizationService';
import { uploadImage } from '@/services/storageService';
import { Button, buttonVariants } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { InlineSpinner } from '@/components/ui/Spinner';
import { SettingsOptionRow } from '@/components/ui/SettingsOptionRow';
import StoreLocationPicker from '@/components/admin/StoreLocationPicker';
import {
  SettingsPage, SettingsCard, SettingsField, SettingsInput, SettingsTextarea, SettingsSaveBar, SettingsLoading,
} from '@/components/settings/SettingsPrimitives';
import { useSettingsDraft, useInstantFields } from '@/components/settings/settingsSave';
import { useOrganizationSettings } from '@/components/settings/useOrganizationSettings';

const EMPTY = {
  name: '', slug: '', description: '', logo_url: '', cover_url: '', cover_is_video: false,
  phone: '', email: '', address: '', store_lat: null, store_lng: null,
};

const toDraft = (org) => ({
  name: org.name || '',
  slug: org.slug || '',
  description: org.description || '',
  logo_url: org.logo_url || '',
  cover_url: org.cover_url || '',
  cover_is_video: org.cover_is_video === true,
  phone: org.phone || '',
  email: org.email || '',
  address: org.address || '',
  store_lat: org.store_lat || null,
  store_lng: org.store_lng || null,
});

const formatSlug = (value) => value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '');

const validateVideo = (file) => new Promise((resolve) => {
  if (file.size > 10 * 1024 * 1024) {
    toast.error('El video no puede pesar más de 10 MB.');
    resolve(false);
    return;
  }
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.onloadedmetadata = () => {
    URL.revokeObjectURL(url);
    if (video.duration > 15) {
      toast.error('El video no puede durar más de 15 segundos.');
      resolve(false);
      return;
    }
    resolve(true);
  };
  video.onerror = () => { URL.revokeObjectURL(url); resolve(true); };
  video.src = url;
});

const uploadLabelClass = 'inline-flex h-8 cursor-pointer items-center justify-center rounded-full border border-gray-300 bg-white px-4 text-xs font-semibold text-gray-900 transition-colors hover:bg-gray-50 focus-within:outline-2 focus-within:outline-black';

export default function GeneralSettings() {
  useDocumentTitle('General · Configuración');
  const { loading, orgId, org } = useOrganizationSettings();
  const { draft, setField, setDraft, saved, dirty, load, commit, discard } = useSettingsDraft(EMPTY);
  // order_tracking_enabled vive en el jsonb settings: se mezcla con lo que haya en el servidor.
  const persistSwitch = async (patch) => {
    if ('order_tracking_enabled' in patch) {
      const current = await getOrganizationDetails(orgId);
      const settings = current?.settings && typeof current.settings === 'object' ? current.settings : {};
      await updateOrganizationDetails(orgId, { settings: { ...settings, order_tracking_enabled: patch.order_tracking_enabled } });
      return;
    }
    await updateOrganizationDetails(orgId, patch);
  };
  const switches = useInstantFields(
    { accepts_local_payments: true, hide_cancelled_orders: false, order_tracking_enabled: false },
    persistSwitch,
  );
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(null); // 'logo' | 'cover' | null

  useEffect(() => {
    if (!org) return;
    load(toDraft(org));
    switches.reset({
      accepts_local_payments: org.accepts_local_payments !== false,
      hide_cancelled_orders: org.hide_cancelled_orders === true,
      order_tracking_enabled: org.settings?.order_tracking_enabled === true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org, load]);

  const handleUpload = async (e, type) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (type === 'logo') {
        setUploading('logo');
        const url = await uploadImage(file, 'logo');
        setField('logo_url', url);
      } else {
        const isVideo = file.type.startsWith('video/');
        if (isVideo && !(await validateVideo(file))) {
          e.target.value = '';
          return;
        }
        setUploading('cover');
        const url = await uploadImage(file, 'cover');
        setDraft((prev) => ({ ...prev, cover_url: url, cover_is_video: isVideo }));
      }
    } catch (error) {
      console.error('Error uploading:', error);
      toast.error('No se pudo subir el archivo');
    } finally {
      setUploading(null);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const next = { ...draft, slug: formatSlug(draft.slug) };
      await updateOrganizationDetails(orgId, next);
      commit(next);
      toast.success('Cambios guardados');
    } catch (error) {
      console.error(error);
      toast.error('No se pudieron guardar los cambios. Intenta nuevamente.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <SettingsLoading />;

  const storeUrl = draft.slug ? `https://${draft.slug}.foodhub.work` : null;
  const savedStoreUrl = saved.slug ? `https://${saved.slug}.foodhub.work` : null;

  const downloadQr = async () => {
    const qrApiUrl = `https://api.qrserver.com/v1/create-qr-code/?size=500x500&data=${encodeURIComponent(savedStoreUrl)}`;
    try {
      const response = await fetch(qrApiUrl);
      const blobUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `qr-${saved.slug}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(qrApiUrl, '_blank');
    }
  };

  return (
    <SettingsPage title="General" description="Identidad, contacto y ubicación de tu negocio.">
      <SettingsCard title="Identidad y marca" description="Logotipo e imagen o video de portada de tu tienda.">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-[auto_minmax(0,1fr)]">
          <SettingsField label="Logotipo">
            <div className="flex items-center gap-4">
              <div
                className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-gray-200 bg-white bg-cover bg-center"
                data-icon-placeholder={!draft.logo_url}
                style={draft.logo_url ? { backgroundImage: `url(${draft.logo_url})` } : {}}
              >
                {!draft.logo_url && <Store className="size-6" aria-hidden="true" />}
                {uploading === 'logo' && <InlineSpinner className="absolute inset-0" size="md" />}
              </div>
              <label className={uploadLabelClass}>
                {draft.logo_url ? 'Cambiar logo' : 'Subir logo'}
                <input type="file" accept="image/*" onChange={(e) => handleUpload(e, 'logo')} disabled={!!uploading} className="sr-only" />
              </label>
            </div>
          </SettingsField>

          <SettingsField label="Portada (foto o video)" hint="Videos: máx. 10 MB y 15 segundos.">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div
                className="relative flex h-20 w-full shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gray-200 bg-white bg-cover bg-center sm:w-56"
                data-icon-placeholder={!draft.cover_url}
                style={!draft.cover_is_video && draft.cover_url ? { backgroundImage: `url(${draft.cover_url})` } : {}}
              >
                {draft.cover_is_video && draft.cover_url ? (
                  <video src={draft.cover_url} autoPlay muted loop playsInline className="h-full w-full object-cover" />
                ) : !draft.cover_url ? (
                  <Film className="size-6" aria-hidden="true" />
                ) : null}
                {uploading === 'cover' && <InlineSpinner className="absolute inset-0" size="md" />}
              </div>
              <label className={uploadLabelClass}>
                {draft.cover_url ? 'Cambiar portada' : 'Subir portada'}
                <input type="file" accept="image/*,video/*" onChange={(e) => handleUpload(e, 'cover')} disabled={!!uploading} className="sr-only" />
              </label>
            </div>
          </SettingsField>
        </div>
      </SettingsCard>

      <SettingsCard title="Información principal" description="Nombre comercial, enlace de tu tienda y presentación del negocio.">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <SettingsField label="Nombre del negocio" htmlFor="org-name">
            <SettingsInput id="org-name" value={draft.name} required placeholder="Ej: Pizza Nostra"
              onChange={(e) => setField('name', e.target.value)} />
          </SettingsField>
          <SettingsField label="Enlace de la tienda" htmlFor="org-slug" hint="Solo minúsculas, números y guiones.">
            <SettingsInput id="org-slug" value={draft.slug} required placeholder="ej: pizza-nostra"
              onChange={(e) => setField('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} />
          </SettingsField>
        </div>

        {storeUrl && (
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3.5 sm:flex-row sm:items-center">
            <div className="flex min-w-0 items-center gap-2">
              <Globe className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate text-sm font-medium text-gray-900">{storeUrl}</span>
            </div>
            <div className="flex shrink-0 items-center gap-2 self-end sm:self-auto">
              <Button variant="ghost" size="sm"
                onClick={() => { navigator.clipboard.writeText(storeUrl); toast.success('Enlace copiado'); }}>
                <Copy aria-hidden="true" />
                Copiar
              </Button>
              <a href={storeUrl} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                <ExternalLink aria-hidden="true" />
                Ver tienda
              </a>
            </div>
          </div>
        )}

        <SettingsField label="Descripción corta" htmlFor="org-description">
          <SettingsTextarea id="org-description" rows={3} value={draft.description}
            placeholder="Cuéntale a tus clientes de qué se trata tu negocio…"
            onChange={(e) => setField('description', e.target.value)} />
        </SettingsField>
      </SettingsCard>

      <SettingsCard title="Contacto y ubicación" description="Teléfono, correo de contacto y punto de retiro en el mapa.">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <SettingsField label="Teléfono de contacto" htmlFor="org-phone">
            <SettingsInput id="org-phone" type="tel" value={draft.phone} placeholder="Ej: +56 9 1234 5678"
              onChange={(e) => setField('phone', e.target.value)} />
          </SettingsField>
          <SettingsField label="Correo del negocio" htmlFor="org-email">
            <SettingsInput id="org-email" type="email" value={draft.email} placeholder="contacto@tunegocio.cl"
              onChange={(e) => setField('email', e.target.value)} />
          </SettingsField>
        </div>
        <StoreLocationPicker
          address={draft.address}
          lat={draft.store_lat}
          lng={draft.store_lng}
          onChange={({ address, lat, lng }) => setDraft((prev) => ({ ...prev, address, store_lat: lat, store_lng: lng }))}
        />
      </SettingsCard>

      <SettingsCard title="Operación" description="Cobros en caja, historial y seguimiento de pedidos. Se guardan al instante.">
        <div className="divide-y divide-gray-100">
          <SettingsOptionRow
            className="pb-4"
            title="Pago en caja"
            description="Tus clientes pueden pagar con efectivo o tarjeta al retirar o recibir su pedido."
            control={(labelProps) => <Switch {...labelProps} checked={switches.values.accepts_local_payments} onCheckedChange={(checked) => switches.toggle('accepts_local_payments', checked)} />}
          />
          <SettingsOptionRow
            className="py-4"
            title="Ocultar pedidos cancelados"
            description="Oculta los pedidos cancelados del registro diario y del historial de ventas."
            control={(labelProps) => <Switch {...labelProps} checked={switches.values.hide_cancelled_orders} onCheckedChange={(checked) => switches.toggle('hide_cancelled_orders', checked)} />}
          />
          <SettingsOptionRow
            className="pt-4"
            title="Seguimiento del pedido"
            description="Esta opción habilita en la tienda online un modal para que los clientes puedan ver el estado de su pedido."
            control={(labelProps) => <Switch {...labelProps} checked={switches.values.order_tracking_enabled} onCheckedChange={(checked) => switches.toggle('order_tracking_enabled', checked)} />}
          />
        </div>
      </SettingsCard>

      {savedStoreUrl && (
        <SettingsCard title="Código QR del menú" description="Descárgalo e imprímelo para mesas o vitrina.">
          <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(savedStoreUrl)}`}
                alt="Código QR de la tienda"
                className="size-20 shrink-0 rounded-xl border border-gray-200 bg-white object-contain p-1.5"
              />
              <p className="max-w-xs text-sm text-gray-500">Tus clientes lo escanean con el celular para ver la carta y hacer pedidos.</p>
            </div>
            <Button variant="outline" size="sm" className="w-full shrink-0 sm:w-auto" onClick={downloadQr}>
              <Download aria-hidden="true" />
              Descargar QR (PNG)
            </Button>
          </div>
        </SettingsCard>
      )}

      <SettingsSaveBar
        dirty={dirty}
        saving={saving}
        onSave={handleSave}
        onDiscard={discard}
        saveDisabled={!draft.name.trim() || !draft.slug.trim() || !!uploading}
      />
    </SettingsPage>
  );
}
