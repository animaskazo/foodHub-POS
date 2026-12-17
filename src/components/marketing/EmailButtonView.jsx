import { NodeViewWrapper } from '@tiptap/react';
import { Pencil } from 'lucide-react';

// Botón del correo dentro del editor. Al seleccionarlo aparece un lápiz para editarlo;
// doble clic sobre el botón hace lo mismo. El diálogo lo abre EmailEditor (storage.emailButton.onEdit).
export default function EmailButtonView({ node, selected, editor }) {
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
          <button
            type="button"
            contentEditable={false}
            className="fh-email-button-edit"
            aria-label="Editar botón"
            title="Editar botón"
            onMouseDown={(event) => event.preventDefault()}
            onClick={edit}
          >
            <Pencil className="size-4" aria-hidden="true" />
          </button>
        )}
      </span>
    </NodeViewWrapper>
  );
}
