import {getCurrentLanguage} from '../i18n';
import {AppLanguage} from '../types/stremio';

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '0:00';
  }
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  if (hours > 0) {
    return `${hours}:${pad(mins)}:${pad(secs)}`;
  }
  return `${mins}:${pad(secs)}`;
}

const LANG_MAPS: Record<AppLanguage, Record<string, string>> = {
  en: {
    spa: 'Spanish',
    es: 'Spanish',
    esp: 'Spanish',
    'es-es': 'Spanish (Spain)',
    'es-419': 'Spanish (Latin America)',
    lat: 'Spanish (Latin America)',
    eng: 'English',
    en: 'English',
    'en-us': 'English (US)',
    'en-gb': 'English (UK)',
    por: 'Portuguese',
    pob: 'Portuguese (BR)',
    pt: 'Portuguese',
    fre: 'French',
    fra: 'French',
    fr: 'French',
    ger: 'German',
    deu: 'German',
    de: 'German',
    ita: 'Italian',
    it: 'Italian',
    jpn: 'Japanese',
    ja: 'Japanese',
    kor: 'Korean',
    ko: 'Korean',
    rus: 'Russian',
    ru: 'Russian',
    dut: 'Dutch',
    nld: 'Dutch',
    pol: 'Polish',
    tur: 'Turkish',
    ara: 'Arabic',
    chi: 'Chinese',
    zho: 'Chinese',
    cat: 'Catalan',
    ca: 'Catalan',
    glg: 'Galician',
    baq: 'Basque',
    eus: 'Basque',
    und: 'Unknown',
  },
  es: {
    spa: 'Español',
    es: 'Español',
    esp: 'Español',
    'es-es': 'Español (España)',
    'es-419': 'Español Latino',
    lat: 'Español Latino',
    eng: 'Inglés',
    en: 'Inglés',
    'en-us': 'Inglés (US)',
    'en-gb': 'Inglés (UK)',
    por: 'Portugués',
    pob: 'Portugués (BR)',
    pt: 'Portugués',
    fre: 'Francés',
    fra: 'Francés',
    fr: 'Francés',
    ger: 'Alemán',
    deu: 'Alemán',
    de: 'Alemán',
    ita: 'Italiano',
    it: 'Italiano',
    jpn: 'Japonés',
    ja: 'Japonés',
    kor: 'Coreano',
    ko: 'Coreano',
    rus: 'Ruso',
    ru: 'Ruso',
    dut: 'Neerlandés',
    nld: 'Neerlandés',
    pol: 'Polaco',
    tur: 'Turco',
    ara: 'Árabe',
    chi: 'Chino',
    zho: 'Chino',
    cat: 'Catalán',
    ca: 'Catalán',
    glg: 'Gallego',
    baq: 'Euskera',
    eus: 'Euskera',
    und: 'Desconocido',
  },
  fr: {
    spa: 'Espagnol',
    es: 'Espagnol',
    esp: 'Espagnol',
    'es-es': 'Espagnol (Espagne)',
    'es-419': 'Espagnol (Amérique latine)',
    lat: 'Espagnol (Amérique latine)',
    eng: 'Anglais',
    en: 'Anglais',
    'en-us': 'Anglais (US)',
    'en-gb': 'Anglais (UK)',
    por: 'Portugais',
    pob: 'Portugais (BR)',
    pt: 'Portugais',
    fre: 'Français',
    fra: 'Français',
    fr: 'Français',
    ger: 'Allemand',
    deu: 'Allemand',
    de: 'Allemand',
    ita: 'Italien',
    it: 'Italien',
    jpn: 'Japonais',
    ja: 'Japonais',
    kor: 'Coréen',
    ko: 'Coréen',
    rus: 'Russe',
    ru: 'Russe',
    dut: 'Néerlandais',
    nld: 'Néerlandais',
    pol: 'Polonais',
    tur: 'Turc',
    ara: 'Arabe',
    chi: 'Chinois',
    zho: 'Chinois',
    cat: 'Catalan',
    ca: 'Catalan',
    glg: 'Galicien',
    baq: 'Basque',
    eus: 'Basque',
    und: 'Inconnu',
  },
};

export function getLanguageName(
  code?: string,
  lang: AppLanguage = getCurrentLanguage(),
): string {
  const dict = LANG_MAPS[lang] || LANG_MAPS.en;
  if (!code) {
    return dict.und;
  }
  const normalized = code.trim().toLowerCase();
  return dict[normalized] || code.toUpperCase();
}

export function isSpanishLang(code?: string): boolean {
  const c = (code || '').trim().toLowerCase();
  return (
    c === 'spa' ||
    c === 'es' ||
    c === 'esp' ||
    c === 'lat' ||
    c.startsWith('es-')
  );
}

export function isEnglishLang(code?: string): boolean {
  const c = (code || '').trim().toLowerCase();
  return c === 'eng' || c === 'en' || c.startsWith('en-');
}

export function isFrenchLang(code?: string): boolean {
  const c = (code || '').trim().toLowerCase();
  return c === 'fre' || c === 'fra' || c === 'fr' || c.startsWith('fr-');
}

export function isPortugueseLang(code?: string): boolean {
  const c = (code || '').trim().toLowerCase();
  return c === 'por' || c === 'pob' || c === 'pt' || c.startsWith('pt-');
}

