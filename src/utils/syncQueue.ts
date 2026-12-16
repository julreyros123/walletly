import { AppState, Platform } from 'react-native';
import { supabase, isSupabaseConfigured } from '@/utils/supabase';
import { storage } from '@/utils/storage';
import { applyLocalMutation, markSynced, outboxClear } from '@/db/localRepository';

export interface SyncQueueItem {
  id: string;
  table: string;
  action: 'insert' | 'upsert' | 'update' | 'delete';
  payload?: any;
  match?: Record<string, any>;
  options?: { onConflict?: string; ignoreDuplicates?: boolean };
  createdAt: number;
  retryCount: number;
}

const SYNC_QUEUE_KEY = 'cbudget_offline_sync_queue';
const MAX_RETRIES = 5;

let isProcessing = false;
let activeProcessPromise: Promise<void> | null = null;
let memoryQueue: SyncQueueItem[] = [];
let queueLoaded = false;
let loadQueuePromise: Promise<SyncQueueItem[]> | null = null;
const listeners = new Set<(count: number) => void>();
let heartbeatTimer: any = null;

function scheduleHeartbeat() {
  if (heartbeatTimer) return;
  heartbeatTimer = setInterval(async () => {
    if (memoryQueue.length === 0) {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      return;
    }
    await syncQueue.process();
  }, 10000);
}

