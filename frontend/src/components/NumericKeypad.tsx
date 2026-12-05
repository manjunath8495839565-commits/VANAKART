import { Delete } from 'lucide-react';

interface NumericKeypadProps {
  value: string;
  maxLength: number;
  onChange: (next: string) => void;
  maskDigits?: boolean;
  label?: string;
}

export function NumericKeypad({
  value,
  maxLength,
  onChange,
  maskDigits = false,
  label,
}: NumericKeypadProps) {
  const pressDigit = (d: string) => {
    if (value.length < maxLength) {
      onChange(value + d);
    }
  };

  const backspace = () => {
    if (value.length > 0) {
      onChange(value.slice(0, -1));
    }
  };

  const clearAll = () => onChange('');

  return (
    <div>
      {label && <div className="field-label">{label}</div>}
      <div className="pin-dots" aria-live="polite">
        {Array.from({ length: maxLength }).map((_, idx) => {
          const ch = value[idx];
          return (
            <div key={idx} className="pin-dot">
              {ch ? (maskDigits ? '●' : ch) : ''}
            </div>
          );
        })}
      </div>
      <div className="keypad-grid">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
          <button
            key={digit}
            type="button"
            className="keypad-key"
            onClick={() => pressDigit(digit)}
          >
            {digit}
          </button>
        ))}
        <button
          type="button"
          className="keypad-key"
          onClick={clearAll}
          aria-label="Clear"
          style={{ fontSize: '0.95rem' }}
        >
          C
        </button>
        <button type="button" className="keypad-key" onClick={() => pressDigit('0')}>
          0
        </button>
        <button
          type="button"
          className="keypad-key"
          onClick={backspace}
          aria-label="Backspace"
        >
          <Delete size={24} />
        </button>
      </div>
    </div>
  );
}
