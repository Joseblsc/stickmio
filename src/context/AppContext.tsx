import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  DEFAULT_ADDONS,
  fetchAddonManifest,
} from '../api/addonClient';
import {
  getAddonCollection,
  getLibraryItems,
  getUser,
  loginWithEmail,
  putLibraryItems,
  setAddonCollection,
} from '../api/stremioApi';
import {isSupportedLanguageSetting, setCurrentLanguage} from '../i18n';
import {DEFAULT_SETTINGS, storage} from '../storage/storage';
import {
  AddonDescriptor,
  AppSettings,
  LibraryItem,
  MetaDetail,
  StremioSession,
} from '../types/stremio';
import {
  findNextEpisodeVideoId,
  getContinueWatchingItems,
} from '../utils/continueWatching';

interface AppContextValue {
  ready: boolean;
  syncing: boolean;
  session: StremioSession | null;
  addons: AddonDescriptor[];
  enabledAddons: AddonDescriptor[];
  disabledUrls: string[];
  library: LibraryItem[];
  continueWatching: LibraryItem[];
  savedLibrary: LibraryItem[];
  settings: AppSettings;
  loginWithAuthKey: (authKey: string) => Promise<void>;
  loginWithCredentials: (email: string, password: string) => Promise<void>;
  loginAsGuest: () => Promise<void>;
  logout: () => Promise<void>;
  syncAccount: (overrideSession?: StremioSession) => Promise<void>;
  addManualAddonByUrl: (url: string) => Promise<AddonDescriptor>;
  removeAddon: (transportUrl: string) => Promise<void>;
  toggleAddonEnabled: (transportUrl: string) => Promise<void>;
  isInLibrary: (id: string) => boolean;
  toggleLibraryItem: (meta: MetaDetail) => Promise<void>;
  saveWatchProgress: (params: {
    meta: MetaDetail;
    videoId: string;
    timeOffset: number;
    duration: number;
  }) => Promise<void>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function mergeAddonsWithDefaults(
  list: AddonDescriptor[],
): AddonDescriptor[] {
  const result: AddonDescriptor[] = [];
  const seenUrls = new Set<string>();
  const seenIds = new Set<string>();

  for (const addon of list) {
    if (!addon?.transportUrl || !addon?.manifest?.id) {
      continue;
    }
    if (!seenUrls.has(addon.transportUrl)) {
      seenUrls.add(addon.transportUrl);
      seenIds.add(addon.manifest.id);
      result.push(addon);
    }
  }

  for (const fallback of DEFAULT_ADDONS) {
    if (
      !seenUrls.has(fallback.transportUrl) &&
      !seenIds.has(fallback.manifest.id)
    ) {
      seenUrls.add(fallback.transportUrl);
      seenIds.add(fallback.manifest.id);
      result.push(fallback);
    }
  }

  return result;
}

export const AppProvider: React.FC<{children: React.ReactNode}> = ({
  children,
}) => {
  const [ready, setReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [session, setSession] = useState<StremioSession | null>(null);
  const [addons, setAddons] = useState<AddonDescriptor[]>(DEFAULT_ADDONS);
  const [disabledUrls, setDisabledUrls] = useState<string[]>([]);
  const [library, setLibrary] = useState<LibraryItem[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const syncAccount = useCallback(
    async (overrideSession?: StremioSession) => {
      const activeSession = overrideSession ?? session;
      if (!activeSession || activeSession.isGuest || !activeSession.authKey) {
        return;
      }
      setSyncing(true);
      try {
        const [addonsRes, libraryRes] = await Promise.allSettled([
          getAddonCollection(activeSession.authKey),
          getLibraryItems(activeSession.authKey),
        ]);
        if (addonsRes.status === 'fulfilled') {
          const mergedAddons = mergeAddonsWithDefaults(addonsRes.value);
          setAddons(mergedAddons);
          await storage.setAddons(mergedAddons);
        }
        if (libraryRes.status === 'fulfilled') {
          setLibrary(libraryRes.value);
          await storage.setLibrary(libraryRes.value);
        }
      } finally {
        setSyncing(false);
      }
    },
    [session],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [
        savedSession,
        savedAddons,
        savedDisabled,
        savedLibrary,
        savedSettings,
      ] = await Promise.all([
        storage.getSession(),
        storage.getAddons(),
        storage.getDisabledAddons(),
        storage.getLibrary(),
        storage.getSettings(),
      ]);
      if (cancelled) {
        return;
      }
      const resolvedLanguageSetting = isSupportedLanguageSetting(
        savedSettings?.language,
      )
        ? savedSettings.language
        : DEFAULT_SETTINGS.language;
      const mergedSettings: AppSettings = {
        ...DEFAULT_SETTINGS,
        ...savedSettings,
        language: resolvedLanguageSetting,
      };
      setCurrentLanguage(resolvedLanguageSetting);
      setSession(savedSession);
      setAddons(mergeAddonsWithDefaults(savedAddons));
      setDisabledUrls(savedDisabled);
      setLibrary(savedLibrary);
      setSettings(mergedSettings);
      setReady(true);

      if (savedSession && !savedSession.isGuest && savedSession.authKey) {
        syncAccount(savedSession).catch(() => {
          // Keep cached data if offline on startup.
        });
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loginWithAuthKey = useCallback(
    async (authKey: string) => {
      const user = await getUser(authKey);
      const nextSession: StremioSession = {authKey, user, isGuest: false};
      setSession(nextSession);
      await storage.setSession(nextSession);
      await syncAccount(nextSession);
    },
    [syncAccount],
  );

  const loginWithCredentials = useCallback(
    async (email: string, password: string) => {
      const {authKey, user} = await loginWithEmail(email, password);
      const nextSession: StremioSession = {authKey, user, isGuest: false};
      setSession(nextSession);
      await storage.setSession(nextSession);
      await syncAccount(nextSession);
    },
    [syncAccount],
  );

  const loginAsGuest = useCallback(async () => {
    const guestSession: StremioSession = {
      authKey: '',
      isGuest: true,
      user: {
        _id: 'guest',
        email: 'guest',
      },
    };
    setSession(guestSession);
    setAddons((prev) => mergeAddonsWithDefaults(prev));
    await storage.setSession(guestSession);
  }, []);

  const logout = useCallback(async () => {
    setSession(null);
    setLibrary([]);
    setAddons(DEFAULT_ADDONS);
    setDisabledUrls([]);
    await Promise.all([
      storage.setSession(null),
      storage.setLibrary([]),
      storage.setAddons(DEFAULT_ADDONS),
      storage.setDisabledAddons([]),
    ]);
  }, []);

  const addManualAddonByUrl = useCallback(
    async (url: string): Promise<AddonDescriptor> => {
      const descriptor = await fetchAddonManifest(url);
      const next = mergeAddonsWithDefaults([
        ...addons.filter((a) => a.transportUrl !== descriptor.transportUrl),
        descriptor,
      ]);
      setAddons(next);
      setDisabledUrls((prev) => {
        const filtered = prev.filter((u) => u !== descriptor.transportUrl);
        storage.setDisabledAddons(filtered);
        return filtered;
      });
      await storage.setAddons(next);

      if (session && !session.isGuest && session.authKey) {
        try {
          await setAddonCollection(session.authKey, next);
        } catch {
          // Keep locally even if remote sync fails.
        }
      }
      return descriptor;
    },
    [addons, session],
  );

  const removeAddon = useCallback(
    async (transportUrl: string) => {
      const next = addons.filter((a) => a.transportUrl !== transportUrl);
      setAddons(next);
      await storage.setAddons(next);

      if (session && !session.isGuest && session.authKey) {
        try {
          await setAddonCollection(session.authKey, next);
        } catch {
          // Keep local removal.
        }
      }
    },
    [addons, session],
  );

  const toggleAddonEnabled = useCallback(async (transportUrl: string) => {
    setDisabledUrls((prev) => {
      const exists = prev.includes(transportUrl);
      const next = exists
        ? prev.filter((u) => u !== transportUrl)
        : [...prev, transportUrl];
      storage.setDisabledAddons(next);
      return next;
    });
  }, []);

  const isInLibrary = useCallback(
    (id: string) =>
      library.some((item) => item._id === id && !item.removed && !item.temp),
    [library],
  );

  const toggleLibraryItem = useCallback(
    async (meta: MetaDetail) => {
      const now = new Date().toISOString();
      const existing = library.find((item) => item._id === meta.id);
      const currentlySaved = Boolean(
        existing && !existing.removed && !existing.temp,
      );

      const updatedItem: LibraryItem = {
        _id: meta.id,
        removed: currentlySaved,
        temp: false,
        _ctime: existing?._ctime || now,
        _mtime: now,
        name: meta.name,
        type: meta.type,
        poster: meta.poster,
        posterShape: meta.posterShape || 'poster',
        background: meta.background,
        logo: meta.logo,
        year: meta.releaseInfo || meta.year,
        state: existing?.state || {
          timeOffset: 0,
          duration: 0,
          lastWatched: now,
          timesWatched: 0,
          flaggedWatched: 0,
        },
      };

      const nextLibrary = [
        updatedItem,
        ...library.filter((item) => item._id !== meta.id),
      ];
      setLibrary(nextLibrary);
      await storage.setLibrary(nextLibrary);

      if (session && !session.isGuest && session.authKey) {
        try {
          await putLibraryItems(session.authKey, [updatedItem]);
        } catch {
          // Offline fallback already persisted locally.
        }
      }
    },
    [library, session],
  );

  const saveWatchProgress = useCallback(
    async ({
      meta,
      videoId,
      timeOffset,
      duration,
    }: {
      meta: MetaDetail;
      videoId: string;
      timeOffset: number;
      duration: number;
    }) => {
      if (!Number.isFinite(timeOffset) || timeOffset < 0) {
        return;
      }
      const now = new Date().toISOString();
      const existing = library.find((item) => item._id === meta.id);
      const durationMs =
        Number.isFinite(duration) && duration > 0
          ? Math.round(duration * 1000)
          : existing?.state?.duration || 0;
      const offsetMs = Math.round(timeOffset * 1000);
      const completed = durationMs > 0 && offsetMs / durationMs >= 0.92;

      let nextVideoId = videoId;
      let nextTimeOffsetMs = Math.max(1000, offsetMs);
      if (completed) {
        if (meta.type === 'series') {
          const nextEpId = findNextEpisodeVideoId(meta, videoId);
          if (nextEpId) {
            nextVideoId = nextEpId;
            nextTimeOffsetMs = 1;
          } else {
            nextTimeOffsetMs = 0;
          }
        } else {
          nextTimeOffsetMs = 0;
        }
      }

      const updatedItem: LibraryItem = {
        _id: meta.id,
        removed: existing ? existing.removed : true,
        temp: existing ? existing.temp : true,
        _ctime: existing?._ctime || now,
        _mtime: now,
        name: meta.name,
        type: meta.type,
        poster: meta.poster,
        posterShape: meta.posterShape || 'poster',
        background: meta.background,
        logo: meta.logo,
        year: meta.releaseInfo || meta.year,
        state: {
          ...(existing?.state || {}),
          lastWatched: now,
          timeOffset: nextTimeOffsetMs,
          duration: durationMs,
          video_id: nextVideoId,
          timeWatched: offsetMs,
          overallTimeWatched:
            (existing?.state?.overallTimeWatched || 0) + 10000,
          timesWatched: completed
            ? (existing?.state?.timesWatched || 0) + 1
            : existing?.state?.timesWatched || 0,
          flaggedWatched: completed
            ? 1
            : existing?.state?.flaggedWatched || 0,
        },
      };

      const nextLibrary = [
        updatedItem,
        ...library.filter((item) => item._id !== meta.id),
      ];
      setLibrary(nextLibrary);
      await storage.setLibrary(nextLibrary);

      if (session && !session.isGuest && session.authKey) {
        try {
          await putLibraryItems(session.authKey, [updatedItem]);
        } catch {
          // Local progress already stored.
        }
      }
    },
    [library, session],
  );

  const updateSettings = useCallback(
    async (partial: Partial<AppSettings>) => {
      setSettings((prev) => {
        const next = {...prev, ...partial};
        if (partial.language && isSupportedLanguageSetting(partial.language)) {
          setCurrentLanguage(partial.language);
        }
        storage.setSettings(next);
        return next;
      });
    },
    [],
  );

  const enabledAddons = useMemo(
    () => addons.filter((a) => !disabledUrls.includes(a.transportUrl)),
    [addons, disabledUrls],
  );

  const continueWatching = useMemo(
    () => getContinueWatchingItems(library),
    [library],
  );

  const savedLibrary = useMemo(() => {
    return library
      .filter((item) => !item.removed && !item.temp)
      .sort((a, b) => {
        const tA = a._mtime || a.state?.lastWatched || '';
        const tB = b._mtime || b.state?.lastWatched || '';
        return tB.localeCompare(tA);
      });
  }, [library]);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      syncing,
      session,
      addons,
      enabledAddons,
      disabledUrls,
      library,
      continueWatching,
      savedLibrary,
      settings,
      loginWithAuthKey,
      loginWithCredentials,
      loginAsGuest,
      logout,
      syncAccount,
      addManualAddonByUrl,
      removeAddon,
      toggleAddonEnabled,
      isInLibrary,
      toggleLibraryItem,
      saveWatchProgress,
      updateSettings,
    }),
    [
      ready,
      syncing,
      session,
      addons,
      enabledAddons,
      disabledUrls,
      library,
      continueWatching,
      savedLibrary,
      settings,
      loginWithAuthKey,
      loginWithCredentials,
      loginAsGuest,
      logout,
      syncAccount,
      addManualAddonByUrl,
      removeAddon,
      toggleAddonEnabled,
      isInLibrary,
      toggleLibraryItem,
      saveWatchProgress,
      updateSettings,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used within AppProvider');
  }
  return ctx;
}
