import { useCallback, useEffect, useState } from 'react';
import { TopShell } from './components/TopShell';
import { AddProductPage } from './pages/AddProductPage';
import { DashboardPage, ScreenName } from './pages/DashboardPage';
import { LanguageSelectPage } from './pages/LanguageSelectPage';
import { MyProductsPage } from './pages/MyProductsPage';
import { OfflineQueuePage, syncPendingItemsForArtisan } from './pages/OfflineQueuePage';
import { OrdersPage } from './pages/OrdersPage';
import { PinAuthPage } from './pages/PinAuthPage';
import { ProfilePage } from './pages/ProfilePage';
import { ArtisanSummary, api } from './services/api';
import {
  LanguageCode,
  getStoredLanguage,
  saveStoredLanguage,
  t,
} from './services/i18n';
import { listOfflineCaptures } from './services/offlineQueue';
import { VoiceStatus, voiceEngine } from './services/voiceEngine';

export function App() {
  const storedLang = getStoredLanguage();
  const [lang, setLang] = useState<LanguageCode>(storedLang || 'en');
  const [screen, setScreen] = useState<ScreenName>(storedLang ? 'auth' : 'language');
  const [artisan, setArtisan] = useState<ArtisanSummary | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>({
    isSpeaking: false,
    isMuted: false,
    activeCaption: '',
    dynamicTtsSupported: false,
    playbackMode: 'idle',
  });
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);

  const refreshOfflineCount = useCallback(async (code?: string) => {
    const items = await listOfflineCaptures(code);
    setPendingOfflineCount(items.filter((i) => i.status !== 'synced').length);
  }, []);

  useEffect(() => {
    const unsub = voiceEngine.subscribe(setVoiceStatus);
    return unsub;
  }, []);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      if (artisan) {
        void syncPendingItemsForArtisan(artisan.artisan_code).then((cnt) => {
          void refreshOfflineCount(artisan.artisan_code);
          if (cnt > 0) {
            void voiceEngine.speakPrompt('msg_sync_success', lang);
          }
        });
      }
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [artisan, lang, refreshOfflineCount]);

  useEffect(() => {
    // Check existing session cookie on startup
    void api
      .me()
      .then((me) => {
        setArtisan(me);
        setLang(me.preferred_language);
        saveStoredLanguage(me.preferred_language);
        setScreen('dashboard');
        void refreshOfflineCount(me.artisan_code);
      })
      .catch(() => {
        // Not logged in yet
      });
  }, [refreshOfflineCount]);

  const handleLanguageSelect = (code: LanguageCode) => {
    setLang(code);
    saveStoredLanguage(code);
  };

  const handleLanguageConfirm = () => {
    saveStoredLanguage(lang);
    if (artisan) {
      void api.updateProfile({ preferred_language: lang }).then((updated) => {
        setArtisan(updated);
      }).catch(() => {});
      setScreen('dashboard');
    } else {
      setScreen('auth');
    }
  };

  const handleRepeatScreenVoice = () => {
    voiceEngine.unlockAudio();
    const map: Record<ScreenName, Parameters<typeof voiceEngine.speakPrompt>[0]> = {
      language: 'lang_select_intro',
      auth: 'auth_intro',
      dashboard: 'dashboard_intro',
      add_product: 'add_photo_intro',
      my_products: 'my_products_intro',
      orders: 'orders_intro',
      profile: 'profile_intro',
      offline_queue: 'offline_queue_intro',
    };
    void voiceEngine.speakPrompt(map[screen], lang);
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore offline logout
    }
    setArtisan(null);
    setScreen('auth');
  };

  const canGoBack =
    (artisan && screen !== 'dashboard') || (!artisan && screen === 'auth');

  const handleBack = () => {
    voiceEngine.stop();
    if (artisan) {
      setScreen('dashboard');
    } else if (screen === 'auth') {
      setScreen('language');
    }
  };

  return (
    <div className="app-shell">
      <TopShell
        lang={lang}
        voiceStatus={voiceStatus}
        isOnline={isOnline}
        canGoBack={Boolean(canGoBack)}
        onBack={handleBack}
        onRepeatVoice={handleRepeatScreenVoice}
        onToggleMute={() => voiceEngine.toggleMute()}
        title={t(lang, 'app_name')}
      />

      {screen === 'language' && (
        <LanguageSelectPage
          selectedLang={lang}
          onSelect={handleLanguageSelect}
          onConfirm={handleLanguageConfirm}
        />
      )}

      {screen === 'auth' && (
        <PinAuthPage
          lang={lang}
          onAuthenticated={(me) => {
            setArtisan(me);
            setLang(me.preferred_language);
            saveStoredLanguage(me.preferred_language);
            void refreshOfflineCount(me.artisan_code);
            setScreen('dashboard');
          }}
          onChangeLanguage={() => setScreen('language')}
        />
      )}

      {screen === 'dashboard' && artisan && (
        <DashboardPage
          lang={lang}
          artisan={artisan}
          pendingOfflineCount={pendingOfflineCount}
          onNavigate={setScreen}
          onLogout={() => void handleLogout()}
        />
      )}

      {screen === 'add_product' && artisan && (
        <AddProductPage
          lang={lang}
          artisan={artisan}
          isOnline={isOnline}
          onPublished={() => setScreen('my_products')}
          onWithdrawn={() => setScreen('dashboard')}
          onSavedOffline={() => {
            void refreshOfflineCount(artisan.artisan_code);
            setScreen('offline_queue');
          }}
        />
      )}

      {screen === 'my_products' && artisan && <MyProductsPage lang={lang} />}

      {screen === 'orders' && artisan && <OrdersPage lang={lang} />}

      {screen === 'profile' && artisan && (
        <ProfilePage
          lang={lang}
          onUpdated={(updated, newLang) => {
            setArtisan(updated);
            setLang(newLang);
            saveStoredLanguage(newLang);
          }}
        />
      )}

      {screen === 'offline_queue' && artisan && (
        <OfflineQueuePage
          lang={lang}
          artisan={artisan}
          isOnline={isOnline}
          onSyncCompleted={() => void refreshOfflineCount(artisan.artisan_code)}
        />
      )}
    </div>
  );
}

export default App;
