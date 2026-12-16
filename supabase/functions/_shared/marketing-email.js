// Renderizador de correos de marketing.
// Lo usan la vista previa del dashboard y la Edge Function send-marketing-campaign,
// así el negocio ve exactamente lo que recibe el cliente.
// Convierte el documento del editor (JSON de TipTap) en HTML con estilos en línea.
// Solo reconoce nodos y marcas conocidos: cualquier otra cosa se descarta, y todo el texto se escapa.

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const NAME_VARIABLE = '{{nombre}}';
export const MAX_SUBJECT_LENGTH = 150;
export const MAX_PREHEADER_LENGTH = 200;

const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const DEFAULT_COLOR = '#18181b';
const ALIGNMENTS = new Set(['left', 'center', 'right']);

export function isValidEmail(value) {
  return EMAIL_RE.test(String(value || '').trim());
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Enlaces: solo http(s), mailto y tel. Imágenes: solo https.
export function safeHref(value) {
  const url = String(value || '').trim();
  if (/^(https?:\/\/|mailto:|tel:)/i.test(url) && !/[\s"<>]/.test(url)) return url;
  return '';
}

export function safeImageSrc(value) {
  const url = String(value || '').trim();
  return /^https:\/\/[^\s"<>]+$/i.test(url) ? url : '';
}

export function safeColor(value) {
  const color = String(value || '').trim();
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) ? color : DEFAULT_COLOR;
}

// Texto legible sobre el color de marca (botones).
export function contrastText(hex) {
  let color = safeColor(hex).slice(1);
  if (color.length === 3) color = color.split('').map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.45 ? '#18181b' : '#ffffff';
}

export function firstName(fullName) {
  return String(fullName || '').trim().split(/\s+/)[0] || '';
}

// Reemplaza {{nombre}}. Sin nombre, se quita y se arregla lo que sobra:
// "Hola {{nombre}}," → "Hola,"; "{{nombre}}, esta semana" → "Esta semana".
export function applyVariables(text, vars = {}) {
  const source = String(text ?? '');
  if (!source.includes(NAME_VARIABLE)) return source;
  const name = String(vars.nombre || '').trim();
  if (name) return source.split(NAME_VARIABLE).join(name);
  return source.split(NAME_VARIABLE).join('').replace(/ {2,}/g, ' ').replace(/ +([,.;:!?])/g, '$1')
    .replace(/^[\s,;:]+/, '').replace(/^\p{Ll}/u, (letter) => letter.toUpperCase());
}

export function formatPrice(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return '';
  return `$${Math.round(amount).toLocaleString('es-CL')}`;
}

function alignOf(node) {
  const align = node?.attrs?.textAlign;
  return ALIGNMENTS.has(align) ? align : 'left';
}

function renderMarks(html, marks, ctx) {
  let out = html;
  for (const mark of marks || []) {
    if (mark.type === 'bold') out = `<strong>${out}</strong>`;
    else if (mark.type === 'italic') out = `<em>${out}</em>`;
    else if (mark.type === 'underline') out = `<u>${out}</u>`;
    else if (mark.type === 'strike') out = `<s>${out}</s>`;
    else if (mark.type === 'link') {
      const href = safeHref(mark.attrs?.href);
      if (href) out = `<a href="${escapeHtml(href)}" target="_blank" style="color:${ctx.color};text-decoration:underline">${out}</a>`;
    }
  }
  return out;
}

function renderInline(nodes, ctx) {
  return (nodes || []).map((node) => {
    if (node.type === 'text') return renderMarks(escapeHtml(applyVariables(node.text, ctx.vars)), node.marks, ctx);
    if (node.type === 'hardBreak') return '<br>';
    return '';
  }).join('');
}

const HEADING_STYLE = {
  1: 'font-size:28px;line-height:1.25;font-weight:800;margin:0 0 16px',
  2: 'font-size:22px;line-height:1.3;font-weight:700;margin:0 0 12px',
  3: 'font-size:18px;line-height:1.35;font-weight:700;margin:0 0 10px',
};

function renderButton(node, ctx) {
  const href = safeHref(node.attrs?.href);
  const label = escapeHtml(applyVariables(node.attrs?.label || 'Ver más', ctx.vars));
  if (!href) return '';
  const align = ALIGNMENTS.has(node.attrs?.align) ? node.attrs.align : 'center';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td align="${align}">`
    + `<a href="${escapeHtml(href)}" target="_blank" style="display:inline-block;background:${ctx.color};color:${ctx.buttonText};text-decoration:none;font-weight:700;font-size:16px;line-height:1;padding:15px 28px;border-radius:999px">${label}</a>`
    + '</td></tr></table>';
}

function renderProduct(node, ctx) {
  const name = escapeHtml(node.attrs?.name || '');
  if (!name) return '';
  const image = safeImageSrc(node.attrs?.imageUrl);
  const href = safeHref(node.attrs?.href) || ctx.storeUrl;
  const price = escapeHtml(formatPrice(node.attrs?.price));
  const description = escapeHtml(node.attrs?.description || '');
  const imageCell = image
    ? `<td width="112" valign="top" style="padding:0 16px 0 0"><img src="${escapeHtml(image)}" alt="${name}" width="112" height="112" style="display:block;width:112px;height:112px;object-fit:cover;border-radius:12px;border:0"></td>`
    : '';
  const link = href
    ? `<a href="${escapeHtml(href)}" target="_blank" style="display:inline-block;margin-top:10px;color:${ctx.color};font-weight:700;font-size:14px;text-decoration:none">Pedir ahora</a>`
    : '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border:1px solid #e4e4e7;border-radius:16px"><tr><td style="padding:16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${imageCell}`
    + `<td valign="top" style="font-family:${FONT}"><p style="margin:0;font-size:17px;font-weight:700;color:#18181b">${name}</p>`
    + (description ? `<p style="margin:6px 0 0;font-size:14px;line-height:1.5;color:#52525b">${description}</p>` : '')
    + (price ? `<p style="margin:8px 0 0;font-size:16px;font-weight:800;color:#18181b">${price}</p>` : '')
    + `${link}</td></tr></table></td></tr></table>`;
}

function renderBlock(node, ctx) {
  switch (node?.type) {
    case 'paragraph': {
      const inner = renderInline(node.content, ctx);
      return `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#3f3f46;text-align:${alignOf(node)}">${inner || '&nbsp;'}</p>`;
    }
    case 'heading': {
      const level = [1, 2, 3].includes(node.attrs?.level) ? node.attrs.level : 2;
      return `<h${level} style="${HEADING_STYLE[level]};color:#18181b;text-align:${alignOf(node)}">${renderInline(node.content, ctx)}</h${level}>`;
    }
    case 'bulletList':
    case 'orderedList': {
      const tag = node.type === 'bulletList' ? 'ul' : 'ol';
      const items = (node.content || []).map((item) => renderListItem(item, ctx)).join('');
      return `<${tag} style="margin:0 0 16px;padding-left:24px;color:#3f3f46;font-size:16px;line-height:1.65">${items}</${tag}>`;
    }
    case 'blockquote':
      return `<div style="margin:0 0 16px;padding:4px 0 4px 16px;border-left:4px solid ${ctx.color}">${(node.content || []).map((child) => renderBlock(child, ctx)).join('')}</div>`;
    case 'horizontalRule':
      return '<hr style="border:0;border-top:1px solid #e4e4e7;margin:24px 0">';
    case 'image': {
      const src = safeImageSrc(node.attrs?.src);
      if (!src) return '';
      const alt = escapeHtml(node.attrs?.alt || '');
      return `<p style="margin:0 0 20px;text-align:center"><img src="${escapeHtml(src)}" alt="${alt}" width="528" style="display:block;width:100%;max-width:528px;height:auto;margin:0 auto;border-radius:12px;border:0"></p>`;
    }
    case 'emailButton':
      return renderButton(node, ctx);
    case 'emailProduct':
      return renderProduct(node, ctx);
    default:
      return '';
  }
}

function renderListItem(item, ctx) {
  if (item?.type !== 'listItem') return '';
  const inner = (item.content || []).map((child) => {
    if (child.type === 'paragraph') return renderInline(child.content, ctx);
    return renderBlock(child, ctx);
  }).join('<br>');
  return `<li style="margin:0 0 6px">${inner}</li>`;
}

// Texto plano para el cliente de correo que no muestra HTML (y para los filtros de spam).
export function docToText(doc, vars = {}) {
  const lines = [];
  const inline = (nodes) => (nodes || []).map((n) => (n.type === 'text' ? applyVariables(n.text, vars) : n.type === 'hardBreak' ? '\n' : '')).join('');
  const walk = (node, prefix = '') => {
    switch (node?.type) {
      case 'paragraph':
      case 'heading':
        lines.push(prefix + inline(node.content));
        break;
      case 'bulletList':
      case 'orderedList':
        (node.content || []).forEach((item, index) => (item.content || []).forEach((child) => walk(child, node.type === 'bulletList' ? '- ' : `${index + 1}. `)));
        break;
      case 'blockquote':
        (node.content || []).forEach((child) => walk(child, '> '));
        break;
      case 'emailButton': {
        const href = safeHref(node.attrs?.href);
        if (href) lines.push(`${applyVariables(node.attrs?.label || 'Ver más', vars)}: ${href}`);
        break;
      }
      case 'emailProduct':
        if (node.attrs?.name) lines.push([node.attrs.name, formatPrice(node.attrs.price)].filter(Boolean).join(' · '));
        break;
      case 'horizontalRule':
        lines.push('---');
        break;
      default:
        break;
    }
  };
  (doc?.content || []).forEach((node) => walk(node));
  return lines.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ¿El documento tiene algo que mostrar?
export function hasContent(doc) {
  return docToText(doc).trim().length > 0 || (doc?.content || []).some((node) => node.type === 'image' && safeImageSrc(node.attrs?.src));
}

export function renderCampaignEmail({ doc, subject, preheader, brand = {}, vars = {}, unsubscribeUrl = '', isTest = false }) {
  const color = safeColor(brand.color);
  const ctx = { color, buttonText: contrastText(color), vars, storeUrl: safeHref(brand.storeUrl) };
  const businessName = escapeHtml(brand.name || 'Tu negocio');
  const logo = safeImageSrc(brand.logoUrl);
  const body = (doc?.content || []).map((node) => renderBlock(node, ctx)).join('');
  const safeSubject = escapeHtml(applyVariables(subject, vars));
  const hidden = escapeHtml(applyVariables(preheader, vars));
  const header = logo
    ? `<img src="${escapeHtml(logo)}" alt="${businessName}" width="64" height="64" style="display:block;width:64px;height:64px;border-radius:14px;object-fit:cover;border:0;margin:0 auto">`
    : `<p style="margin:0;font-size:20px;font-weight:800;color:${color};text-align:center">${businessName}</p>`;
  const storeLink = ctx.storeUrl
    ? `<a href="${escapeHtml(ctx.storeUrl)}" target="_blank" style="color:#71717a;text-decoration:underline">Visitar la tienda</a> · `
    : '';
  const unsubscribe = safeHref(unsubscribeUrl);
  const unsubscribeLink = unsubscribe
    ? `<a href="${escapeHtml(unsubscribe)}" target="_blank" style="color:#71717a;text-decoration:underline">Dejar de recibir estos correos</a>`
    : '<span style="color:#71717a;text-decoration:underline">Dejar de recibir estos correos</span>';
  const address = brand.address ? `<br>${escapeHtml(brand.address)}` : '';

  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${safeSubject}</title><style>
@media only screen and (max-width:620px){.fh-shell{padding:0!important}.fh-card{border-radius:0!important}.fh-content{padding-left:20px!important;padding-right:20px!important}}
</style></head><body style="margin:0;padding:0;background:#f4f4f5;font-family:${FONT};color:#18181b">`
    + (hidden ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${hidden}&#8203;&#160;&#8203;&#160;&#8203;&#160;</div>` : '')
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5"><tr><td class="fh-shell" align="center" style="padding:24px 12px">'
    + '<table role="presentation" class="fh-card" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden">'
    + (isTest ? '<tr><td style="padding:10px 24px;background:#fef3c7;color:#78350f;font-size:13px;font-weight:700;text-align:center">Correo de prueba: solo lo recibes tú</td></tr>' : '')
    + `<tr><td class="fh-content" style="padding:32px 36px 8px">${header}</td></tr>`
    + `<tr><td class="fh-content" style="padding:24px 36px 12px;font-family:${FONT}">${body}</td></tr>`
    + '</table>'
    + `<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px"><tr><td class="fh-content" style="padding:20px 36px 8px;font-size:12px;line-height:1.6;color:#71717a;text-align:center;font-family:${FONT}">`
    + `Recibes este correo porque eres cliente de ${businessName}.${address}<br>${storeLink}${unsubscribeLink}`
    + '</td></tr></table>'
    + '</td></tr></table></body></html>';

  const footerText = `Recibes este correo porque eres cliente de ${brand.name || 'este negocio'}.`
    + (unsubscribe ? `\nPara dejar de recibir estos correos: ${unsubscribe}` : '');
  const text = `${docToText(doc, vars)}\n\n--\n${footerText}`;
  return { subject: applyVariables(subject, vars), html, text };
}
