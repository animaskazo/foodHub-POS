import { NodeViewWrapper } from '@tiptap/react';
import { Pencil, Trash2 } from 'lucide-react';
import BlockActions from './BlockActions';

// Botón del correo dentro del editor. Seleccionado muestra "Editar" y "Eliminar" a su lado;
// el doble clic también abre la edición. El diálogo lo abre EmailEditor (storage.emailButton.onEdit).
export default function EmailButtonView({ node, selected, editor, deleteNode }) {
  const { label, href, align } = node.attrs;
  const edit = () => editor.storage.emailButton?.onEdit?.();

  return (
    <NodeViewWrapper className="fh-email-button-wrap" data-email-button="" data-align={align}>
      <span className="fh-email-button-holder">
        <a
          href={href || '#'}
          title={href || 'Sin enlace'}
          className="fh-email-button"
          draggable={false}
          onClick={(event) => event.preventDefault()}
          onDoubleClick={edit}
        >
          {label || 'Ver más'}
        </a>
        {selected && editor.isEditable && (
          <BlockActions className="fh-block-actions-beside" actions={[
            { label: 'Editar', icon: Pencil, onClick: edit },
            { label: 'Eliminar', icon: Trash2, onClick: deleteNode, destructive: true },
          ]} />
        )}
      </span>
    </NodeViewWrapper>
  );
}
