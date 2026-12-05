import { openDB, IDBPDatabase } from 'idb';
import { LanguageCode } from './i18n';

export interface SavedArtisanCard {
  artisanCode: string;
  displayName: string;
  preferredLanguage: LanguageCode;
  village?: string | null;
  lastUsedAt: number;
}

export type SyncStatus = 'pending_sync' | 'syncing' | 'synced' | 'failed';

export interface OfflineCaptureItem {
  idempotencyKey: string;
  artisanCode: string;
  sourceLanguage: LanguageCode;
  titleEn?: string;
  category?: string;
  priceInr?: number;
  quantity?: number;
  unit: string;
  imageBlob?: Blob;
  audioBlob?: Blob;
  status: SyncStatus;
  errorMessage?: string;
  attempts: number;
  resultingProductId?: string;
  createdAt: number;
  updatedAt: number;
}

const DB_NAME = 'vanakart_offline_db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('saved_profiles')) {
          db.createObjectStore('saved_profiles', { keyPath: 'artisanCode' });
        }
        if (!db.objectStoreNames.contains('capture_queue')) {
          const store = db.createObjectStore('capture_queue', { keyPath: 'idempotencyKey' });
          store.createIndex('by_artisan', 'artisanCode');
          store.createIndex('by_status', 'status');
        }
      },
    });
  }
  return dbPromise;
}

export async function saveLocalProfileCard(card: SavedArtisanCard): Promise<void> {
  const db = await getDb();
  await db.put('saved_profiles', card);
}

export async function listLocalProfileCards(): Promise<SavedArtisanCard[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await getDb();
  const rows = (await db.getAll('saved_profiles')) as SavedArtisanCard[];
  return rows.sort((a, b) => b.lastUsedAt - a.lastUsedAt);
}

export async function enqueueOfflineCapture(item: OfflineCaptureItem): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await getDb();
  await db.put('capture_queue', item);
}

export async function listOfflineCaptures(artisanCode?: string): Promise<OfflineCaptureItem[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await getDb();
  const all = (await db.getAll('capture_queue')) as OfflineCaptureItem[];
  const filtered = artisanCode ? all.filter((x) => x.artisanCode === artisanCode) : all;
  return filtered.sort((a, b) => b.createdAt - a.createdAt);
}

export async function updateOfflineCapture(
  idempotencyKey: string,
  patch: Partial<OfflineCaptureItem>
): Promise<void> {
  const db = await getDb();
  const existing = (await db.get('capture_queue', idempotencyKey)) as OfflineCaptureItem | undefined;
  if (!existing) return;
  await db.put('capture_queue', { ...existing, ...patch, updatedAt: Date.now() });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('vanakart-sync-updated'));
  }
}

export async function deleteOfflineCapture(idempotencyKey: string): Promise<void> {
  const db = await getDb();
  await db.delete('capture_queue', idempotencyKey);
}
