/**
 * Textarea Component
 * ====================
 * A styled textarea with label and error handling.
 * Consistent with the Input component styling.
 */

import * as React from 'react';
import { cn } from '@/lib/utils/cn';
import { FieldLabel, FieldMessage, fieldControlClass, useFieldDescribedBy } from './input';

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string | undefined;
  error?: string | undefined;
  helperText?: string | undefined;
}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, label, error, helperText, id, ...props }, ref) => {
    const field = useFieldDescribedBy(id, error, helperText);

    return (
      <div className="w-full">
        {label && <FieldLabel htmlFor={field.controlId}>{label}</FieldLabel>}
        <textarea
          id={field.controlId}
          ref={ref}
          className={cn(
            'touch-tier-standard flex min-h-[100px] w-full rounded-lg border bg-surface px-4 py-2.5 text-sm',
            'text-text-primary placeholder:text-text-muted',
            'resize-y',
            fieldControlClass(error),
            className,
          )}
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

Textarea.displayName = 'Textarea';

export { Textarea };
