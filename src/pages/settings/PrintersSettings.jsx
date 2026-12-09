import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Printer, Download, RefreshCw } from 'lucide-react';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { updateOrganizationDetails } from '@/services/organizationService';
import { getPrinters } from '@/services/printerService';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { SettingsOptionRow } from '@/components/ui/SettingsOptionRow';
import {
  SettingsPage, SettingsCard, SettingsBlock, SettingsField, SettingsTextarea, SettingsSelect, SettingsStatus,
  SettingsSaveBar, SettingsLoading,
} from '@/components/settings/SettingsPrimitives';
import { saveInstantly, useSettingsDraft } from '@/components/settings/settingsSave';
import { useOrganizationSettings } from '@/components/settings/useOrganizationSettings';

const PRINT_SERVER = 'http://localhost:8088';

const readSavedPrinter = () => {
  const python = localStorage.getItem('python_default_printer');
  const legacy = localStorage.getItem('pos_default_printer');
  if (!python && legacy) localStorage.setItem('python_default_printer', legacy);
  return python || legacy || '';
};

const linkClass = 'inline-flex items-center gap-2 text-sm font-semibold underline underline-offset-4 hover:no-underline';

export default function PrintersSettings() {
  useDocumentTitle('Impresoras · Configuración');
  const { loading, orgId, org } = useOrganizationSettings();
  const { draft, setField, dirty, load, commit, discard } = useSettingsDraft({ ticketExtraMessage: '' });
  const [saving, setSaving] = useState(false);

  // Preferencias de este equipo (localStorage).
  const [printers, setPrinters] = useState([]);
  const [serverStatus, setServerStatus] = useState('checking');
  const [selectedPrinter, setSelectedPrinter] = useState(readSavedPrinter);
  const [autoPrint, setAutoPrint] = useState(() => localStorage.getItem('pos_auto_print_enabled') === 'true');

  const fetchPrinters = useCallback(async () => {
    try {
      setPrinters(await getPrinters());
    } catch (error) {
      console.error('Error loading printers:', error);
    }
    try {
      const res = await fetch(`${PRINT_SERVER}/health`);
      setServerStatus(res.ok ? 'connected' : 'disconnected');
    } catch {
      setServerStatus('disconnected');
    }
  }, []);

  useEffect(() => { fetchPrinters(); }, [fetchPrinters]);

  useEffect(() => {
    if (org) load({ ticketExtraMessage: org.ticket_extra_message || '' });
  }, [org, load]);

  const handleReconnect = async () => {
    setServerStatus('checking');
    await fetchPrinters();
  };

  const handleAutoPrint = (checked) => {
    setAutoPrint(checked);
    saveInstantly(() => localStorage.setItem('pos_auto_print_enabled', String(checked)),
      { successMessage: 'Cambio guardado en este equipo' });
  };

  const handlePrinterSelect = (e) => {
    const printer = e.target.value;
    setSelectedPrinter(printer);
    saveInstantly(() => {
      if (printer) {
        localStorage.setItem('python_default_printer', printer);
        localStorage.setItem('pos_default_printer', printer);
      } else {
        localStorage.removeItem('python_default_printer');
        localStorage.removeItem('pos_default_printer');
      }
    }, { successMessage: 'Impresora guardada en este equipo' });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateOrganizationDetails(orgId, { ticket_extra_message: draft.ticketExtraMessage.trim() || null });
      commit();
      toast.success('Cambios guardados');
    } catch (error) {
      console.error('Error saving ticket message:', error);
      toast.error('No se pudo guardar el mensaje. Intenta nuevamente.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <SettingsLoading />;

  const message = draft.ticketExtraMessage;

  return (
    <SettingsPage title="Impresoras" description="Conecta la impresora de tickets y personaliza el voucher.">
      <SettingsCard title="Impresora de tickets" description="Esta configuración se guarda solo en este equipo.">
        {serverStatus === 'checking' ? (
          <SettingsStatus tone="info" title="Verificando el servidor de impresión…">{PRINT_SERVER}</SettingsStatus>
        ) : serverStatus === 'connected' ? (
          <SettingsStatus tone="success" title="Servidor de impresión conectado">{PRINT_SERVER}</SettingsStatus>
        ) : (
          <SettingsStatus
            tone="error"
            title="Servidor de impresión desconectado"
            action={<Button variant="outline" size="sm" onClick={handleReconnect}><RefreshCw aria-hidden="true" />Reintentar</Button>}
          >
            Abre FoodHubPrint en este equipo. Revisa la guía de instalación más abajo.
          </SettingsStatus>
        )}

        {serverStatus === 'connected' && (
          <SettingsField
            label="Impresora térmica"
            htmlFor="printer-select"
            action={<Button variant="link" size="sm" onClick={fetchPrinters}>Buscar impresoras</Button>}
          >
            {printers.length > 0 ? (
              <SettingsSelect id="printer-select" value={selectedPrinter} onChange={handlePrinterSelect}>
                <option value="">Impresión normal (ventana del navegador)</option>
                {selectedPrinter && !printers.includes(selectedPrinter) && (
                  <option value={selectedPrinter}>{selectedPrinter} (guardada)</option>
                )}
                {printers.map((p) => <option key={p} value={p}>{p}</option>)}
              </SettingsSelect>
            ) : (
              <p className="text-sm text-gray-500">No se encontraron impresoras conectadas. Usa <strong>Buscar impresoras</strong>.</p>
            )}
          </SettingsField>
        )}

        <SettingsOptionRow
          className="border-t border-gray-100 pt-6"
          title="Impresión automática"
          description="Imprime los pedidos apenas llegan en la impresora seleccionada."
          icon={Printer}
          control={(labelProps) => <Switch {...labelProps} checked={autoPrint} onCheckedChange={handleAutoPrint} />}
        />
      </SettingsCard>

      <SettingsCard
        title="Mensaje personalizado"
        description="Después del voucher sale un segundo ticket con este mensaje. Si el pedido tiene nombre de cliente, se agrega un saludo. Déjalo vacío para imprimir solo el voucher."
      >
        <SettingsField hint={`${message.length}/500`}>
          <SettingsTextarea
            aria-label="Mensaje personalizado"
            value={message}
            onChange={(e) => setField('ticketExtraMessage', e.target.value.slice(0, 500))}
            rows={4}
            placeholder="Ej: Presenta este ticket en tu próxima visita y obtén un 10% de descuento."
          />
        </SettingsField>
        {message.trim() && (
          <div className="mx-auto max-w-[280px] rounded-xl border border-dashed border-gray-300 p-4 text-center">
            <p className="mb-2 text-xs font-medium text-gray-500">Vista previa del 2º ticket</p>
            <p className="text-sm font-bold">Hola Cliente,</p>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm">{message.trim()}</p>
            <p className="mt-3 text-sm font-bold">¡Gracias por su visita!</p>
          </div>
        )}
      </SettingsCard>

      <SettingsCard title="Guía de instalación" description="Instala FoodHubPrint en el equipo conectado a la impresora térmica.">
        <SettingsBlock first title="Windows">
          <a href="https://github.com/animaskazo/foodHub-POS/releases/latest/download/FoodHubPrint.exe" target="_blank" rel="noreferrer" className={`mb-3 ${linkClass}`}>
            <Download className="size-4 shrink-0" aria-hidden="true" /> Descargar FoodHubPrint.exe
          </a>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-gray-700">
            <li>Conecta la impresora térmica por USB (Epson, Xprinter).</li>
            <li>Descarga <strong>FoodHubPrint.exe</strong> (un solo archivo, no necesita instalación).</li>
            <li>Ejecútalo con doble clic. Si Windows muestra un aviso: <strong>Más información → Ejecutar de todas formas</strong>.</li>
            <li>Verás el icono <strong>FH verde</strong> en la bandeja del sistema <span className="text-gray-500">(menú → Ver estado / Imprimir prueba / Salir)</span>.</li>
          </ol>
          <p className="mt-2 text-xs text-gray-500">
            ¿Ya tenías el servidor? Descarga el código <a href="https://github.com/animaskazo/foodHub-POS/raw/main/public/foodhub-printer-windows.zip" target="_blank" rel="noreferrer" className="font-semibold text-gray-900 underline underline-offset-4">foodhub-printer-windows.zip</a> para ejecutarlo desde código.
          </p>
        </SettingsBlock>
        <SettingsBlock title="Mac">
          <a href="https://github.com/animaskazo/foodHub-POS/raw/main/public/foodhub-printer-mac.zip" target="_blank" rel="noreferrer" className={`mb-3 ${linkClass}`}>
            <Download className="size-4 shrink-0" aria-hidden="true" /> Descargar foodhub-printer-mac.zip
          </a>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-gray-700">
            <li>Conecta la impresora térmica por USB.</li>
            <li>Extrae el ZIP y arrastra <strong>FoodHubPrint.app</strong> a Aplicaciones.</li>
            <li>Abre la app: verás el icono <strong>FH verde</strong> en la barra de menú.</li>
            <li>Si el sistema bloquea la app: clic derecho → Abrir → Abrir (o Ajustes → Privacidad y seguridad).</li>
          </ol>
        </SettingsBlock>
        <SettingsStatus tone="success" title="Último paso">
          Activa <strong>Impresión automática</strong>, usa <strong>Buscar impresoras</strong> y selecciona tu térmica.
        </SettingsStatus>
      </SettingsCard>

      <SettingsSaveBar dirty={dirty} saving={saving} onSave={handleSave} onDiscard={discard} />
    </SettingsPage>
  );
}
