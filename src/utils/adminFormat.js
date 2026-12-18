// Formatos compartidos del panel de superadministrador.

export const number = (value) => (Number(value) || 0).toLocaleString('es-CL');
export const percent = (value) => (value == null ? '—' : `${(value * 100).toLocaleString('es-CL', { maximumFractionDigits: 1 })}%`);
export const dateTime = (iso) => (iso
  ? new Date(iso).toLocaleString('es-CL', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : '—');
export const duration = (from, to) => {
  if (!from || !to) return null;
  const seconds = Math.max(0, Math.round((new Date(to) - new Date(from)) / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

export function downloadCsv(filename, csv) {
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export const slugifyFilename = (value) => String(value || 'archivo').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^\w-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase();
