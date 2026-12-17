import { Node, ReactNodeViewRenderer } from '@tiptap/react';
import Image from '@tiptap/extension-image';
import EmailButtonView from './EmailButtonView';
import EmailImageView from './EmailImageView';
import EmailProductView from './EmailProductView';
import { formatPrice } from '../../../supabase/functions/_shared/marketing-email.js';

// Bloques propios del correo. En el editor se ven parecido al correo final;
// el HTML que recibe el cliente lo arma renderCampaignEmail a partir del JSON.

export const EmailButton = Node.create({
  name: 'emailButton',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      label: { default: 'Ver más' },
      href: { default: '' },
      align: { default: 'center' },
    };
  },

  parseHTML() {
    return [{
      tag: 'div[data-email-button]',
      getAttrs: (element) => ({
        label: element.textContent || 'Ver más',
        href: element.querySelector('a')?.getAttribute('href') || '',
        align: element.getAttribute('data-align') || 'center',
      }),
    }];
  },

  renderHTML({ node }) {
    const { label, href, align } = node.attrs;
    return ['div', { 'data-email-button': '', 'data-align': align, class: 'fh-email-button-wrap' },
      ['a', { href: href || '#', class: 'fh-email-button', title: href || 'Sin enlace' }, label || 'Ver más']];
  },

  // EmailEditor guarda acá la función que abre el diálogo de edición.
  addStorage() {
    return { onEdit: null };
  },

  addNodeView() {
    return ReactNodeViewRenderer(EmailButtonView);
  },

  addCommands() {
    return {
      insertEmailButton: (attrs) => ({ commands }) => commands.insertContent({ type: this.name, attrs }),
    };
  },
});

export const EmailProduct = Node.create({
  name: 'emailProduct',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      productId: { default: null },
      name: { default: '' },
      description: { default: '' },
      price: { default: 0 },
      imageUrl: { default: '' },
      href: { default: '' },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-email-product]' }];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EmailProductView);
  },

  renderHTML({ node }) {
    const { name, price, imageUrl, description } = node.attrs;
    const details = ['div', { class: 'fh-email-product-body' },
      ['strong', {}, name || 'Producto'],
      ...(description ? [['span', { class: 'fh-email-product-description' }, description]] : []),
      ...(formatPrice(price) ? [['span', { class: 'fh-email-product-price' }, formatPrice(price)]] : []),
      ['span', { class: 'fh-email-product-link' }, 'Pedir ahora']];
    return ['div', { 'data-email-product': '', class: 'fh-email-product' },
      ...(imageUrl ? [['img', { src: imageUrl, alt: name || '' }]] : []),
      details];
  },
});

// Imagen con su foto original guardada aparte: cada recorte parte del original y no pierde calidad.
// El correo solo usa src (renderCampaignEmail ignora el resto).
export const EmailImage = Image.extend({
  draggable: true,

  addAttributes() {
    return {
      ...this.parent?.(),
      originalSrc: { default: null },
      aspect: { default: 'original' },
    };
  },

  // EmailEditor guarda acá la función que abre el recorte.
  addStorage() {
    return { onEdit: null };
  },

  addNodeView() {
    return ReactNodeViewRenderer(EmailImageView);
  },
}).configure({ inline: false });
