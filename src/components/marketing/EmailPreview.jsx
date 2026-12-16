import { useDeferredValue, useMemo, useState } from 'react';
import { Monitor, Smartphone } from 'lucide-react';
import { cn } from '@/lib/utils';
import { renderCampaignEmail } from '../../../supabase/functions/_shared/marketing-email.js';

const DEVICES = [
  { value: 'desktop', label: 'Escritorio', icon: Monitor, width: 640 },
  { value: 'mobile', label: 'Móvil', icon: Smartphone, width: 375 },
];

// Vista previa con el mismo HTML que recibe el cliente. {{nombre}} se muestra con un nombre de ejemplo.
export default function EmailPreview({ campaign, brand, className }) {
  const [device, setDevice] = useState('desktop');
  const deferred = useDeferredValue(campaign);
  const html = useMemo(() => renderCampaignEmail({
    doc: deferred.content,
    subject: deferred.subject,
    preheader: deferred.preheader,
    brand,
    vars: { nombre: 'Camila' },
    unsubscribeUrl: brand?.storeUrl ? `${brand.storeUrl}/unsubscribe/ejemplo` : '',
  }).html, [deferred, brand]);
  const width = DEVICES.find((item) => item.value === device)?.width || 640;

  return (
    <section aria-label="Vista previa del correo" className={cn('flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white', className)}>
      <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-4 py-2.5">
        <h2 className="text-sm font-semibold text-gray-900">Vista previa</h2>
        <div role="group" aria-label="Tamaño de pantalla" className="flex gap-1 rounded-full bg-gray-100 p-1">
          {DEVICES.map(({ value, label, icon: Icon }) => (
            <button key={value} type="button" aria-pressed={device === value} aria-label={label} title={label}
              onClick={() => setDevice(value)}
              className={cn('inline-flex size-8 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-black',
                device === value ? 'bg-white text-black shadow-sm' : 'text-gray-500 hover:text-black')}>
              <Icon className="size-4" aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
      <div className="border-b border-gray-100 px-4 py-3 text-sm">
        <p className="truncate"><span className="text-gray-500">De: </span><span className="font-medium text-gray-900">{brand?.name}</span></p>
        <p className="truncate"><span className="text-gray-500">Asunto: </span><span className="font-semibold text-gray-900">{(deferred.subject || '').replaceAll('{{nombre}}', 'Camila') || 'Sin asunto'}</span></p>
        {deferred.preheader && <p className="truncate text-gray-500">{deferred.preheader.replaceAll('{{nombre}}', 'Camila')}</p>}
      </div>
      <div className="flex-1 overflow-auto bg-gray-100 p-3">
        <iframe
          title="Vista previa del correo"
          sandbox=""
          srcDoc={html}
          className="mx-auto block h-[640px] rounded-lg bg-white transition-[width] duration-200 motion-reduce:transition-none"
          style={{ width: '100%', maxWidth: width }}
        />
      </div>
    </section>
  );
}
