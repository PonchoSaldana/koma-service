import { FormEvent, useEffect, useState } from 'react';
import { AlertTriangle, HelpCircle, X } from 'lucide-react';

interface ActionModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  inputLabel?: string;
  inputPlaceholder?: string;
  inputType?: 'text' | 'number';
  inputRequired?: boolean;
  initialValue?: string;
  onConfirm: (value?: string) => void | Promise<void>;
  onCancel: () => void;
}

export function ActionModal({
  open,
  title,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  tone = 'primary',
  inputLabel,
  inputPlaceholder,
  inputType = 'text',
  inputRequired = false,
  initialValue = '',
  onConfirm,
  onCancel,
}: ActionModalProps) {
  const [value, setValue] = useState(initialValue);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setValue(initialValue);
      setSubmitting(false);
    }
  }, [open, initialValue]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (inputLabel && inputRequired && !value.trim()) return;
    setSubmitting(true);
    try {
      await onConfirm(inputLabel ? value : undefined);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18181B]/45 backdrop-blur-xs p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="koma-card w-full max-w-md rounded-3xl p-6 space-y-4 animate-[fadeIn_0.15s_ease-out]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`h-10 w-10 shrink-0 rounded-2xl inline-flex items-center justify-center ${
                tone === 'danger'
                  ? 'bg-[#DC2626]/10 text-[#DC2626]'
                  : 'bg-[#FFF3EE] text-[#E85D2A]'
              }`}
            >
              {tone === 'danger' ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <HelpCircle className="h-5 w-5" />
              )}
            </div>
            <h2 className="font-display text-lg font-bold text-[#18181B]">{title}</h2>
          </div>

          <button
            type="button"
            aria-label="Cerrar"
            onClick={onCancel}
            className="h-9 w-9 inline-flex items-center justify-center rounded-xl text-[#52525B] hover:bg-[#F9F8F6] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-sm text-[#52525B] leading-relaxed">{description}</p>

        {inputLabel && (
          <div>
            <label className="block text-xs font-medium text-[#52525B] mb-1">
              {inputLabel}
            </label>
            <input
              autoFocus
              type={inputType}
              step={inputType === 'number' ? '0.01' : undefined}
              min={inputType === 'number' ? '0' : undefined}
              required={inputRequired}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={inputPlaceholder}
              className="w-full min-h-[44px] rounded-xl border border-[#E5E4E0] bg-white px-3.5 text-sm text-[#18181B] focus:border-[#E85D2A] focus:outline-none"
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[42px] rounded-xl border border-[#E5E4E0] bg-white px-4 text-xs font-semibold text-[#18181B] hover:bg-[#F9F8F6] cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className={`min-h-[42px] rounded-xl px-5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60 ${
              tone === 'danger'
                ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                : 'bg-[#E85D2A] hover:bg-[#C94A1C]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
