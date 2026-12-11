/**
 * Checkbox Component
 * ===================
 * A styled checkbox with label support.
 * Consistent styling across the site.
 */

import * as React from 'react';
import { cn } from '@/lib/utils/cn';

interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: string | undefined;
  description?: string | undefined;
  error?: string | undefined;
}

const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, label, description, error, id, ...props }, ref) => {
    const generatedId = React.useId();
    const checkboxId = id || generatedId;
    const errorId = `${checkboxId}-error`;

    return (
      <div className={cn('flex', description || error ? 'items-start' : 'items-center')}>
        <div className={cn('flex items-center', (description || error) && 'h-5')}>
          <input
            type="checkbox"
            id={checkboxId}
            ref={ref}
            className={cn(
              'h-4 w-4 rounded border text-primary-link-fg focus-visible:ring-2 focus-visible:ring-primary-outline-border focus-visible:ring-offset-0 focus-visible:outline-none',
              'cursor-pointer transition-colors',
              'disabled:cursor-not-allowed disabled:opacity-50',
              error ? 'border-danger' : 'border-border-light',
              className,
            )}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? errorId : undefined}
            {...props}
          />
        </div>
        {(label || description) && (
          <div className="ml-2">
            {label && (
              <label
                htmlFor={checkboxId}
                className={cn(
                  'cursor-pointer text-sm font-medium',
                  error ? 'text-danger-fg' : 'text-text-primary',
                )}
              >
                {label}
              </label>
            )}
            {description && <p className="text-sm text-text-muted">{description}</p>}
            {error && (
              <p id={errorId} className="mt-1 text-sm text-danger-fg">
                {error}
              </p>
            )}
          </div>
        )}
      </div>
    );
  },
);

Checkbox.displayName = 'Checkbox';

export { Checkbox };
