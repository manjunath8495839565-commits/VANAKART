import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { App } from './App';
import { LANGUAGE_OPTIONS, getVoicePromptText, t } from './services/i18n';

describe('VanaKart Localization & Core UI', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ code: 'NOT_AUTHENTICATED' }),
      })
    );
  });

  it('shows all 5 languages on the first screen in English', () => {
    render(<App />);
    expect(screen.getByText('Welcome to VanaKart')).toBeInTheDocument();
    for (const opt of LANGUAGE_OPTIONS) {
      expect(screen.getByText(opt.displayLabel)).toBeInTheDocument();
    }
  });

  it('switches UI labels and voice prompts across all 5 languages', () => {
    for (const opt of LANGUAGE_OPTIONS) {
      expect(t(opt.code, 'add_product').length).toBeGreaterThan(0);
      expect(getVoicePromptText(opt.code, 'dashboard_intro').length).toBeGreaterThan(10);
    }
  });

  it('persists selected language and opens Artisan Login screen', () => {
    render(<App />);
    fireEvent.click(screen.getByText('Kannada — ಕನ್ನಡ'));
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));
    expect(screen.getByRole('heading', { name: 'ಕುಶಲಕರ್ಮಿ ಲಾಗಿನ್' })).toBeInTheDocument();
    expect(localStorage.getItem('vanakart_lang')).toBe('kn');
  });
});
