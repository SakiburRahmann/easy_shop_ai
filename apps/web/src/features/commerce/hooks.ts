'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadSupabaseClient } from '@/lib/supabase';
import { errorMessage } from './api';

export interface ResourceState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  setData: React.Dispatch<React.SetStateAction<T | null>>;
}

/**
 * Load something once per dependency change, with the loading, empty and error
 * states every screen needs. The loader is kept in a ref so callers can pass an
 * inline function without re-fetching on every render.
 */
export function useResource<T>(loader: () => Promise<T>, deps: ReadonlyArray<unknown>, enabled = true): ResourceState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const requestRef = useRef(0);

  const run = useCallback(async () => {
    const request = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const result = await loaderRef.current();
      if (request === requestRef.current) setData(result);
    } catch (err) {
      if (request === requestRef.current) setError(errorMessage(err));
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, deps);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    void run();
  }, [enabled, run]);

  return { data, loading, error, reload: run, setData };
}

/** Static export has no dynamic segments: read the location after mount. */
export function useBrowserLocation(): { path: string; query: URLSearchParams | null } {
  const [location, setLocation] = useState<{ path: string; query: URLSearchParams | null }>({
    path: '',
    query: null,
  });
  useEffect(() => {
    const update = () => setLocation({ path: window.location.pathname, query: new URLSearchParams(window.location.search) });
    update();
    window.addEventListener('popstate', update);
    return () => window.removeEventListener('popstate', update);
  }, []);
  return location;
}

/** Last path segment ("/order/abc" -> "abc"); empty until the location is known. */
export function lastPathSegment(path: string): string {
  const segments = path.split('/').filter(Boolean);
  return segments[segments.length - 1] ?? '';
}

type RealtimePayload = {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new: Record<string, unknown>;
  old: Record<string, unknown>;
};

/**
 * Subscribe to Postgres changes on a table the user can already read (RLS
 * applies to Realtime too). Returns a live flag so the UI can say when the
 * connection dropped instead of silently showing stale data.
 */
export function useRealtime(
  options: { table: string; filter?: string; event?: '*' | 'INSERT' | 'UPDATE' | 'DELETE' } | null,
  onChange: (payload: RealtimePayload) => void,
) {
  const [live, setLive] = useState(false);
  const callbackRef = useRef(onChange);
  callbackRef.current = onChange;

  useEffect(() => {
    if (!options) return;
    let cancelled = false;
    let channel: ReturnType<SupabaseClient['channel']> | null = null;
    let client: SupabaseClient | null = null;
    void loadSupabaseClient()
      .then((supabase) => {
        if (cancelled) return;
        client = supabase;
        channel = supabase.channel(`rt:${options.table}:${options.filter ?? 'all'}:${Math.random().toString(36).slice(2, 8)}`);
        channel
          .on(
            'postgres_changes',
            { event: options.event ?? '*', schema: 'public', table: options.table, filter: options.filter },
            (payload: RealtimePayload) => callbackRef.current(payload),
          )
          .subscribe((status) => setLive(status === 'SUBSCRIBED'));
      })
      .catch(() => setLive(false));
    return () => {
      cancelled = true;
      if (channel && client) void client.removeChannel(channel);
      setLive(false);
    };
  }, [options?.table, options?.filter, options?.event]);

  return live;
}
