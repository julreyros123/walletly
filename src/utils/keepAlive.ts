/**
 * Supabase Keep-Alive & Connection Warm-Up Utility
 * 
 * Prevents Supabase Free Tier projects from going to sleep (7-day inactivity pause)
 * and eliminates cold-start latency when users open the app.
 */

import { supabase, isSupabaseConfigured } from './supabase';

let lastWarmUpTimestamp = 0;
const WARM_UP_DEBOUNCE_MS = 10 * 60 * 1000; // Only ping at most once every 10 minutes per session

/**
 * Fires an asynchronous, non-blocking health check ping to Supabase.
 * Call this during app initialization or app foreground transitions.
 */
export async function warmUpSupabase(): Promise<boolean> {
  if (!isSupabaseConfigured) {
    return false;
  }

  const now = Date.now();
  if (now - lastWarmUpTimestamp < WARM_UP_DEBOUNCE_MS) {
    return true; // Already warmed up recently
  }
  lastWarmUpTimestamp = now;

  try {
    // Lightweight, fast ping: check auth session or query 1 limit from public profiles/health
    const start = Date.now();
    const { error } = await supabase.from('profiles').select('id').limit(1).maybeSingle();
    const elapsed = Date.now() - start;

    if (error && error.code !== 'PGRST116') {
      // PGRST116 means 0 rows returned, which is still a successful database response!
      console.warn('[KeepAlive] Warm-up ping returned note:', error.message);
    } else {
      if (__DEV__) {
        console.log(`[KeepAlive] Supabase database warmed up in ${elapsed}ms ⚡`);
      }
    }
    return true;
  } catch (err) {
    console.warn('[KeepAlive] Non-critical warm-up ping failed:', err);
    return false;
  }
}
