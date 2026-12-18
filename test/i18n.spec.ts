import {
  detectDefaultLanguage,
  getCurrentLanguage,
  getDefaultSubtitleLang,
  getLanguageNativeLabel,
  isSupportedLanguageSetting,
  normalizeLanguage,
  resolveLanguage,
  setCurrentLanguage,
  SUPPORTED_LANGUAGES,
  t,
  translate,
  TRANSLATIONS,
} from '../src/i18n';
import {en, TranslationKey} from '../src/i18n/en';
import {es} from '../src/i18n/es';
import {fr} from '../src/i18n/fr';
import {LibraryItem} from '../src/types/stremio';
import {formatContinueWatchingBadge} from '../src/utils/continueWatching';
import {getLanguageName, matchesPreferredLang} from '../src/utils/format';

function extractPlaceholders(str: string): string[] {
  const matches = str.match(/\{[a-zA-Z0-9_]+\}/g);
  return matches ? [...new Set(matches)].sort() : [];
}

describe('i18n localization', () => {
  const previousLang = getCurrentLanguage();

  afterEach(() => {
    setCurrentLanguage(previousLang);
  });

  it('has identical, non-empty translation keys across en, es, and fr', () => {
    const enKeys = Object.keys(en).sort();
    const esKeys = Object.keys(es).sort();
    const frKeys = Object.keys(fr).sort();

    expect(SUPPORTED_LANGUAGES.map((l) => l.code)).toEqual(['en', 'es', 'fr']);
    expect(esKeys).toEqual(enKeys);
    expect(frKeys).toEqual(enKeys);

    for (const key of enKeys as TranslationKey[]) {
      expect(TRANSLATIONS.en[key].trim().length).toBeGreaterThan(0);
      expect(TRANSLATIONS.es[key].trim().length).toBeGreaterThan(0);
      expect(TRANSLATIONS.fr[key].trim().length).toBeGreaterThan(0);

      const expectedPlaceholders = extractPlaceholders(TRANSLATIONS.en[key]);
      expect(extractPlaceholders(TRANSLATIONS.es[key])).toEqual(
        expectedPlaceholders,
      );
      expect(extractPlaceholders(TRANSLATIONS.fr[key])).toEqual(
        expectedPlaceholders,
      );
    }
  });

  it('normalizes device locales and maps default subtitle languages', () => {
    expect(normalizeLanguage('es')).toBe('es');
    expect(normalizeLanguage('es-ES')).toBe('es');
    expect(normalizeLanguage('es_419')).toBe('es');
    expect(normalizeLanguage('fr')).toBe('fr');
    expect(normalizeLanguage('fr-FR')).toBe('fr');
    expect(normalizeLanguage('fr_CA')).toBe('fr');
    expect(normalizeLanguage('en')).toBe('en');
    expect(normalizeLanguage('en-US')).toBe('en');
    expect(normalizeLanguage('de-DE')).toBe('en');
    expect(normalizeLanguage('')).toBe('en');
    expect(normalizeLanguage(undefined)).toBe('en');
    expect(normalizeLanguage(null)).toBe('en');

    expect(getDefaultSubtitleLang('en')).toBe('eng');
    expect(getDefaultSubtitleLang('es')).toBe('spa');
    expect(getDefaultSubtitleLang('fr')).toBe('fre');
  });

  it('interpolates placeholders and tracks active module language', () => {
    expect(
      translate('en', 'addons.installSuccess', {name: 'Example Addon'}),
    ).toBe('Addon "Example Addon" installed successfully.');
    expect(
      translate('es', 'addons.installSuccess', {name: 'Example Addon'}),
    ).toBe('Addon "Example Addon" instalado correctamente.');
    expect(
      translate('fr', 'addons.installSuccess', {name: 'Example Addon'}),
    ).toBe('Addon « Example Addon » installé avec succès.');

    setCurrentLanguage('fr');
    expect(getCurrentLanguage()).toBe('fr');
    expect(t('nav.home')).toBe('Accueil');

    setCurrentLanguage('en');
    expect(t('nav.home')).toBe('Home');

    expect(isSupportedLanguageSetting('auto')).toBe(true);
    expect(isSupportedLanguageSetting('fr')).toBe(true);
    expect(isSupportedLanguageSetting('de')).toBe(false);

    expect(resolveLanguage('en')).toBe('en');
    expect(resolveLanguage('es')).toBe('es');
    expect(resolveLanguage('fr')).toBe('fr');
    expect(resolveLanguage('auto')).toBe(detectDefaultLanguage());

    setCurrentLanguage('auto');
    expect(getCurrentLanguage()).toBe(detectDefaultLanguage());

    expect(getLanguageNativeLabel('en')).toBe('English');
    expect(getLanguageNativeLabel('es')).toBe('Español');
    expect(getLanguageNativeLabel('fr')).toBe('Français');
  });

  it('localizes audio/subtitle language names and matches preferred language families', () => {
    expect(getLanguageName('eng', 'en')).toBe('English');
    expect(getLanguageName('eng', 'es')).toBe('Inglés');
    expect(getLanguageName('eng', 'fr')).toBe('Anglais');

    expect(getLanguageName('fre', 'en')).toBe('French');
    expect(getLanguageName('fra', 'es')).toBe('Francés');
    expect(getLanguageName('fr', 'fr')).toBe('Français');

    expect(getLanguageName(undefined, 'en')).toBe('Unknown');
    expect(getLanguageName('und', 'es')).toBe('Desconocido');
    expect(getLanguageName('und', 'fr')).toBe('Inconnu');

    expect(matchesPreferredLang('en-US', 'eng')).toBe(true);
    expect(matchesPreferredLang('lat', 'spa')).toBe(true);
    expect(matchesPreferredLang('fr-CA', 'fre')).toBe(true);
    expect(matchesPreferredLang('pob', 'por')).toBe(true);
    expect(matchesPreferredLang('eng', 'fre')).toBe(false);
  });

  it('formats Continue Watching badges across en, es, and fr', () => {
    const movieStart: LibraryItem = {
      _id: 'tt1',
      removed: true,
      temp: true,
      _ctime: '2026-01-01T00:00:00.000Z',
      _mtime: '2026-01-01T00:00:00.000Z',
      name: 'Movie',
      type: 'movie',
      state: {timeOffset: 2000, duration: 7200000},
    };
    const nextSeries: LibraryItem = {
      _id: 'tt2',
      removed: true,
      temp: true,
      _ctime: '2026-01-01T00:00:00.000Z',
      _mtime: '2026-01-01T00:00:00.000Z',
      name: 'Series',
      type: 'series',
      state: {
        timeOffset: 1,
        duration: 2400000,
        video_id: 'tt2:3:4',
      },
    };

    expect(formatContinueWatchingBadge(movieStart, 'en')).toBe('Resume');
    expect(formatContinueWatchingBadge(movieStart, 'es')).toBe('Reanudar');
    expect(formatContinueWatchingBadge(movieStart, 'fr')).toBe('Reprendre');

    expect(formatContinueWatchingBadge(nextSeries, 'en')).toBe('S3:E4 · Next');
    expect(formatContinueWatchingBadge(nextSeries, 'es')).toBe('T3:E4 · Sig.');
    expect(formatContinueWatchingBadge(nextSeries, 'fr')).toBe('S3:E4 · Suiv.');
  });
});
