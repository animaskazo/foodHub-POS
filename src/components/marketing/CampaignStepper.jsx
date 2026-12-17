import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

// Pasos de la campaña. Cada paso se puede abrir en cualquier orden;
// el estado (listo / pendiente) viene de lo que falta para enviar.
// steps: [{ value, label, detail, done, warning }]
export default function CampaignStepper({ steps, current, onChange }) {
  return (
    <nav aria-label="Pasos de la campaña">
      <ol className="flex items-start">
        {steps.map((step, index) => {
          const isCurrent = step.value === current;
          const isLast = index === steps.length - 1;
          return (
            <li key={step.value} className={cn('flex min-w-0 items-start', !isLast && 'flex-1')}>
              <button
                type="button"
                onClick={() => onChange(step.value)}
                aria-current={isCurrent ? 'step' : undefined}
                className="group flex min-w-0 items-start gap-3 rounded-xl p-1 text-left focus-visible:outline-2 focus-visible:outline-black"
              >
                <span
                  className={cn(
                    'flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-bold tabular-nums transition-colors',
                    isCurrent && 'border-gray-900 bg-gray-900 text-white',
                    !isCurrent && step.done && 'border-emerald-600 bg-emerald-600 text-white',
                    !isCurrent && !step.done && 'border-gray-300 bg-white text-gray-500 group-hover:border-gray-900 group-hover:text-gray-900',
                  )}
                >
                  {step.done && !isCurrent ? <Check className="size-4" strokeWidth={3} aria-hidden="true" /> : index + 1}
                </span>
                <span className="min-w-0 pt-0.5">
                  <span className={cn('block truncate text-sm font-semibold', isCurrent ? 'text-gray-900' : 'text-gray-600 group-hover:text-gray-900')}>
                    {step.label}
                  </span>
                  <span className={cn('hidden truncate text-xs sm:block', step.warning ? 'text-amber-700' : 'text-gray-500')}>
                    {step.detail}
                  </span>
                  {step.done && !isCurrent && <span className="sr-only"> (listo)</span>}
                </span>
              </button>
              {!isLast && (
                <span
                  aria-hidden="true"
                  className={cn('mx-2 mt-[19px] h-0.5 min-w-4 flex-1 rounded-full sm:mx-4', step.done ? 'bg-emerald-600' : 'bg-gray-200')}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
