// COPIA de src/utils/discounts.js para las Edge Functions (Deno). No editar aquí:
// se edita en src/utils y se copia (tests/discounts-copies.test.mjs verifica que sean iguales).
// Descuentos por producto y por categoría. Fuente única de la regla en JS, idéntica en la web
// (src/utils/discounts.js) y en la app móvil (lib/discounts.js), y espejo de la función SQL
// public.discounted_unit_price (migración 20261228120000_product_category_discounts.sql).
// Si cambias algo aquí, cámbialo en los tres lugares.
//
// - Porcentaje (1–100) o monto fijo en pesos; interruptor, fechas opcionales [inicio, fin) y canales.
// - Manda el descuento del producto; si no tiene uno vigente, el de su categoría (el que más rebaja).
// - Se aplica al precio unitario con variante, sin extras. Nunca baja de $0. Pesos enteros.
// - Cupones: solo descuentan sobre las líneas sin descuento de producto/categoría.

export const DISCOUNT_CHANNELS = ['pos', 'online', 'whatsapp'];
export const DISCOUNT_CHANNEL_LABELS = { pos: 'POS', online: 'Online', whatsapp: 'WhatsApp' };

const toDate = value => (value instanceof Date ? value : value ? new Date(value) : null);

// Los editores permiten encender descuentos (el POS web y la tienda online ya los aplican).
export const DISCOUNTS_ENABLED = true;

/** Columnas de descuento para los select de products/categories. */
export const DISCOUNT_COLUMNS = 'discount_type, discount_value, discount_active, discount_starts_at, discount_ends_at, discount_channels';

/** Solo los campos de descuento de una fila (para llevarlos en el producto del catálogo). */
export function discountInfoOf(row) {
  if (!row) return null;
  const { discount_type, discount_value, discount_active, discount_starts_at, discount_ends_at, discount_channels, is_active } = row;
  return { discount_type, discount_value, discount_active, discount_starts_at, discount_ends_at, discount_channels, is_active };
}

// Los editores usan fechas de calendario (AAAA-MM-DD, hora local del negocio). Inicio = 00:00 de ese
// día; término = 00:00 del día siguiente, así «hasta el 31» incluye todo el 31.
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = n => String(n).padStart(2, '0');
const localDay = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export function dayToStart(value) {
  const m = DAY.exec(value || '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : toDate(value);
}
export function dayToEnd(value) {
  const m = DAY.exec(value || '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1) : toDate(value);
}

/** Formulario desde una fila de products/categories. */
export function discountFormOf(row) {
  const ends = toDate(row?.discount_ends_at);
  const starts = toDate(row?.discount_starts_at);
  return {
    discount_active: !!row?.discount_active,
    discount_type: row?.discount_type === 'fixed' ? 'fixed' : 'percentage',
    discount_value: Number(row?.discount_value) > 0 ? String(Math.round(Number(row.discount_value))) : '',
    discount_starts_at: starts ? localDay(starts) : '',
    discount_ends_at: ends ? localDay(new Date(ends.getTime() - 1)) : '',
    discount_channels: Array.isArray(row?.discount_channels) ? DISCOUNT_CHANNELS.filter(c => row.discount_channels.includes(c)) : [...DISCOUNT_CHANNELS],
  };
}

export function isDiscountLive(item, channel, now = new Date()) {
  if (!item || !item.discount_active) return false;
  if (item.discount_type !== 'percentage' && item.discount_type !== 'fixed') return false;
  if (!(Number(item.discount_value) > 0)) return false;
  const at = toDate(now).getTime();
  const starts = toDate(item.discount_starts_at);
  const ends = toDate(item.discount_ends_at);
  if (starts && at < starts.getTime()) return false;
  if (ends && at >= ends.getTime()) return false;
  return (item.discount_channels || []).includes(channel);
}

export function discountAmountFor(type, value, unitPrice) {
  const price = Math.round(Number(unitPrice) || 0);
  if (price <= 0) return 0;
  if (type === 'percentage') return Math.min(Math.round(price * Math.min(Number(value) || 0, 100) / 100), price);
  if (type === 'fixed') return Math.min(Math.round(Number(value) || 0), price);
  return 0;
}

/**
 * Precio unitario final.
 * @param product   { discount_* } del producto
 * @param categories [{ is_active, discount_* }] categorías del producto
 * @param unitPrice precio con variante, sin extras
 * @returns { finalUnitPrice, discountAmount, source: 'product' | 'category' | null }
 */
export function resolveDiscount({ product, categories = [], unitPrice, channel, now = new Date() }) {
  const price = Math.round(Number(unitPrice) || 0);
  let amount = 0;
  let source = null;
  if (isDiscountLive(product, channel, now)) {
    amount = discountAmountFor(product.discount_type, product.discount_value, price);
    source = 'product';
  } else {
    for (const category of categories) {
      if (category?.is_active === false || !isDiscountLive(category, channel, now)) continue;
      const candidate = discountAmountFor(category.discount_type, category.discount_value, price);
      if (candidate > amount) { amount = candidate; source = 'category'; }
    }
  }
  if (amount <= 0) source = null;
  return { finalUnitPrice: price - amount, discountAmount: amount, source };
}

/** Total sobre el que puede descontar un cupón: líneas sin descuento de producto/categoría. */
export function couponEligibleTotal(lines = []) {
  return lines.reduce((sum, line) => (Number(line.discountAmount ?? line.discount_amount) > 0
    ? sum : sum + Math.round(Number(line.lineTotal ?? line.total_price) || 0)), 0);
}

/** «Desde el 2 ene · hasta el 31 ene» para mostrar bajo el interruptor. */
export function discountScheduleLabel(form) {
  const fmt = value => dayToStart(value)?.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });
  const from = form?.discount_starts_at ? `desde el ${fmt(form.discount_starts_at)}` : '';
  const to = form?.discount_ends_at ? `hasta el ${fmt(form.discount_ends_at)}` : '';
  return [from, to].filter(Boolean).join(' · ') || 'Sin fecha de término';
}

