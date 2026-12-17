// Recorte de imágenes para los correos, en el navegador.

export const CROP_ASPECTS = [
  { key: 'original', label: 'Original' },
  { key: '16:9', label: '16:9', value: 16 / 9 },
  { key: '4:3', label: '4:3', value: 4 / 3 },
  { key: '1:1', label: 'Cuadrada', value: 1 },
  { key: '4:5', label: 'Vertical', value: 4 / 5 },
];

const MAX_WIDTH = 1200;

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new window.Image();
    // Las fotos ya subidas vienen de Supabase Storage (permite CORS): sin esto el canvas queda bloqueado.
    if (!src.startsWith('blob:') && !src.startsWith('data:')) image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('No se pudo cargar la imagen.'));
    image.src = src;
  });
}

// Recorta el área (en píxeles de la imagen original) y la devuelve como JPG de 1200 px de ancho como máximo.
export async function cropToFile(src, area, name = 'imagen') {
  const image = await loadImage(src);
  const scale = Math.min(1, MAX_WIDTH / area.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(area.width * scale));
  canvas.height = Math.max(1, Math.round(area.height * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve, reject) => canvas.toBlob(
    (result) => (result ? resolve(result) : reject(new Error('No se pudo recortar la imagen.'))), 'image/jpeg', 0.88,
  ));
  return new File([blob], `${name.replace(/\.[^.]+$/, '') || 'imagen'}-recorte.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
}
