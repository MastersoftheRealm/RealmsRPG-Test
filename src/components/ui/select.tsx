/**
 * Select Component
 * ==================
 * A styled select dropdown with label and error handling.
 * Consistent with the Input component styling.
 */

import * as React from 'react';
import { cn } from '@/lib/utils/cn';
import { ChevronDown } from 'lucide-react';
import { FieldLabel, FieldMessage, fieldControlClass } from './input';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean | undefined;
}

interface SelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
  label?: string | undefined;
  error?: string | undefined;
  helperText?: string | undefined;
  options: SelectOption[];
  placeholder?: string | undefined;
}

const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, label, error, helperText, options, placeholder, id, ...props }, ref) => {
    const generatedId = React.useId();
    const selectId = id || generatedId;
    const errorId = `${selectId}-error`;
    const helperId = `${selectId}-helper`;

    return (
      <div className="w-full min-w-0">
        {label && <FieldLabel htmlFor={selectId}>{label}</FieldLabel>}
        <div className="relative min-w-0">
          <select
            id={selectId}
            ref={ref}
            className={cn(
              'touch-tier-standard flex h-10 w-full min-w-0 appearance-none truncate rounded-lg border bg-surface px-4 py-2.5 pr-10 text-sm',
              'text-text-primary',
              fieldControlClass(error),
              className,
            )}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? errorId : helperText ? helperId : undefined}
            {...props}
          >
            {placeholder && (
              <option value="" disabled>
                {placeholder}
              </option>
            )}
            {options.map((option) => (
              <option key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-text-muted" />
        </div>
        <FieldMessage errorId={errorId} helperId={helperId} error={error} helperText={helperText} />
      </div>
    );
  },
);

Select.displayName = 'Select';

export { Select };
