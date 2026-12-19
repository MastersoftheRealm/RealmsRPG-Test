/**
 * useAuth Hook
 * =============
 * React hook for authentication with Supabase
 */

'use client';

import { useEffect, useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { createClient } from '@/lib/supabase/client';
import { shouldClearQueryCacheOnAuthEvent } from '@/lib/auth/should-clear-query-cache-on-auth-event';
import { shouldIgnoreNullAuthSession } from '@/lib/auth/should-ignore-null-auth-session';
import { useAuthStore } from '@/stores/auth-store';
import type { AuthUser } from '@/types/auth';
import {
  migrateGuestEncountersOnSignIn,
  hasGuestEncountersToMigrate,
} from '@/lib/guest-encounter-migration';
import {
  migrateGuestCharactersOnSignIn,
  hasGuestCharactersToMigrate,
} from '@/lib/guest-character-migration';
import { logClientError } from '@/lib/api-client';
import { useIsClient } from './use-is-client';

function migrateGuestDataOnSignIn(): void {
  void hasGuestEncountersToMigrate()
    .then((hasEncounters) => {
      if (!hasEncounters) return;
      return migrateGuestEncountersOnSignIn();
    })
    .catch((err) => {
      logClientError('use-auth: guest encounter migration failed', err);
    });
  void hasGuestCharactersToMigrate()
    .then((hasCharacters) => {
      if (!hasCharacters) return;
      return migrateGuestCharactersOnSignIn();
    })
    .catch((err) => {
      logClientError('use-auth: guest character migration failed', err);
    });
}

function toAuthUser(
  user: {
    id: string;
    email?: string | undefined;
    user_metadata?: Record<string, unknown> | undefined;
    app_metadata?: { provider?: string | undefined } | undefined;
    identities?: Array<{ provider?: string | undefined }> | undefined;
  } | null,
): AuthUser | null {
  if (!user) return null;
  const provider =
    user.app_metadata?.provider ??
    user.identities?.[0]?.provider ??
    (user.email ? 'email' : undefined);
  return {
    id: user.id,
    uid: user.id,
    email: user.email ?? null,
    displayName:
      ((user.user_metadata?.full_name ??
        user.user_metadata?.name ??
        user.user_metadata?.display_name) as string | null) ?? null,
    photoURL:
      ((user.user_metadata?.avatar_url ??
        user.user_metadata?.picture ??
        user.user_metadata?.photo_url) as string | null) ?? null,
    provider,
  };
}

export function useAuth() {
  const {
    user,
    loading,
    error,
    initialized,
    setUser,
    setLoading,
    setError,
    setInitialized,
    clearError,
  } = useAuthStore();

  const isClient = useIsClient();
  const mountedRef = useRef(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isClient) return;
    mountedRef.current = true;

    if (
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY
    ) {
      if (mountedRef.current) {
        setUser(null);
        setInitialized(true);
        setLoading(false);
      }
      return;
    }

    const supabase = createClient();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mountedRef.current) return;
      const previousUserId = useAuthStore.getState().user?.uid ?? null;
      const nextUser = toAuthUser(session?.user ?? null);
      // Do not call getUser() here. It always hits the Auth server, holds the
      // auth lock ahead of INITIAL_SESSION, and a null result used to stick
      // the store on signed-out while the cookie session was still valid.
      if (
        shouldIgnoreNullAuthSession({
          event,
          previousUserId,
          nextUserId: nextUser?.uid ?? null,
        })
      ) {
        setInitialized(true);
        return;
      }
      setUser(nextUser);
      setInitialized(true);
      // Clear only on identity change / sign-out — not tab-focus recovery SIGNED_IN (TASK-903).
      if (
        shouldClearQueryCacheOnAuthEvent({
          event,
          previousUserId,
          nextUserId: nextUser?.uid ?? null,
        })
      ) {
        queryClient.clear();
      }
      if (event === 'SIGNED_IN' && session?.user) {
        // Every mounted useAuth listener fires this. Migration claims one
        // in-flight promise before its first request (86e3jmw1m).
        migrateGuestDataOnSignIn();
      }
    });

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, [isClient, setUser, setError, setInitialized, setLoading, queryClient]);

  const signOut = useCallback(async () => {
    setLoading(true);
    clearError();
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      setUser(null);
      if (typeof window !== 'undefined') {
        // Hard navigation so auth cookies + client stores reset. Absolute URL
        // satisfies @next/next/no-location-assign-relative-destination.
        window.location.assign(new URL('/login', window.location.origin).href);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to sign out';
      setError(message);
      throw err;
    }
  }, [setLoading, setError, setUser, clearError]);

  const updateUserProfile = useCallback(
    async (updates: { displayName?: string | undefined; photoURL?: string | undefined }) => {
      if (!user) throw new Error('No user logged in');
      setLoading(true);
      clearError();
      try {
        const supabase = createClient();
        const { error: err } = await supabase.auth.updateUser({
          data: {
            full_name: updates.displayName ?? user.displayName,
            display_name: updates.displayName ?? user.displayName,
            avatar_url: updates.photoURL ?? user.photoURL,
          },
        });
        if (err) throw err;
        const {
          data: { user: u },
        } = await supabase.auth.getUser();
        setUser(toAuthUser(u));
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to update profile';
        setError(message);
        throw err;
      } finally {
        setLoading(false);
      }
    },
    [user, setUser, setLoading, setError, clearError],
  );

  return {
    user,
    loading,
    error,
    initialized,
    isAuthenticated: !!user,
    signOut,
    updateUserProfile,
    clearError,
  };
}
