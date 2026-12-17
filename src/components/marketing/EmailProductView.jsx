import { NodeViewWrapper } from '@tiptap/react';
import { Trash2 } from 'lucide-react';
import { formatPrice } from '../../../supabase/functions/_shared/marketing-email.js';
import BlockActions from './BlockActions';

// Producto del correo dentro del editor. Seleccionado muestra "Eliminar".
export default function EmailProductView({ node, selected, editor, deleteNode }) {
  const { name, price, imageUrl, description } = node.attrs;
  return (
    <NodeViewWrapper className="fh-email-product-wrap">
      <div className="fh-email-product" data-email-product="">
        {imageUrl && <img src={imageUrl} alt={name || ''} draggable={false} />}
        <div className="fh-email-product-body">
          <strong>{name || 'Producto'}</strong>
          {description && <span className="fh-email-product-description">{description}</span>}
          {formatPrice(price) && <span className="fh-email-product-price">{formatPrice(price)}</span>}
          <span className="fh-email-product-link">Pedir ahora</span>
        </div>
        {selected && editor.isEditable && (
          <BlockActions className="fh-block-actions-inside" actions={[
            { label: 'Eliminar', icon: Trash2, onClick: deleteNode, destructive: true },
          ]} />
        )}
      </div>
    </NodeViewWrapper>
  );
}
