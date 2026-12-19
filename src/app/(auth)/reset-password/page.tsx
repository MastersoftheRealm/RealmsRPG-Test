/**
 * Reset Password Page
 * =====================
 * Set a new password after email recovery OTP verification.
 */

'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/client';
import { getAuthErrorMessage } from '@/lib/auth-errors';
import { sanitizeRedirectPath } from '@/lib/safe-redirect';
import { AuthCard, PasswordInput } from '@/components/auth';
import { Button, Alert } from '@/components/ui';

const resetPasswordSchema = z
  .object({
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type ResetPasswordFormData = z.infer<typeof resetPasswordSchema>;

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnTo = sanitizeRedirectPath(searchParams.get('returnTo'), '');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState<boolean | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPasswordFormData>({
    resolver: zodResolver(resetPasswordSchema),
  });

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!cancelled) setSessionReady(!!session);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const onSubmit = async (data: ResetPasswordFormData) => {
    setIsLoading(true);
    setError(null);

    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({
        password: data.password,
      });
      if (updateError) throw updateError;
      const loginParams = new URLSearchParams({ message: 'password_updated' });
      if (returnTo) loginParams.set('returnTo', returnTo);
      router.push(`/login?${loginParams.toString()}`);
    } catch (err) {
      setError(getAuthErrorMessage(err, 'reset-password'));
    } finally {
      setIsLoading(false);
    }
  };

  if (sessionReady === null) {
    return (
      <AuthCard title="Set New Password" subtitle="Loading...">
        <p className="text-center text-text-secondary">Verifying your reset link...</p>
      </AuthCard>
    );
  }

  if (!sessionReady) {
    return (
      <AuthCard title="Reset Link Expired" subtitle="Request a new password reset">
        <Alert variant="danger" className="mb-6">
          This password reset link is invalid or has expired. Please request a new one.
        </Alert>
        <Link
          href="/forgot-password"
          className="flex inline-block min-h-[44px] w-full items-center justify-center text-center font-medium text-primary-link-fg transition-colors hover:text-primary-fg-hover"
        >
          Request a new reset link
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Set New Password" subtitle="Choose a new password for your account">
      {error ? (
        <Alert variant="danger" className="mb-6">
          {error}
        </Alert>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <PasswordInput
          label="New Password"
          placeholder="Enter a new password"
          autoComplete="new-password"
          error={errors.password?.message}
          {...register('password')}
        />

        <PasswordInput
          label="Confirm New Password"
          placeholder="Confirm your new password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />

        <Button type="submit" className="w-full" disabled={isLoading}>
          {isLoading ? 'Updating...' : 'Update Password'}
        </Button>
      </form>
    </AuthCard>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <AuthCard title="Set New Password" subtitle="Loading...">
          <p className="text-center text-text-secondary">Verifying your reset link...</p>
        </AuthCard>
      }
    >
      <ResetPasswordContent />
    </Suspense>
  );
}
