import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage';
import {detectDefaultLanguage, getDefaultSubtitleLang} from '../i18n';
import {
  AddonDescriptor,
  AppSettings,
  LibraryItem,
  StremioSession,
} from '../types/stremio';

const KEYS = {
  SESSION: '@vegastremio:session',
  ADDONS: '@vegastremio:addons',
  DISABLED_ADDONS: '@vegastremio:disabled_addons',
  LIBRARY: '@vegastremio:library',
  SETTINGS: '@vegastremio:settings',
} as const;

const defaultLang = detectDefaultLanguage();

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'auto',
  preferredSubLang: getDefaultSubtitleLang(defaultLang),
  subtitleSize: 'medium',
  streamingServerUrl: '',
};

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) {
      return fallback;
    }
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJson<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage write errors on constrained environments.
  }
}

export const storage = {
  getSession: () => readJson<StremioSession | null>(KEYS.SESSION, null),
  setSession: (session: StremioSession | null) =>
    session
      ? writeJson(KEYS.SESSION, session)
      : AsyncStorage.removeItem(KEYS.SESSION),

  getAddons: () => readJson<AddonDescriptor[]>(KEYS.ADDONS, []),
  setAddons: (addons: AddonDescriptor[]) => writeJson(KEYS.ADDONS, addons),

  getDisabledAddons: () => readJson<string[]>(KEYS.DISABLED_ADDONS, []),
  setDisabledAddons: (urls: string[]) =>
    writeJson(KEYS.DISABLED_ADDONS, urls),

  getLibrary: () => readJson<LibraryItem[]>(KEYS.LIBRARY, []),
  setLibrary: (items: LibraryItem[]) => writeJson(KEYS.LIBRARY, items),

  getSettings: () => readJson<AppSettings>(KEYS.SETTINGS, DEFAULT_SETTINGS),
  setSettings: (settings: AppSettings) => writeJson(KEYS.SETTINGS, settings),
};
