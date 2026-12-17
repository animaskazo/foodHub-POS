import { useEffect, useState } from 'react';
import Cropper from 'react-easy-crop';
import { Minus, Plus } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/IconButton';
import { cn } from '@/lib/utils';
import { CROP_ASPECTS, cropToFile } from './imageCrop';

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

// Recortar una foto y elegir su proporción antes de insertarla (o al editarla).
// onConfirm(file, aspectKey) recibe el recorte listo para subir.
export default function ImageCropDialog({ src, fileName, initialAspect = 'original', editing = false, onClose, onConfirm }) {
  const [aspectKey, setAspectKey] = useState(CROP_ASPECTS.some((item) => item.key === initialAspect) ? initialAspect : 'original');
  const [naturalAspect, setNaturalAspect] = useState(4 / 3);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  // El Modal entra con una animación de escala (300 ms). Si el recortador mide la imagen
  // durante la animación, el marco queda más chico que la foto: se monta cuando termina.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 320);
    // Seguro para equipos lentos: el recortador vuelve a medir con el evento resize.
    const remeasure = setTimeout(() => window.dispatchEvent(new Event('resize')), 700);
    return () => { clearTimeout(timer); clearTimeout(remeasure); };
  }, []);
  const aspect = CROP_ASPECTS.find((item) => item.key === aspectKey)?.value || naturalAspect;

  const chooseAspect = (key) => {
    setAspectKey(key);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
  };

  const confirm = async () => {
    if (!area) return;
    setSaving(true);
    let file;
    try {
      file = await cropToFile(src, area, fileName);
    } catch (error) {
      console.error(error);
      setLoadError(true);
      setSaving(false);
      return;
    }
    // Si falla la subida, el editor avisa y el diálogo queda abierto para reintentar.
    try {
      await onConfirm(file, aspectKey);
    } catch {
      setSaving(false);
    }
  };

  const changeZoom = (value) => setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(value.toFixed(2)))));

  return (
    <Modal isOpen onClose={saving ? undefined : onClose} title={editing ? 'Recortar imagen' : 'Insertar imagen'} maxWidth="max-w-2xl" fullScreenOnMobile
      footer={(
        <div className="flex flex-col-reverse gap-2 px-6 py-4 sm:flex-row sm:items-center sm:justify-end">
          <Button variant="outline" className="w-full sm:w-auto" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button className="w-full sm:w-auto" onClick={confirm} disabled={!area || loadError} loading={saving} loadingText="Subiendo imagen…">
            {editing ? 'Guardar recorte' : 'Insertar imagen'}
          </Button>
        </div>
      )}>
      <div className="space-y-4 p-6">
        <div className="relative h-[min(42vh,340px)] overflow-hidden rounded-2xl bg-gray-900">
          {loadError ? (
            <p className="flex h-full items-center justify-center px-6 text-center text-sm text-white">
              No se pudo abrir la imagen para recortarla. Cierra y vuelve a intentarlo.
            </p>
          ) : ready && (
            <Cropper
              image={src}
              crop={crop}
              zoom={zoom}
              minZoom={MIN_ZOOM}
              maxZoom={MAX_ZOOM}
              aspect={aspect}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_, pixels) => setArea(pixels)}
              onMediaLoaded={({ naturalWidth, naturalHeight }) => setNaturalAspect(naturalWidth / naturalHeight)}
              mediaProps={{ crossOrigin: src.startsWith('blob:') ? undefined : 'anonymous', onError: () => setLoadError(true) }}
              objectFit="contain"
              showGrid
              restrictPosition
            />
          )}
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-gray-900">Proporción</legend>
          <div className="flex flex-wrap gap-2">
            {CROP_ASPECTS.map((option) => (
              <label key={option.key}
                className={cn('flex min-h-9 cursor-pointer items-center rounded-full border px-3.5 text-sm font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-black',
                  aspectKey === option.key ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 text-gray-700 hover:border-gray-300')}>
                <input type="radio" name="crop-aspect" value={option.key} checked={aspectKey === option.key} onChange={() => chooseAspect(option.key)} className="sr-only" />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex items-center gap-2">
          <IconButton label="Alejar" onClick={() => changeZoom(zoom - 0.2)} disabled={zoom <= MIN_ZOOM}><Minus aria-hidden="true" /></IconButton>
          <label htmlFor="crop-zoom" className="sr-only">Zoom</label>
          <input id="crop-zoom" type="range" min={MIN_ZOOM} max={MAX_ZOOM} step={0.01} value={zoom}
            onChange={(event) => changeZoom(Number(event.target.value))} className="flex-1 accent-black" />
          <IconButton label="Acercar" onClick={() => changeZoom(zoom + 0.2)} disabled={zoom >= MAX_ZOOM}><Plus aria-hidden="true" /></IconButton>
        </div>
        <p className="text-xs text-gray-500">Arrastra la imagen para elegir qué parte se ve.</p>
      </div>
    </Modal>
  );
}
