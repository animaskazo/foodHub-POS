import { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { Placeholder } from '@tiptap/extensions';
import {
  AlignCenter, AlignLeft, AlignRight, Bold, ImagePlus, Italic, Link2, List, ListOrdered, Minus,
  MousePointerClick, Quote, Redo2, ShoppingBag, Strikethrough, Underline, Undo2, UserRound,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { uploadImage } from '@/services/storageService';
import { contrastText, NAME_VARIABLE, safeColor, safeHref } from '../../../supabase/functions/_shared/marketing-email.js';
import { EmailButton, EmailImage, EmailProduct } from './emailNodes';
import ImageCropDialog from './ImageCropDialog';
import { ButtonDialog, LinkDialog } from './EmailDialogs';
import ProductPickerModal from './ProductPickerModal';
import './emailEditor.css';

const BLOCK_TYPES = [
  { value: 'paragraph', label: 'Texto' },
  { value: '1', label: 'Título' },
  { value: '2', label: 'Subtítulo' },
  { value: '3', label: 'Título pequeño' },
];

function ToolButton({ label, icon: Icon, active, disabled, onClick }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active ?? undefined}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        'inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-gray-700 transition-colors hover:bg-gray-100 hover:text-black focus-visible:outline-2 focus-visible:outline-black disabled:pointer-events-none disabled:opacity-40',
        active && 'bg-gray-900 text-white hover:bg-gray-800 hover:text-white',
      )}
    >
      <Icon className="size-4" aria-hidden="true" />
    </button>
  );
}

function InsertButton({ label, title, icon: Icon, active, disabled, onClick }) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={active ?? undefined}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        'inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100 hover:text-black focus-visible:outline-2 focus-visible:outline-black disabled:pointer-events-none disabled:opacity-40',
        active && 'bg-gray-900 text-white hover:bg-gray-800 hover:text-white',
      )}
    >
      <Icon className="size-4" aria-hidden="true" />
      {label}
    </button>
  );
}

const Divider = () => <span className="mx-1 h-6 w-px shrink-0 bg-gray-200" aria-hidden="true" />;

