import { parseDecimal } from "../core/units";

interface Props {
  /** Current value; null shows an empty field. */
  value: number | null;
  onCommit: (value: number | null) => void;
  /** Accepts an empty field, committed as null. */
  allowEmpty?: boolean;
  integer?: boolean;
  className?: string;
  title?: string;
  placeholder?: string;
  testId?: string;
}

function shown(value: number | null): string {
  return value == null ? "" : String(Math.round(value * 10_000) / 10_000).replace(".", ",");
}

/**
 * Text field for a positive decimal number with a comma or a dot. The value is committed on
 * blur or Enter; an invalid entry restores the previous value.
 */
export function DecimalInput({
  value,
  onCommit,
  allowEmpty = false,
  integer = false,
  className,
  title,
  placeholder,
  testId,
}: Props) {
  const text = shown(value);
  return (
    <input
      key={text}
      className={className}
      defaultValue={text}
      inputMode="decimal"
      title={title}
      aria-label={title}
      placeholder={placeholder}
      data-testid={testId}
      onBlur={(e) => {
        const raw = e.target.value.trim();
        if (raw === "" && allowEmpty) {
          if (value != null) onCommit(null);
          return;
        }
        const next = parseDecimal(raw);
        if (next == null || next <= 0 || (integer && !Number.isInteger(next))) {
          e.target.value = text;
          return;
        }
        if (next !== value) onCommit(next);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          e.currentTarget.value = text;
          e.currentTarget.blur();
        }
      }}
    />
  );
}