function stopHeartbeatIfEmpty() {
  if (memoryQueue.length === 0 && heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

function notifyListeners() {
  const count = memoryQueue.length;
  listeners.forEach((listener) => {
    try {
      listener(count);
    } catch (e) {
      console.warn('[SyncQueue] Listener error:', e);
    }
  });
}

async function loadQueue(): Promise<SyncQueueItem[]> {
  if (queueLoaded) return memoryQueue;
  if (loadQueuePromise) return loadQueuePromise;

  loadQueuePromise = (async () => {
    try {
      const stored = await storage.getItem(SYNC_QUEUE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          // Merge with any items enqueued while load was in flight
          const existingIds = new Set(memoryQueue.map((i) => i.id));
          const merged = [...parsed.filter((i: SyncQueueItem) => !existingIds.has(i.id)), ...memoryQueue];
          memoryQueue = merged;
          if (memoryQueue.length > 0) {
            scheduleHeartbeat();
          }
        }
      }
    } catch (err) {
      console.warn('[SyncQueue] Failed to load offline queue from storage:', err);
    } finally {
      queueLoaded = true;
      loadQueuePromise = null;
    }
    return memoryQueue;
  })();

  return loadQueuePromise;
}

async function persistQueue(): Promise<void> {
  try {
    await storage.setItem(SYNC_QUEUE_KEY, JSON.stringify(memoryQueue));
    notifyListeners();
  } catch (err) {
    console.warn('[SyncQueue] Failed to persist offline queue:', err);
  }
}

export const syncQueue = {
  subscribe: (callback: (pendingCount: number) => void) => {
    listeners.add(callback);
    callback(memoryQueue.length);
    return () => {
      listeners.delete(callback);
    };
  },

  getPendingCount: (): number => memoryQueue.length,

  clear: async (): Promise<void> => {
    memoryQueue = [];
    queueLoaded = true;
    stopHeartbeatIfEmpty();
    await persistQueue();
    await outboxClear().catch((err) => {
      console.warn('[SyncQueue] Failed clearing SQLite pending markers:', err);
    });
  },

  enqueue: async (
    item: Omit<SyncQueueItem, 'id' | 'createdAt' | 'retryCount'>
  ): Promise<void> => {
    await loadQueue();

    const queueItem: SyncQueueItem = {
      ...item,
      id: `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
      createdAt: Date.now(),
      retryCount: 0,
    };

    memoryQueue.push(queueItem);
    await persistQueue();
    scheduleHeartbeat();

    // Optimistically update local SQLite database
    applyLocalMutation(item.table, item.action, item.payload, item.match).catch((err) => {
      console.warn('[SyncQueue] SQLite local mutation error:', err);
    });

    // Process immediately in background
    syncQueue.process().catch((err) => {
      console.warn('[SyncQueue] Auto-process error:', err);
    });
  },

  process: async (): Promise<void> => {
    // If a batch is already in-flight (e.g. during logout flush), await its completion
    // instead of returning early while writes are still pending.
    if (isProcessing && activeProcessPromise) {
      return activeProcessPromise;
    }
    if (!isSupabaseConfigured) return;

    // Claim the lock before any await so concurrent callers can't run in parallel
    isProcessing = true;

    const runProcess = async () => {
      try {
        await loadQueue();
        if (memoryQueue.length === 0) return;

        const {
          data: { session },
        } = await supabase.auth.getSession().catch((err) => {
          console.warn('[SyncQueue] Failed to read session:', err);
          return { data: { session: null } };
        });

        // Do not sync guest sessions to Supabase
        if (!session?.user?.id || session.user.id === 'guest') {
          console.log('[SyncQueue] No authenticated Supabase session found (user is guest or logged out). Pausing sync.');
          return;
        }

        console.log(`[SyncQueue] Processing ${memoryQueue.length} queued item(s) for user ${session.user.id}...`);

        // Work on a snapshot; items enqueued during processing stay in memoryQueue untouched
        const snapshot = [...memoryQueue];
        const completedIds = new Set<string>();
        const completedItems: SyncQueueItem[] = [];
        const retriedItems = new Map<string, SyncQueueItem>();

        for (const item of snapshot) {
          try {
            let error = null;

            if (item.action === 'insert') {
              const res = await supabase.from(item.table).insert(item.payload);
              error = res.error;
            } else if (item.action === 'upsert') {
              const res = await supabase.from(item.table).upsert(item.payload, item.options);
              error = res.error;
            } else if (item.action === 'update' && item.match) {
              let query = supabase.from(item.table).update(item.payload);
              Object.entries(item.match).forEach(([k, v]) => {
                query = query.eq(k, v);
              });
              const res = await query;
              error = res.error;
            } else if (item.action === 'delete' && item.match) {
              let query = supabase.from(item.table).delete();
              Object.entries(item.match).forEach(([k, v]) => {
                query = query.eq(k, v);
              });
              const res = await query;
              error = res.error;
            }

            if (error) {
              // Idempotent duplicate check: if row already exists in database, mark complete AND mark local mirror synced
              if (error.code === '23505') {
                console.log(`[SyncQueue] Record in ${item.table} already exists (idempotent 23505), marking completed.`);
                completedIds.add(item.id);
                completedItems.push(item);
                continue;
              }

              console.warn(`[SyncQueue] Operation failed for ${item.table}.${item.action}:`, error.message);
              const errMsg = (error.message || '').toLowerCase();
              const isTransientNetworkError =
                errMsg.includes('network') ||
                errMsg.includes('failed to fetch') ||
                errMsg.includes('fetch') ||
                errMsg.includes('load failed') ||
                errMsg.includes('timeout') ||
                errMsg.includes('offline') ||
                errMsg.includes('connection') ||
                errMsg.includes('abort') ||
                errMsg.includes('econn') ||
                errMsg.includes('502') ||
                errMsg.includes('503') ||
                errMsg.includes('504') ||
                errMsg.includes('too many requests') ||
                errMsg.includes('rate limit');

              if (isTransientNetworkError) {
                // Offline / transient transport error: preserve item without burning retries and pause batch
                console.warn('[SyncQueue] Transient network failure, preserving queue until online.');
                break;
              }

              const isSchemaMismatch =
                error.code === '42703' ||
                error.code === 'PGRST204' ||
                error.code === 'PGRST205' ||
                error.message?.includes('does not exist') ||
                error.message?.includes('schema cache');

              if (!isSchemaMismatch && item.retryCount < MAX_RETRIES) {
                retriedItems.set(item.id, {
                  ...item,
                  retryCount: item.retryCount + 1,
                });
              } else {
                if (isSchemaMismatch) {
                  console.warn(`[SyncQueue] Dropping un-retryable schema mismatch item for ${item.table}.${item.action}`);
                } else {
                  console.error(`[SyncQueue] Item exceeded max retries (${MAX_RETRIES}), dropping:`, item);
                }
                completedIds.add(item.id);
              }
            } else {
              completedIds.add(item.id);
              completedItems.push(item);
            }
          } catch (execErr) {
            console.warn('[SyncQueue] Network/execution error during sync, preserving in queue without burning retries:', execErr);
            // Stop queue iteration on network drop without incrementing retryCount so offline periods never delete data.
            break;
          }
        }

        // Reconcile against the live queue so items enqueued mid-sync are never lost
        memoryQueue = memoryQueue
          .filter((q) => !completedIds.has(q.id))
          .map((q) => retriedItems.get(q.id) ?? q);
        await persistQueue();
        stopHeartbeatIfEmpty();

        // Mark completed items synced in SQLite only if no newer pending item in memoryQueue targets the same table
        for (const doneItem of completedItems) {
          const stillPendingInMemory = memoryQueue.some((q) => q.table === doneItem.table);
          if (!stillPendingInMemory) {
            markSynced(doneItem.table, doneItem.payload, doneItem.match, 0).catch((err) => {
              console.warn('[SyncQueue] markSynced error:', err);
            });
          }
        }
      } finally {
        isProcessing = false;
        activeProcessPromise = null;
      }
    };

    activeProcessPromise = runProcess();
    return activeProcessPromise;
  },
};

// Auto-sync trigger on returning to app (e.g. after toggling Wi-Fi in Android status bar / settings)
const syncQueueAppStateSub = AppState.addEventListener('change', (nextState) => {
  if (nextState === 'active') {
    syncQueue.process().catch((err) => console.warn('[SyncQueue] Active resume sync error:', err));
  }
});

// Auto-sync trigger for Web platforms
const handleWebOnline = () => {
  syncQueue.process().catch((err) => console.warn('[SyncQueue] Web online sync error:', err));
};

if (Platform.OS === 'web' && typeof window !== 'undefined') {
  window.addEventListener('online', handleWebOnline);
}

/** Disposes module-level AppState/online listeners and heartbeat timers. */
export function disposeSyncQueueListeners(): void {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  syncQueueAppStateSub?.remove?.();
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.removeEventListener('online', handleWebOnline);
  }
}