export default function EmailEditor({ content, onChange, brand, organizationId, readOnly = false }) {
  const fileInput = useRef(null);
  const [dialog, setDialog] = useState(null);
  const [uploading, setUploading] = useState(false);

  const editor = useEditor({
    editable: !readOnly,
    immediatelyRender: true,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        code: false,
        codeBlock: false,
        link: { openOnClick: false, autolink: true, defaultProtocol: 'https', protocols: ['http', 'https', 'mailto', 'tel'] },
      }),
      TextAlign.configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center', 'right'] }),
      EmailImage,
      Placeholder.configure({ placeholder: 'Escribe tu mensaje. Usa la barra para agregar títulos, fotos, botones o productos.' }),
      EmailButton,
      EmailProduct,
    ],
    content,
    onUpdate: ({ editor: current }) => onChange?.(current.getJSON()),
  });

  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current) return {};
      const heading = [1, 2, 3].find((level) => current.isActive('heading', { level }));
      return {
        block: heading ? String(heading) : 'paragraph',
        bold: current.isActive('bold'),
        italic: current.isActive('italic'),
        underline: current.isActive('underline'),
        strike: current.isActive('strike'),
        link: current.isActive('link'),
        bulletList: current.isActive('bulletList'),
        orderedList: current.isActive('orderedList'),
        blockquote: current.isActive('blockquote'),
        alignLeft: current.isActive({ textAlign: 'left' }),
        alignCenter: current.isActive({ textAlign: 'center' }),
        alignRight: current.isActive({ textAlign: 'right' }),
        button: current.isActive('emailButton'),
        canUndo: current.can().undo(),
        canRedo: current.can().redo(),
      };
    },
  }) || {};

  // "Editar" del botón y "Recortar" de la imagen seleccionados (vistas de los nodos) abren estos diálogos.
  const editButtonRef = useRef(null);
  const cropImageRef = useRef(null);
  useEffect(() => {
    if (!editor) return undefined;
    editor.storage.emailButton.onEdit = () => editButtonRef.current?.();
    editor.storage.image.onEdit = () => cropImageRef.current?.();
    return () => {
      editor.storage.emailButton.onEdit = null;
      editor.storage.image.onEdit = null;
    };
  }, [editor]);

  if (!editor) return null;
  const chain = () => editor.chain().focus();

  const setBlock = (value) => {
    if (value === 'paragraph') chain().setParagraph().run();
    else chain().setHeading({ level: Number(value) }).run();
  };

  const openLinkDialog = () => {
    const current = editor.getAttributes('link').href || '';
    setDialog({ type: 'link', href: current });
  };

  const saveLink = (href) => {
    const url = safeHref(href);
    if (!url) chain().extendMarkRange('link').unsetLink().run();
    else if (editor.state.selection.empty && !editor.isActive('link')) {
      chain().insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] }).run();
    } else chain().extendMarkRange('link').setLink({ href: url }).run();
    setDialog(null);
  };

  const openButtonDialog = () => {
    const attrs = editor.isActive('emailButton') ? editor.getAttributes('emailButton') : null;
    setDialog({ type: 'button', editing: Boolean(attrs), label: attrs?.label || 'Pedir ahora', href: attrs?.href || brand?.storeUrl || '', align: attrs?.align || 'center' });
  };

  editButtonRef.current = openButtonDialog;

  const saveButton = (attrs) => {
    if (dialog?.editing) chain().updateAttributes('emailButton', attrs).run();
    else chain().insertEmailButton(attrs).run();
    setDialog(null);
  };

  const insertProduct = (product) => {
    chain().insertContent({
      type: 'emailProduct',
      attrs: {
        productId: product.id,
        name: product.name,
        description: product.description.slice(0, 160),
        price: product.price,
        imageUrl: product.imageUrl.startsWith('https://') ? product.imageUrl : '',
        href: brand?.storeUrl || '',
      },
    }).run();
    setDialog(null);
  };

  // Nueva imagen: se recorta desde el archivo local y se suben el original y el recorte.
  const handleImage = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Elige una imagen JPG, PNG o WebP.');
      return;
    }
    setDialog({ type: 'crop', file, src: URL.createObjectURL(file), aspect: 'original' });
  };

  // Imagen ya insertada: se vuelve a recortar desde su original.
  const openImageCrop = () => {
    if (!editor.isActive('image')) return;
    const attrs = editor.getAttributes('image');
    setDialog({ type: 'crop', editing: true, pos: editor.state.selection.from, src: attrs.originalSrc || attrs.src, aspect: attrs.aspect || 'original' });
  };
  cropImageRef.current = openImageCrop;

  const closeCrop = () => {
    if (dialog?.file) URL.revokeObjectURL(dialog.src);
    setDialog(null);
  };

  const saveCrop = async (cropped, aspect) => {
    const folder = `marketing/${organizationId}`;
    setUploading(true);
    try {
      if (dialog.editing) {
        const src = await uploadImage(cropped, folder);
        editor.chain().focus().setNodeSelection(dialog.pos).updateAttributes('image', { src, aspect }).run();
      } else {
        const [originalSrc, src] = await Promise.all([uploadImage(dialog.file, folder), uploadImage(cropped, folder)]);
        chain().setImage({ src, alt: '', originalSrc, aspect }).run();
      }
      closeCrop();
    } catch (error) {
      console.error(error);
      toast.error('No se pudo subir la imagen. Intenta de nuevo.');
      throw error;
    } finally {
      setUploading(false);
    }
  };

  const color = safeColor(brand?.color);

  return (
    <div className="rounded-2xl border border-gray-200 bg-white">
      {!readOnly && (
        // Sticky dentro del panel que hace scroll (Layout): siempre a mano mientras se escribe.
        <div className="sticky top-0 z-10 rounded-t-2xl border-b border-gray-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
          <div role="toolbar" aria-label="Formato del texto" className="flex flex-wrap items-center gap-1 px-2 pt-2">
            <label className="sr-only" htmlFor="email-block-type">Tipo de texto</label>
            <select id="email-block-type" value={state.block || 'paragraph'} onChange={(event) => setBlock(event.target.value)}
              className="h-9 shrink-0 rounded-lg border border-gray-200 bg-white px-2 text-sm font-medium text-gray-800 focus-visible:outline-2 focus-visible:outline-black">
              {BLOCK_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
            </select>
            <Divider />
            <ToolButton label="Negrita" icon={Bold} active={state.bold} onClick={() => chain().toggleBold().run()} />
            <ToolButton label="Cursiva" icon={Italic} active={state.italic} onClick={() => chain().toggleItalic().run()} />
            <ToolButton label="Subrayado" icon={Underline} active={state.underline} onClick={() => chain().toggleUnderline().run()} />
            <ToolButton label="Tachado" icon={Strikethrough} active={state.strike} onClick={() => chain().toggleStrike().run()} />
            <ToolButton label="Enlace" icon={Link2} active={state.link} onClick={openLinkDialog} />
            <Divider />
            <ToolButton label="Alinear a la izquierda" icon={AlignLeft} active={state.alignLeft} onClick={() => chain().setTextAlign('left').run()} />
            <ToolButton label="Centrar" icon={AlignCenter} active={state.alignCenter} onClick={() => chain().setTextAlign('center').run()} />
            <ToolButton label="Alinear a la derecha" icon={AlignRight} active={state.alignRight} onClick={() => chain().setTextAlign('right').run()} />
            <Divider />
            <ToolButton label="Lista con viñetas" icon={List} active={state.bulletList} onClick={() => chain().toggleBulletList().run()} />
            <ToolButton label="Lista numerada" icon={ListOrdered} active={state.orderedList} onClick={() => chain().toggleOrderedList().run()} />
            <ToolButton label="Destacar párrafo" icon={Quote} active={state.blockquote} onClick={() => chain().toggleBlockquote().run()} />
          </div>

          <div role="toolbar" aria-label="Insertar en el correo" className="flex flex-wrap items-center gap-1 px-2 pb-2 pt-1">
            <InsertButton label={uploading ? 'Subiendo…' : 'Imagen'} title="Insertar imagen" icon={ImagePlus} disabled={uploading} onClick={() => fileInput.current?.click()} />
            <InsertButton label={state.button ? 'Editar botón' : 'Botón'} title={state.button ? 'Editar el botón seleccionado' : 'Insertar botón'} icon={MousePointerClick} active={state.button} onClick={openButtonDialog} />
            <InsertButton label="Producto" title="Insertar un producto del catálogo" icon={ShoppingBag} onClick={() => setDialog({ type: 'product' })} />
            <InsertButton label="Nombre del cliente" title="Insertar el nombre del cliente" icon={UserRound} onClick={() => chain().insertContent(NAME_VARIABLE).run()} />
            <InsertButton label="Línea" title="Insertar línea divisoria" icon={Minus} onClick={() => chain().setHorizontalRule().run()} />
            <div className="ml-auto flex items-center gap-1">
              <ToolButton label="Deshacer" icon={Undo2} disabled={!state.canUndo} onClick={() => chain().undo().run()} />
              <ToolButton label="Rehacer" icon={Redo2} disabled={!state.canRedo} onClick={() => chain().redo().run()} />
            </div>
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleImage} />
          </div>
        </div>
      )}

      <div className="fh-email-editor" style={{ '--fh-brand': color, '--fh-brand-text': contrastText(color) }}>
        <EditorContent editor={editor} />
      </div>

      {dialog?.type === 'link' && (
        <LinkDialog initialHref={dialog.href} onClose={() => setDialog(null)} onSave={saveLink} />
      )}
      {dialog?.type === 'button' && (
        <ButtonDialog initial={dialog} brand={brand} onClose={() => setDialog(null)} onSave={saveButton}
          onRemove={dialog.editing ? () => { chain().deleteSelection().run(); setDialog(null); } : undefined} />
      )}
      {dialog?.type === 'crop' && (
        <ImageCropDialog src={dialog.src} fileName={dialog.file?.name} initialAspect={dialog.aspect} editing={dialog.editing}
          onClose={closeCrop} onConfirm={saveCrop} />
      )}
      {dialog?.type === 'product' && (
        <ProductPickerModal organizationId={organizationId} logoUrl={brand?.logoUrl} onClose={() => setDialog(null)} onSelect={insertProduct} />
      )}
    </div>
  );
}
