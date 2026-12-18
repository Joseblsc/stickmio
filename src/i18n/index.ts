import {AppLanguage, AppLanguageSetting} from '../types/stremio';
import {en, TranslationKey} from './en';
import {es} from './es';
import {fr} from './fr';

export type {TranslationKey};

export const SUPPORTED_LANGUAGES: ReadonlyArray<{
  code: AppLanguage;
  label: string;
  shortLabel: string;
}> = [
  {code: 'en', label: 'English', shortLabel: 'EN'},
  {code: 'es', label: 'Español', shortLabel: 'ES'},
  {code: 'fr', label: 'Français', shortLabel: 'FR'},
];

export const TRANSLATIONS: Record<
  AppLanguage,
  Record<TranslationKey, string>
> = {
  en,
  es,
  fr,
};

export function isSupportedLanguage(value: unknown): value is AppLanguage {
  return value === 'en' || value === 'es' || value === 'fr';
}

export function isSupportedLanguageSetting(
  value: unknown,
): value is AppLanguageSetting {
  return value === 'auto' || isSupportedLanguage(value);
}

export function normalizeLanguage(locale?: string | null): AppLanguage {
  if (!locale || typeof locale !== 'string') {
    return 'en';
  }
  const normalized = locale.trim().toLowerCase().replace(/_/g, '-');
  if (normalized === 'es' || normalized.startsWith('es-')) {
    return 'es';
  }
  if (normalized === 'fr' || normalized.startsWith('fr-')) {
    return 'fr';
  }
  return 'en';
}

export function detectDefaultLanguage(): AppLanguage {
  try {
    if (
      typeof Intl !== 'undefined' &&
      typeof Intl.DateTimeFormat === 'function'
    ) {
      const locale = Intl.DateTimeFormat()?.resolvedOptions?.()?.locale;
      return normalizeLanguage(locale);
    }
    return 'en';
  } catch {
    return 'en';
  }
}

export function resolveLanguage(
  setting?: AppLanguageSetting | null,
): AppLanguage {
  if (isSupportedLanguage(setting)) {
    return setting;
  }
  return detectDefaultLanguage();
}

export function getLanguageNativeLabel(lang: AppLanguage): string {
  return SUPPORTED_LANGUAGES.find((item) => item.code === lang)?.label || 'English';
}

export function getDefaultSubtitleLang(lang: AppLanguage): string {
  if (lang === 'es') {
    return 'spa';
  }
  if (lang === 'fr') {
    return 'fre';
  }
  return 'eng';
}

let currentLanguage: AppLanguage = detectDefaultLanguage();

export function getCurrentLanguage(): AppLanguage {
  return currentLanguage;
}

export function setCurrentLanguage(setting: AppLanguageSetting): void {
  currentLanguage = resolveLanguage(setting);
}

export function translate(
  lang: AppLanguage,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
  let text = dict[key] ?? TRANSLATIONS.en[key] ?? key;
  if (params) {
    for (const paramKey of Object.keys(params)) {
      const placeholder = `{${paramKey}}`;
      const replacement = String(params[paramKey]);
      text = text.split(placeholder).join(replacement);
    }
  }
  return text;
}

export function t(
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  return translate(currentLanguage, key, params);
}
