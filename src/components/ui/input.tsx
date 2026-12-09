/**
 * Input Component
 * =================
 * Text input with label and error handling.
 * Filter panels (Codex/Library number fields next to FilterNativeSelect) use
 * `FilterInput` from `@/components/patterns/filters` — do not restyle this default
 * h-10 chrome per page. Coarse pointer uses Standard 44 via `touch-tier-standard`
 * (ADR-0023 / TASK-830); fine pointer stays compact h-10.
 */

import * as React from 'react';
import { cn } from '@/lib/utils/cn';

function FieldLabel({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium text-text-primary">
      {children}
    </label>
  );
}

function fieldControlClass(error?: string) {
  return cn(
    'focus:border-primary-outline-border focus:ring-2 focus:ring-primary-outline-border focus:outline-none',
    'disabled:cursor-not-allowed disabled:bg-surface-alt disabled:opacity-50',
    error ? 'border-danger focus:ring-danger-border' : 'border-border-light',
  );
}

function FieldMessage({
  errorId,
  helperId,
  error,
  helperText,
}: {
  errorId: string;
  helperId: string;
  error?: string | undefined;
  helperText?: string | undefined;
}) {
  if (error) {
    return (
      <p id={errorId} role="alert" className="mt-1.5 text-sm text-danger-fg">
        {error}
      </p>
    );
  }
  if (helperText) {
    return (
      <p id={helperId} className="mt-1.5 text-sm text-text-muted">
        {helperText}
      </p>
    );
  }
  return null;
}

function useFieldDescribedBy(
  id: string | undefined,
  error?: string | undefined,
  helperText?: string | undefined,
) {
  const generatedId = React.useId();
  const controlId = id || generatedId;
  const errorId = `${controlId}-error`;
  const helperId = `${controlId}-helper`;
  return {
    controlId,
    errorId,
    helperId,
    describedBy: error ? errorId : helperText ? helperId : undefined,
    invalid: error ? ('true' as const) : undefined,
  };
}

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string | undefined;
  error?: string | undefined;
  helperText?: string | undefined;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = 'text', label, error, helperText, id, ...props }, ref) => {
    const field = useFieldDescribedBy(id, error, helperText);

    return (
      <div className="w-full">
        {label && <FieldLabel htmlFor={field.controlId}>{label}</FieldLabel>}
        <input
          type={type}
          id={field.controlId}
          className={cn(
            'touch-tier-standard flex h-10 w-full rounded-lg border bg-surface px-4 py-2.5 text-sm',
            'text-text-primary placeholder:text-text-muted',
            fieldControlClass(error),
            className,
          )}
          ref={ref}
          aria-invalid={field.invalid}
          aria-describedby={field.describedBy}
          {...props}
        />
        <FieldMessage
          errorId={field.errorId}
          helperId={field.helperId}
          error={error}
          helperText={helperText}
        />
      </div>
    );
  },
);

Input.displayName = 'Input';

export { Input, FieldLabel, FieldMessage, fieldControlClass, useFieldDescribedBy };
