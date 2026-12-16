/**
 * Web stub. expo-sqlite on web is alpha and requires wasm Metro support plus
 * COOP/COEP headers, which this project does not configure. On web the app keeps
 * using the storage-backed queue and snapshot cache.
 */
export function getLocalDb(): Promise<null> {
  return Promise.resolve(null);
}

export async function runInTransaction(
  _db: never,
  fn: (conn: never) => Promise<void>
): Promise<void> {
  await fn(_db);
}

export type LocalDb = never;
