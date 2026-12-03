import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

const LONG_WAIT_MS = 60000;

const PaymentProcessingView = ({ title, message }) => {
  const [longWait, setLongWait] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setLongWait(true), LONG_WAIT_MS);
    return () => clearTimeout(id);
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[70vh] flex-col items-center justify-center gap-5 px-6 text-center"
    >
      <Loader2 className="h-10 w-10 animate-spin text-gray-900 motion-reduce:animate-none" strokeWidth={2} aria-hidden="true" />
      <div className="space-y-2">
        <h1 className="text-xl font-black text-gray-900">{title}</h1>
        <p className="text-sm text-gray-500 max-w-xs mx-auto">{message}</p>
        {longWait && (
          <p className="text-sm text-gray-500 max-w-xs mx-auto">
            Si ya pagaste y la cuenta no se actualiza, consulta con el personal.
          </p>
        )}
      </div>
    </div>
  );
};

export default PaymentProcessingView;
