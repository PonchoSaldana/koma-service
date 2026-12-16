import { useState } from 'react';
import { Eye, EyeOff, CheckCircle2, Circle } from 'lucide-react';

export interface PasswordRuleResult {
  id: string;
  label: string;
  met: boolean;
}

export function evaluatePasswordRules(password: string): PasswordRuleResult[] {
  return [
    { id: 'len', label: 'Mínimo 8 caracteres', met: password.length >= 8 },
    { id: 'upper', label: 'Una letra mayúscula (A–Z)', met: /[A-Z]/.test(password) },
    { id: 'lower', label: 'Una letra minúscula (a–z)', met: /[a-z]/.test(password) },
    { id: 'num', label: 'Un número (0–9)', met: /[0-9]/.test(password) },
    { id: 'spec', label: 'Un carácter especial (!@#$%...)', met: /[^A-Za-z0-9]/.test(password) },
  ];
}

export function isStrongPassword(password: string): boolean {
  return evaluatePasswordRules(password).every((r) => r.met);
}

interface PasswordInputProps {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  autoComplete?: string;
  placeholder?: string;
  showStrengthChecklist?: boolean;
  compact?: boolean;
}

export function PasswordInput({
  id,
  label,
  value,
  onChange,
  required = true,
  autoComplete,
  placeholder,
  showStrengthChecklist = false,
  compact = false,
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const rules = evaluatePasswordRules(value);
  const metCount = rules.filter((r) => r.met).length;
  const pct = Math.round((metCount / rules.length) * 100);

  return (
    <div className="space-y-2">
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-[#18181B]">
          {label}
        </label>
      )}
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          required={required}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`w-full ${
            compact ? 'min-h-[42px]' : 'min-h-[44px]'
          } rounded-xl border border-[#E5E4E0] bg-white pl-3.5 pr-11 text-sm text-[#18181B] focus:border-[#E85D2A] focus:outline-none`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#52525B] hover:bg-[#F9F8F6] hover:text-[#18181B] cursor-pointer"
        >
          {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>

      {showStrengthChecklist && (
        <div className="rounded-xl bg-[#F9F8F6] border border-[#E5E4E0] p-3 space-y-2">
          <div className="h-1.5 w-full rounded-full bg-[#E5E4E0] overflow-hidden">
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${pct}%`,
                backgroundColor:
                  metCount === rules.length
                    ? '#16A34A'
                    : metCount >= 3
                      ? '#D97706'
                      : '#E85D2A',
              }}
            />
          </div>
          <ul className="grid gap-1 sm:grid-cols-2">
            {rules.map((r) => (
              <li
                key={r.id}
                className={`flex items-center gap-1.5 text-xs transition-colors ${
                  r.met ? 'text-[#16A34A] font-medium' : 'text-[#52525B]'
                }`}
              >
                {r.met ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" />
                ) : (
                  <Circle className="h-3.5 w-3.5 shrink-0 text-[#E5E4E0]" />
                )}
                <span>{r.label}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
