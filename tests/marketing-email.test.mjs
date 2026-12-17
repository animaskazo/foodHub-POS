import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyVariables, contrastText, docToText, hasContent, renderCampaignEmail, safeHref, safeImageSrc,
} from '../supabase/functions/_shared/marketing-email.js';
import { audienceRecipientCount, CAMPAIGN_TEMPLATES, filterAudience, normalizeUrl, splitAudience } from '../src/utils/marketing.js';

const doc = (...content) => ({ type: 'doc', content });
const p = (...content) => ({ type: 'paragraph', content });
const t = (text, marks) => ({ type: 'text', text, ...(marks ? { marks } : {}) });

test('escapa el texto y descarta nodos, enlaces e imágenes inseguros', () => {
  const { html } = renderCampaignEmail({
    doc: doc(
      p(t('<script>alert(1)</script>')),
      p(t('clic', [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }])),
      p(t('ok', [{ type: 'link', attrs: { href: 'https://tienda.cl/"onmouseover="x' } }])),
      { type: 'image', attrs: { src: 'http://inseguro.cl/a.jpg' } },
      { type: 'image', attrs: { src: 'javascript:alert(1)' } },
      { type: 'iframe', attrs: { src: 'https://x.cl' } },
      { type: 'emailButton', attrs: { label: '<b>Ir</b>', href: 'data:text/html,hola' } },
    ),
    subject: 'Hola <b>',
    brand: { name: 'Sushi & Co <script>', color: 'red;background:url(x)' },
  });
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /javascript:/i);
  assert.doesNotMatch(html, /data:text/i);
  assert.doesNotMatch(html, /onmouseover/i);
  assert.doesNotMatch(html, /<iframe/i);
  assert.doesNotMatch(html, /http:\/\/inseguro/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /Sushi &amp; Co &lt;script&gt;/);
  assert.match(html, /#18181b/, 'un color inválido vuelve al color por defecto');
});

test('reemplaza {{nombre}} y arregla el texto cuando no hay nombre', () => {
  assert.equal(applyVariables('Hola {{nombre}}, ¿cómo estás?', { nombre: 'Ana' }), 'Hola Ana, ¿cómo estás?');
  assert.equal(applyVariables('Hola {{nombre}}, ¿cómo estás?', {}), 'Hola, ¿cómo estás?');
  assert.equal(applyVariables('{{nombre}}, esta semana', {}), 'Esta semana');
  const { html, subject, text } = renderCampaignEmail({ doc: doc(p(t('Hola {{nombre}}!'))), subject: '{{nombre}}, oferta', vars: { nombre: '<Ana>' } });
  assert.match(html, /Hola &lt;Ana&gt;!/);
  assert.equal(subject, '<Ana>, oferta');
  assert.match(text, /Hola <Ana>!/);
});

test('arma botón, producto, pie con baja y texto plano', () => {
  const content = doc(
    { type: 'heading', attrs: { level: 1, textAlign: 'center' }, content: [t('Oferta')] },
    { type: 'emailButton', attrs: { label: 'Pedir ahora', href: 'https://sushi.foodhub.work', align: 'center' } },
    { type: 'emailProduct', attrs: { name: 'Roll', price: 5990, imageUrl: 'https://img.cl/r.jpg', href: '' } },
    { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('Uno'))] }] },
  );
  const result = renderCampaignEmail({
    doc: content,
    subject: 'Oferta',
    preheader: 'Solo hoy',
    brand: { name: 'Sushi', color: '#ffcc00', storeUrl: 'https://sushi.foodhub.work', address: 'Calle 1' },
    unsubscribeUrl: 'https://sushi.foodhub.work/unsubscribe/abc',
  });
  assert.match(result.html, /text-align:center">Oferta<\/h1>/);
  assert.match(result.html, /href="https:\/\/sushi\.foodhub\.work" target="_blank" style="display:inline-block;background:#ffcc00;color:#18181b/);
  assert.match(result.html, /\$5\.990/);
  assert.match(result.html, /Dejar de recibir estos correos/);
  assert.match(result.html, /unsubscribe\/abc/);
  assert.match(result.html, /Solo hoy/);
  assert.match(result.text, /Pedir ahora: https:\/\/sushi\.foodhub\.work/);
  assert.match(result.text, /Roll · \$5\.990/);
  assert.match(result.text, /- Uno/);
  assert.match(result.text, /unsubscribe\/abc/);
});

