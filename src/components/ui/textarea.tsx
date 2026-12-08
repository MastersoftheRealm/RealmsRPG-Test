/**
 * Textarea Component
 * ====================
 * A styled textarea with label and error handling.
 * Consistent with the Input component styling.
 */

import * as React from 'react';
import { cn } from '@/lib/utils/cn';
import { FieldLabel, FieldMessage, fieldControlClass } from './input';

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string | undefined;
  error?: string | undefined;
  helperText?: string | undefined;
}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, label, error, helperText, id, ...props }, ref) => {
    const generatedId = React.useId();
    const textareaId = id || generatedId;
    const errorId = `${textareaId}-error`;
    const helperId = `${textareaId}-helper`;

    return (
      <div className="w-full">
        {label && <FieldLabel htmlFor={textareaId}>{label}</FieldLabel>}
        <textarea
          id={textareaId}
          ref={ref}
          className={cn(
            'touch-tier-standard flex min-h-[100px] w-full rounded-lg border bg-surface px-4 py-2.5 text-sm',
            'text-text-primary placeholder:text-text-muted',
            'resize-y',
            fieldControlClass(error),
            className,
          )}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errorId : helperText ? helperId : undefined}
          {...props}
        />
        <FieldMessage errorId={errorId} helperId={helperId} error={error} helperText={helperText} />
      </div>
    );
  },
);

Textarea.displayName = 'Textarea';

export { Textarea };