export function matchesPreferredLang(
  code: string | undefined,
  preferred: string,
): boolean {
  const c = (code || '').trim().toLowerCase();
  const pref = preferred.trim().toLowerCase();
  if (!c || !pref) {
    return false;
  }
  if (c === pref) {
    return true;
  }
  if (isSpanishLang(pref)) {
    return isSpanishLang(c);
  }
  if (isEnglishLang(pref)) {
    return isEnglishLang(c);
  }
  if (isFrenchLang(pref)) {
    return isFrenchLang(c);
  }
  if (isPortugueseLang(pref)) {
    return isPortugueseLang(c);
  }
  return false;
}

export interface ParsedStreamMetadata {
  resolution?: '4K' | '1080p' | '720p' | 'SD';
  isCached: boolean;
  sizeLabel?: string;
  seeders?: number;
  badges: string[];
}

export function extractStreamBadges(text: string): string[] {
  const badges: string[] = [];
  const pushUnique = (label: string) => {
    if (!badges.includes(label)) {
      badges.push(label);
    }
  };

  if (/\b(2160p|4k|uhd)\b/i.test(text)) {
    pushUnique('4K');
  } else if (/\b1080p\b/i.test(text)) {
    pushUnique('1080p');
  } else if (/\b720p\b/i.test(text)) {
    pushUnique('720p');
  }

  if (/(\bDV\b|dolby[\s._-]*vision)/i.test(text)) {
    pushUnique('DV');
  }
  if (/\bHDR(10\+?)?\b/i.test(text)) {
    pushUnique('HDR');
  }
  if (/\b(hevc|x265|h\.?265)\b/i.test(text)) {
    pushUnique('HEVC');
  }
  if (/\batmos\b/i.test(text)) {
    pushUnique('Atmos');
  } else if (/\b(5\.1|ddp?5\.1|eac3)\b/i.test(text)) {
    pushUnique('5.1');
  }

  if (/(\bRD\+|\[RD\+?\]|real[\s._-]*debrid)/i.test(text)) {
    pushUnique('RD+');
  }
  if (/(\bTB\+|\[TB\+?\]|torbox)/i.test(text)) {
    pushUnique('TB+');
  }
  if (/(\bAD\+|\[AD\+?\]|alldebrid)/i.test(text)) {
    pushUnique('AD+');
  }
  if (/(\bPM\+|\[PM\+?\]|premiumize)/i.test(text)) {
    pushUnique('PM+');
  }

  const sizeMatch = text.match(/(\d+(?:[.,]\d+)?\s*(?:GB|MB))/i);
  if (sizeMatch) {
    pushUnique(sizeMatch[1].replace(',', '.').toUpperCase());
  }

  return badges.slice(0, 6);
}

export function parseStreamMetadata(text: string): ParsedStreamMetadata {
  let resolution: ParsedStreamMetadata['resolution'];
  if (/\b(2160p|4k|uhd)\b/i.test(text)) {
    resolution = '4K';
  } else if (/\b1080p\b/i.test(text)) {
    resolution = '1080p';
  } else if (/\b720p\b/i.test(text)) {
    resolution = '720p';
  } else if (/\b(480p|360p|sd|cam|hdcam|ts)\b/i.test(text)) {
    resolution = 'SD';
  }

  const isCached =
    text.includes('⚡') ||
    /(\[(?:RD|TB|AD|PM|DL|ED|OC)\+\]|\b(?:RD|TB|AD|PM|DL|ED|OC)\+|\b(?:instant|cached)\b)/i.test(
      text,
    );

  const sizeMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(GB|MB)/i);
  const sizeLabel = sizeMatch
    ? `${sizeMatch[1].replace(',', '.')} ${sizeMatch[2].toUpperCase()}`
    : undefined;

  let seeders: number | undefined;
  const seederIconMatch = text.match(/👤\s*(\d+)/);
  const seederWordMatch = text.match(/\b(\d+)\s*seed(?:er)?s?\b/i);
  const rawSeed = seederIconMatch?.[1] || seederWordMatch?.[1];
  if (rawSeed) {
    const parsedSeed = Number(rawSeed);
    if (Number.isFinite(parsedSeed) && parsedSeed >= 0) {
      seeders = parsedSeed;
    }
  }

  const techBadges: string[] = [];
  const pushBadge = (label: string) => {
    if (!techBadges.includes(label)) {
      techBadges.push(label);
    }
  };
  if (/(\bDV\b|dolby[\s._-]*vision)/i.test(text)) {
    pushBadge('DV');
  }
  if (/\bHDR(10\+?)?\b/i.test(text)) {
    pushBadge('HDR');
  }
  if (/\b(hevc|x265|h\.?265)\b/i.test(text)) {
    pushBadge('HEVC');
  }
  if (/\batmos\b/i.test(text)) {
    pushBadge('Atmos');
  } else if (/\b(5\.1|ddp?5\.1|eac3)\b/i.test(text)) {
    pushBadge('5.1');
  }
  if (/(\bRD\+|\[RD\+?\]|real[\s._-]*debrid)/i.test(text)) {
    pushBadge('RD+');
  }
  if (/(\bTB\+|\[TB\+?\]|torbox)/i.test(text)) {
    pushBadge('TB+');
  }
  if (/(\bAD\+|\[AD\+?\]|alldebrid)/i.test(text)) {
    pushBadge('AD+');
  }
  if (/(\bPM\+|\[PM\+?\]|premiumize)/i.test(text)) {
    pushBadge('PM+');
  }

  return {
    resolution,
    isCached,
    sizeLabel,
    seeders,
    badges: techBadges.slice(0, 6),
  };
}