test('detecta contenido vacío y valida enlaces', () => {
  assert.equal(hasContent(doc(p())), false);
  assert.equal(hasContent(doc(p(t('  ')))), false);
  assert.equal(hasContent(doc({ type: 'image', attrs: { src: 'https://img.cl/a.jpg' } })), true);
  assert.equal(hasContent(doc(p(t('Hola')))), true);
  assert.equal(safeHref('mailto:a@b.cl'), 'mailto:a@b.cl');
  assert.equal(safeHref('ftp://x'), '');
  assert.equal(safeImageSrc('https://img.cl/a.jpg'), 'https://img.cl/a.jpg');
  assert.equal(normalizeUrl('mitienda.cl'), 'https://mitienda.cl');
  assert.equal(safeHref(normalizeUrl('ftp://x')), '', 'otro esquema no se disfraza de https');
  assert.equal(safeHref(normalizeUrl('javascript:alert(1)')), '');
  assert.equal(normalizeUrl('mailto:a@b.cl'), 'mailto:a@b.cl');
  assert.equal(contrastText('#000000'), '#ffffff');
  assert.equal(contrastText('#ffffff'), '#18181b');
});

test('las plantillas renderizan y tienen contenido', () => {
  for (const template of CAMPAIGN_TEMPLATES) {
    const content = template.content('https://sushi.foodhub.work');
    if (template.id === 'blank') assert.equal(hasContent(content), false);
    else {
      assert.equal(hasContent(content), true);
      assert.ok(docToText(content, { nombre: 'Ana' }).includes('Ana'));
    }
  }
});

test('separa la audiencia, filtra segmentos y cuenta direcciones distintas', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  const customers = [
    { id: 'a', full_name: 'Ana', email: 'ana@x.cl', total_orders: 5, created_at: '2025-01-01' },
    { id: 'b', full_name: 'Beto', email: 'ANA@x.cl ', total_orders: 1, created_at: '2026-12-10' },
    { id: 'c', full_name: 'Caro', email: 'caro@x', total_orders: 2, created_at: '2026-01-01' },
    { id: 'd', full_name: 'Dani', email: 'dani@x.cl', total_orders: 1, created_at: '2026-01-01', email_marketing_unsubscribed_at: '2026-06-01' },
    { id: 'e', full_name: 'Eva', email: null, total_orders: 0, created_at: '2026-01-01' },
  ];
  const { reachable, withoutEmail, unsubscribed } = splitAudience(customers);
  assert.deepEqual(reachable.map((c) => c.id), ['a', 'b']);
  assert.equal(withoutEmail, 2);
  assert.equal(unsubscribed, 1);
  assert.deepEqual(filterAudience(reachable, { segment: 'frequent' }, now).map((c) => c.id), ['a']);
  assert.deepEqual(filterAudience(reachable, { segment: 'one_order' }, now).map((c) => c.id), ['b']);
  assert.deepEqual(filterAudience(reachable, { segment: 'new' }, now).map((c) => c.id), ['b']);
  assert.deepEqual(filterAudience(reachable, { search: 'bet' }, now).map((c) => c.id), ['b']);
  assert.equal(audienceRecipientCount({ mode: 'all' }, reachable), 1, 'misma dirección cuenta una vez');
  assert.equal(audienceRecipientCount({ mode: 'selected', customer_ids: ['b', 'd'] }, reachable), 1);
  assert.equal(audienceRecipientCount({ mode: 'selected', customer_ids: [] }, reachable), 0);
});
