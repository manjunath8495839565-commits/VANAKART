import { useEffect } from 'react';
import {
  CloudUpload,
  Globe,
  HelpCircle,
  LogOut,
  Package,
  PlusCircle,
  ShoppingBag,
  User,
  Volume2,
} from 'lucide-react';
import { ArtisanSummary } from '../services/api';
import { LanguageCode, t } from '../services/i18n';
import { voiceEngine } from '../services/voiceEngine';

export type ScreenName =
  | 'language'
  | 'auth'
  | 'dashboard'
  | 'add_product'
  | 'my_products'
  | 'orders'
  | 'profile'
  | 'offline_queue';

interface DashboardPageProps {
  lang: LanguageCode;
  artisan: ArtisanSummary;
  pendingOfflineCount: number;
  onNavigate: (screen: ScreenName) => void;
  onLogout: () => void;
}

export function DashboardPage({
  lang,
  artisan,
  pendingOfflineCount,
  onNavigate,
  onLogout,
}: DashboardPageProps) {
  useEffect(() => {
    void voiceEngine.speakPrompt('dashboard_intro', lang);
  }, [lang]);

  const explain = (text: string) => {
    void voiceEngine.speakDynamic(text, lang);
  };

  return (
    <div className="screen-main">
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: '0.88rem', color: '#4b554b', fontWeight: 700 }}>
            ID: {artisan.artisan_code}
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 800 }}>
            {artisan.display_name}
          </div>
        </div>
        {artisan.village && <span className="status-pill">{artisan.village}</span>}
      </div>

      <div className="dashboard-grid">
        <div className="dash-tile-wrap featured">
          <button
            type="button"
            className="dash-tile featured"
            onClick={() => onNavigate('add_product')}
          >
            <PlusCircle size={40} />
            <span>{t(lang, 'add_product')}</span>
          </button>
          <button
            type="button"
            className="tile-help-btn"
            aria-label={`Explain ${t(lang, 'add_product')}`}
            onClick={() => void voiceEngine.speakPrompt('add_photo_intro', lang)}
          >
            <Volume2 size={20} />
          </button>
        </div>

        <div className="dash-tile-wrap">
          <button
            type="button"
            className="dash-tile"
            onClick={() => onNavigate('my_products')}
          >
            <Package size={34} color="#1B5E20" />
            <span>{t(lang, 'my_products')}</span>
          </button>
          <button
            type="button"
            className="tile-help-btn"
            aria-label={`Explain ${t(lang, 'my_products')}`}
            onClick={() => void voiceEngine.speakPrompt('my_products_intro', lang)}
          >
            <Volume2 size={18} />
          </button>
        </div>

        <div className="dash-tile-wrap">
          <button
            type="button"
            className="dash-tile"
            onClick={() => onNavigate('orders')}
          >
            <ShoppingBag size={34} color="#B84A24" />
            <span>{t(lang, 'orders')}</span>
          </button>
          <button
            type="button"
            className="tile-help-btn"
            aria-label={`Explain ${t(lang, 'orders')}`}
            onClick={() => void voiceEngine.speakPrompt('orders_intro', lang)}
          >
            <Volume2 size={18} />
          </button>
        </div>

        <div className="dash-tile-wrap">
          <button
            type="button"
            className="dash-tile"
            onClick={() => onNavigate('profile')}
          >
            <User size={34} color="#1B5E20" />
            <span>{t(lang, 'my_profile')}</span>
          </button>
          <button
            type="button"
            className="tile-help-btn"
            aria-label={`Explain ${t(lang, 'my_profile')}`}
            onClick={() => void voiceEngine.speakPrompt('profile_intro', lang)}
          >
            <Volume2 size={18} />
          </button>
        </div>

        <div className="dash-tile-wrap">
          <button
            type="button"
            className="dash-tile"
            onClick={() => onNavigate('offline_queue')}
          >
            <CloudUpload size={34} color="#92400E" />
            <span>
              {t(lang, 'offline_queue')}
              {pendingOfflineCount > 0 ? ` (${pendingOfflineCount})` : ''}
            </span>
          </button>
          <button
            type="button"
            className="tile-help-btn"
            aria-label={`Explain ${t(lang, 'offline_queue')}`}
            onClick={() => void voiceEngine.speakPrompt('offline_queue_intro', lang)}
          >
            <Volume2 size={18} />
          </button>
        </div>

        <div className="dash-tile-wrap">
          <button
            type="button"
            className="dash-tile"
            onClick={() => onNavigate('language')}
          >
            <Globe size={32} color="#1B5E20" />
            <span>{t(lang, 'change_language')}</span>
          </button>
          <button
            type="button"
            className="tile-help-btn"
            aria-label={`Explain ${t(lang, 'change_language')}`}
            onClick={() => void voiceEngine.speakPrompt('lang_select_intro', lang)}
          >
            <Volume2 size={18} />
          </button>
        </div>

        <div className="dash-tile-wrap">
          <button
            type="button"
            className="dash-tile"
            onClick={() => void voiceEngine.speakPrompt('dashboard_intro', lang)}
          >
            <HelpCircle size={32} color="#1B5E20" />
            <span>{t(lang, 'repeat_help')}</span>
          </button>
        </div>
      </div>

      <button
        type="button"
        className="btn btn-danger"
        onClick={() => {
          explain(t(lang, 'logout'));
          onLogout();
        }}
      >
        <LogOut size={22} /> {t(lang, 'logout')}
      </button>
    </div>
  );
}
