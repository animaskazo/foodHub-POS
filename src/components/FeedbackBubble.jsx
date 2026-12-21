import React, { useEffect, useState } from 'react';
import { LifeBuoy } from 'lucide-react';
import { IconButton } from '@/components/ui/IconButton';
import { openSupportCenter } from './support/openSupport';

// Botón flotante de ayuda (todos los perfiles): abre el centro de soporte.
const FeedbackBubble = () => {
  const [aiChatOpen, setAiChatOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);

  // Ocultar mientras el chat IA de Reportes o un editor (categoría/producto) está abierto
  useEffect(() => {
    const onChat = (e) => setAiChatOpen(!!e.detail?.open);
    const onEditor = (e) => setEditorOpen(!!e.detail?.open);
    window.addEventListener('ai-chat', onChat);
    window.addEventListener('editor-footer', onEditor);
    return () => {
      window.removeEventListener('ai-chat', onChat);
      window.removeEventListener('editor-footer', onEditor);
    };
  }, []);

  if (aiChatOpen || editorOpen) return null;

  return (
    <div data-capture-ignore className="fixed bottom-6 right-6 z-50">
      <IconButton
        label="Ayuda y soporte"
        onClick={() => openSupportCenter()}
        size="icon-lg"
        className="bg-white text-gray-950 shadow-lg ring-1 ring-black/[0.08] hover:bg-gray-50"
      >
        <LifeBuoy aria-hidden="true" />
      </IconButton>
    </div>
  );
};

export default FeedbackBubble;