export function discountLabel(item) {
  if (!item?.discount_type || !(Number(item.discount_value) > 0)) return '';
  if (item.discount_type === 'percentage') return `-${Math.round(Number(item.discount_value))}%`;
  return `-$${Math.round(Number(item.discount_value)).toLocaleString('es-CL')}`;
}

export function emptyDiscountForm() {
  return { discount_active: false, discount_type: 'percentage', discount_value: '', discount_starts_at: '', discount_ends_at: '', discount_channels: [...DISCOUNT_CHANNELS] };
}

/** Mensaje de error o '' si se puede guardar. Apagado siempre es válido. */
export function validateDiscountForm(form) {
  if (!form?.discount_active) return '';
  const value = Number(form.discount_value);
  if (form.discount_type !== 'percentage' && form.discount_type !== 'fixed') return 'Elige porcentaje o monto.';
  if (!(value > 0)) return 'Escribe un descuento mayor a 0.';
  if (form.discount_type === 'percentage' && value > 100) return 'El porcentaje no puede pasar de 100.';
  if (form.discount_type === 'percentage' && !Number.isInteger(value)) return 'Usa un porcentaje entero.';
  if (!form.discount_channels?.length) return 'Elige al menos un canal.';
  const starts = dayToStart(form.discount_starts_at);
  const ends = dayToEnd(form.discount_ends_at);
  if (starts && ends && ends <= starts) return 'La fecha de término no puede ser anterior al inicio.';
  return '';
}

/** Columnas para guardar en products/categories. Apagado conserva la configuración para volver a encenderlo. */
export function discountPayload(form) {
  const active = !!form?.discount_active;
  const type = form?.discount_type === 'fixed' ? 'fixed' : 'percentage';
  const value = Math.round(Number(form?.discount_value) || 0);
  const iso = date => (date ? date.toISOString() : null);
  return {
    discount_active: active && value > 0,
    discount_type: value > 0 ? type : null,
    discount_value: value,
    discount_starts_at: iso(dayToStart(form?.discount_starts_at)),
    discount_ends_at: iso(dayToEnd(form?.discount_ends_at)),
    discount_channels: DISCOUNT_CHANNELS.filter(c => (form?.discount_channels || []).includes(c)),
  };
}
