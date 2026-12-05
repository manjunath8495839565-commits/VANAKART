import { useEffect, useState } from 'react';
import { CloudUpload, RefreshCw, Trash2 } from 'lucide-react';
import { ArtisanSummary, api } from '../services/api';
import { LanguageCode, t } from '../services/i18n';
import {
  OfflineCaptureItem,
  deleteOfflineCapture,
  listOfflineCaptures,
  updateOfflineCapture,
} from '../services/offlineQueue';
import { voiceEngine } from '../services/voiceEngine';

interface OfflineQueuePageProps {
  lang: LanguageCode;
  artisan: ArtisanSummary;
  isOnline: boolean;
  onSyncCompleted: () => void;
}

export async function syncPendingItemsForArtisan(artisanCode: string): Promise<number> {
  const items = await listOfflineCaptures(artisanCode);
  let syncedCount = 0;

  for (const item of items) {
    if (item.status === 'synced') continue;
    await updateOfflineCapture(item.idempotencyKey, {
      status: 'syncing',
      attempts: item.attempts + 1,
      errorMessage: undefined,
    });

    try {
      const fd = new FormData();
      fd.append('idempotency_key', item.idempotencyKey);
      fd.append('source_language', item.sourceLanguage);
      fd.append('unit', item.unit || 'piece');
      if (item.titleEn) fd.append('title_en', item.titleEn);
      if (item.category) fd.append('category', item.category);
      if (item.priceInr != null) fd.append('price_inr', String(item.priceInr));
      if (item.quantity != null) fd.append('quantity', String(item.quantity));
      if (item.imageBlob) fd.append('image', item.imageBlob, 'offline-photo.jpg');
      if (item.audioBlob) {
        const ext = item.audioBlob.type.includes('mp4') ? 'm4a' : 'webm';
        fd.append('audio', item.audioBlob, `offline-voice.${ext}`);
      }

      const product = await api.syncOfflineCapture(fd);
      await updateOfflineCapture(item.idempotencyKey, {
        status: 'synced',
        resultingProductId: product.id,
        errorMessage: undefined,
      });
      syncedCount += 1;
    } catch (err) {
      await updateOfflineCapture(item.idempotencyKey, {
        status: 'failed',
        errorMessage: err instanceof Error ? err.message : 'Sync failed',
      });
    }
  }

  return syncedCount;
}

export function OfflineQueuePage({
  lang,
  artisan,
  isOnline,
  onSyncCompleted,
}: OfflineQueuePageProps) {
  const [items, setItems] = useState<OfflineCaptureItem[]>([]);
  const [syncing, setSyncing] = useState(false);

  const load = async () => {
    const rows = await listOfflineCaptures(artisan.artisan_code);
    setItems(rows);
  };

  useEffect(() => {
    void load();
    void voiceEngine.speakPrompt('offline_queue_intro', lang);
    const onSyncUpdate = () => {
      void load();
    };
    window.addEventListener('vanakart-sync-updated', onSyncUpdate);
    return () => window.removeEventListener('vanakart-sync-updated', onSyncUpdate);
  }, [artisan.artisan_code, lang]);

  const handleManualSync = async () => {
    if (!isOnline) {
      void voiceEngine.speakPrompt('err_network', lang);
      return;
    }
    setSyncing(true);
    try {
      const count = await syncPendingItemsForArtisan(artisan.artisan_code);
      await load();
      if (count > 0) {
        void voiceEngine.speakPrompt('msg_sync_success', lang);
      }
      onSyncCompleted();
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="screen-main">
      <h1 style={{ margin: 0, fontSize: '1.3rem' }}>{t(lang, 'offline_queue')}</h1>

      <button
        type="button"
        className="btn btn-primary"
        disabled={syncing || !isOnline}
        onClick={() => void handleManualSync()}
      >
        <RefreshCw size={20} /> {syncing ? t(lang, 'sync_syncing') : t(lang, 'sync_now')}
      </button>

      {items.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 24 }}>
          <CloudUpload size={40} color="#4b554b" />
          <p style={{ fontWeight: 700 }}>No offline captures stored on this phone.</p>
        </div>
      ) : (
        items.map((item) => (
          <div key={item.idempotencyKey} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong>{new Date(item.createdAt).toLocaleString()}</strong>
              <span className={`status-pill ${item.status === 'synced' ? 'published' : item.status === 'failed' ? 'failed' : ''}`}>
                {item.status === 'pending_sync' && t(lang, 'sync_pending')}
                {item.status === 'syncing' && t(lang, 'sync_syncing')}
                {item.status === 'synced' && t(lang, 'sync_synced')}
                {item.status === 'failed' && t(lang, 'sync_failed')}
              </span>
            </div>

            <div>
              Language: {item.sourceLanguage} · Photo: {item.imageBlob ? 'Saved' : 'None'} · Voice:{' '}
              {item.audioBlob ? 'Saved' : 'None'}
            </div>

            {item.errorMessage && <div className="error-box">{item.errorMessage}</div>}

            {item.status === 'synced' && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={async () => {
                  await deleteOfflineCapture(item.idempotencyKey);
                  await load();
                  onSyncCompleted();
                }}
              >
                <Trash2 size={18} /> Clear Synced Item
              </button>
            )}
          </div>
        ))
      )}
    </div>
  );
}
