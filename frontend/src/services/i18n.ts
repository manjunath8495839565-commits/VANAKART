import translations from '../i18n/translations.json';

export type LanguageCode = 'en' | 'kn' | 'hi' | 'ml' | 'te';

export interface LanguageOption {
  code: LanguageCode;
  englishName: string;
  nativeName: string;
  displayLabel: string;
  bcp47: string;
  reviewStatus: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  {
    code: 'en',
    englishName: 'English',
    nativeName: 'ENG',
    displayLabel: 'English — ENG',
    bcp47: 'en-IN',
    reviewStatus: 'VERIFIED_EN',
  },
  {
    code: 'kn',
    englishName: 'Kannada',
    nativeName: 'ಕನ್ನಡ',
    displayLabel: 'Kannada — ಕನ್ನಡ',
    bcp47: 'kn-IN',
    reviewStatus: 'DRAFT_NEEDS_NATIVE_REVIEW',
  },
  {
    code: 'hi',
    englishName: 'Hindi',
    nativeName: 'हिन्दी',
    displayLabel: 'Hindi — हिन्दी',
    bcp47: 'hi-IN',
    reviewStatus: 'DRAFT_NEEDS_NATIVE_REVIEW',
  },
  {
    code: 'ml',
    englishName: 'Malayalam',
    nativeName: 'മലയാളം',
    displayLabel: 'Malayalam — മലയാളം',
    bcp47: 'ml-IN',
    reviewStatus: 'DRAFT_NEEDS_NATIVE_REVIEW',
  },
  {
    code: 'te',
    englishName: 'Telugu',
    nativeName: 'తెలుగు',
    displayLabel: 'Telugu — తెలుగు',
    bcp47: 'te-IN',
    reviewStatus: 'DRAFT_NEEDS_NATIVE_REVIEW',
  },
];

export const CRAFT_CATEGORIES = [
  'Bamboo & Cane',
  'Handloom & Textiles',
  'Pottery & Terracotta',
  'Woodcraft',
  'Tribal Jewellery',
  'Forest Produce & Honey',
  'Painting & Folk Art',
  'Metal Craft',
  'Other Handcrafted',
] as const;

export const PRODUCT_UNITS = ['piece', 'kg', 'g', 'litre', 'bundle', 'set'] as const;

type UiKeys = keyof typeof translations.ui.en;
export type VoicePromptKey = keyof typeof translations.voice_prompts.en;

export function t(lang: LanguageCode, key: UiKeys): string {
  const dict = translations.ui[lang] || translations.ui.en;
  return dict[key] || translations.ui.en[key] || key;
}

export function getVoicePromptText(lang: LanguageCode, key: VoicePromptKey): string {
  const dict = translations.voice_prompts[lang] || translations.voice_prompts.en;
  return dict[key] || translations.voice_prompts.en[key] || '';
}

export function getStoredLanguage(): LanguageCode | null {
  try {
    const val = localStorage.getItem('vanakart_lang');
    if (val === 'en' || val === 'kn' || val === 'hi' || val === 'ml' || val === 'te') {
      return val;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function saveStoredLanguage(lang: LanguageCode): void {
  try {
    localStorage.setItem('vanakart_lang', lang);
  } catch {
    // ignore storage errors
  }
}

export function buildLocalizedSummarySpeech(
  lang: LanguageCode,
  hasPhoto: boolean,
  price: string,
  qty: string,
  unit: string
): string {
  const unitKey = (`unit_${unit}` in translations.ui.en ? `unit_${unit}` : 'unit_piece') as UiKeys;
  const unitSpoken = t(lang, unitKey);
  const p = price || '0';
  const q = qty || '0';

  switch (lang) {
    case 'kn':
      return `${
        hasPhoto ? 'ನಿಮ್ಮ ಉತ್ಪನ್ನದ ಫೋಟೋ ಸಿದ್ಧವಾಗಿದೆ.' : 'ಫೋಟೋ ಸೇರಿಸಲಾಗಿಲ್ಲ.'
      } ಬೆಲೆ ${p} ರೂಪಾಯಿ. ಸಂಖ್ಯೆ ${q} ${unitSpoken}. ಪ್ರಕಟಿಸಲು ಹಸಿರು ಬಟನ್ ಒತ್ತಿ, ಅಥವಾ ರದ್ದು ಮಾಡಲು ಕೆಂಪು ಬಟನ್ ಒತ್ತಿ.`;
    case 'hi':
      return `${
        hasPhoto ? 'आपके उत्पाद की फोटो तैयार है।' : 'फोटो नहीं जोड़ी गई है।'
      } कीमत ${p} रुपये है। संख्या ${q} ${unitSpoken} है। आगे बढ़ने के लिए हरा बटन दबाएं, या रद्द करने के लिए लाल बटन दबाएं।`;
    case 'ml':
      return `${
        hasPhoto ? 'നിങ്ങളുടെ ഉൽപ്പന്നത്തിന്റെ ഫോട്ടോ തയ്യാറാണ്.' : 'ഫോട്ടോ ചേർത്തിട്ടില്ല.'
      } വില ${p} രൂപ. എണ്ണം ${q} ${unitSpoken}. പ്രസിദ്ധീകരിക്കാൻ പച്ച ബട്ടൺ തൊടുക, അല്ലെങ്കിൽ റദ്ദാക്കാൻ ചുവപ്പ് ബട്ടൺ തൊടുക.`;
    case 'te':
      return `${
        hasPhoto ? 'మీ ఉత్పత్తి ఫోటో సిద్ధంగా ఉంది.' : 'ఫోటో జతచేయలేదు.'
      } ధర ${p} రూపాయలు. సంఖ్య ${q} ${unitSpoken}. ప్రచురించడానికి ఆకుపచ్చ బటన్ నొక్కండి, లేదా రద్దు చేయడానికి ఎరుపు బటన్ నొక్కండి.`;
    default:
      return `${
        hasPhoto ? 'Your product photo is ready.' : 'No photo added.'
      } Price is ${p} rupees. Quantity is ${q} ${unitSpoken}. Tap green to Proceed, or red to Withdraw.`;
  }
}
