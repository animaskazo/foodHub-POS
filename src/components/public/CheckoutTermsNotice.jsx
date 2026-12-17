import React, { useState } from 'react';
import Modal from '../ui/Modal';

// Aviso al pie del checkout: al confirmar el pedido el cliente acepta los términos de FoodHub
// sobre el uso de sus datos para notificaciones y promociones. El enlace abre el detalle.
const SECTIONS = [
  {
    title: 'Qué datos guardamos',
    body: 'Tu nombre, teléfono, correo y, si pides delivery, tu dirección. También el detalle de tus pedidos en este local.',
  },
  {
    title: 'Para qué los usamos',
    items: [
      'Preparar y entregar tu pedido, y avisarte cómo va por WhatsApp o correo.',
      'Pedirte tu opinión sobre el pedido.',
      'Enviarte novedades y promociones de este local por correo.',
    ],
  },
  {
    title: 'Quién los ve',
    body: 'Solo el local donde pides, que usa FoodHub para gestionar sus pedidos. No vendemos tus datos ni los compartimos con otras marcas.',
  },
  {
    title: 'Cómo dejar de recibir promociones',
    body: 'Cada correo de promociones trae un enlace para darte de baja. Al hacerlo, dejas de recibirlas y sigues recibiendo los avisos de tus pedidos.',
  },
];

export default function CheckoutTermsNotice({ storeName }) {
  const [open, setOpen] = useState(false);
  const store = storeName || 'este local';

  return (
    <>
      <p className="flex items-center justify-center gap-1.5 text-center text-[11px] leading-4 text-gray-400">
        <img src="/favicon.svg" alt="" aria-hidden="true" className="size-3.5 shrink-0 rounded-[3px]" />
        <span>
          Al confirmar aceptas los{' '}
          <button type="button" onClick={() => setOpen(true)}
            className="font-medium text-gray-500 underline underline-offset-2 hover:text-gray-900 focus-visible:rounded focus-visible:outline-2 focus-visible:outline-black">
            términos de FoodHub
          </button>
        </span>
      </p>

      <Modal isOpen={open} onClose={() => setOpen(false)} maxWidth="max-w-lg"
        title={(
          <span className="flex items-center gap-2.5">
            <img src="/favicon.svg" alt="" aria-hidden="true" className="size-6 rounded-md" />
            <span className="text-lg font-bold text-gray-900">Términos y uso de tus datos</span>
          </span>
        )}
        footer={(
          <div className="px-6 py-4">
            <button type="button" onClick={() => setOpen(false)}
              className="h-12 w-full rounded-full bg-black text-sm font-bold text-white transition-colors hover:bg-gray-900">
              Entendido
            </button>
          </div>
        )}>
        <div className="space-y-5 px-6 py-5 text-sm leading-6 text-gray-600 [&_p]:text-sm [&_p]:leading-6">
          <p>
            {store} usa FoodHub para recibir pedidos online. Al confirmar tu pedido aceptas que guardemos tus datos para lo siguiente.
          </p>
          {SECTIONS.map((section) => (
            <section key={section.title}>
              <h3 className="font-semibold text-gray-900">{section.title}</h3>
              {section.body && <p className="mt-1">{section.body.replace('este local', store)}</p>}
              {section.items && (
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {section.items.map((item) => <li key={item}>{item.replace('este local', store)}</li>)}
                </ul>
              )}
            </section>
          ))}
          <p className="text-gray-500">
            Puedes pedir que actualicemos o eliminemos tus datos escribiéndole directamente a {store}.
          </p>
        </div>
      </Modal>
    </>
  );
}
