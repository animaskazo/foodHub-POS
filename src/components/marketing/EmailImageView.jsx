import { NodeViewWrapper } from '@tiptap/react';
import { Crop, Trash2 } from 'lucide-react';
import BlockActions from './BlockActions';

// Imagen del correo dentro del editor. Seleccionada muestra "Recortar" y "Eliminar";
// el doble clic también abre el recorte. El diálogo lo abre EmailEditor (storage.image.onEdit).
export default function EmailImageView({ node, selected, editor, deleteNode }) {
  const { src, alt } = node.attrs;
  const crop = () => editor.storage.image?.onEdit?.();

  return (
    <NodeViewWrapper className="fh-email-image">
      <span className="fh-email-image-holder">
        <img src={src} alt={alt || ''} draggable={false} onDoubleClick={crop} />
        {selected && editor.isEditable && (
          <BlockActions className="fh-block-actions-inside" actions={[
            { label: 'Recortar', icon: Crop, onClick: crop },
            { label: 'Eliminar', icon: Trash2, onClick: deleteNode, destructive: true },
          ]} />
        )}
      </span>
    </NodeViewWrapper>
  );
}
