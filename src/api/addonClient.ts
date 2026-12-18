import {getCurrentLanguage, getDefaultSubtitleLang, t} from '../i18n';
import {
  AddonDescriptor,
  AddonManifest,
  MetaDetail,
  MetaPreview,
  ParsedStream,
  StreamItem,
  SubtitleItem,
} from '../types/stremio';
import {
  isEnglishLang,
  isFrenchLang,
  isSpanishLang,
  matchesPreferredLang,
  parseStreamMetadata,
} from '../utils/format';
import {AbortSignalLike, fetchJsonWithTimeout} from './stremioApi';

export const CINEMETA_URL = 'https://v3-cinemeta.strem.io/manifest.json';
export const OPENSUBTITLES_V3_URL =
  'https://opensubtitles-v3.strem.io/manifest.json';

const CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;
const META_CACHE_TTL_MS = 10 * 60 * 1000;
const STREAM_CACHE_TTL_MS = 2 * 60 * 1000;

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const catalogCache = new Map<string, CacheEntry<MetaPreview[]>>();
const metaCache = new Map<string, CacheEntry<MetaDetail>>();
const streamCache = new Map<
  string,
  CacheEntry<{
    streams: ParsedStream[];
    skippedP2pCount: number;
    totalAddons: number;
    addonBuckets: AddonStreamProgress[];
  }>
>();

function readCache<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) {
    return null;
  }
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function writeCache<T>(
  map: Map<string, CacheEntry<T>>,
  key: string,
  value: T,
  ttlMs: number,
): void {
  if (map.size > 120) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) {
      map.delete(firstKey);
    }
  }
  map.set(key, {expiresAt: Date.now() + ttlMs, value});
}

export function clearAddonCaches(): void {
  catalogCache.clear();
  metaCache.clear();
  streamCache.clear();
}

export const DEFAULT_ADDONS: AddonDescriptor[] = [
  {
    transportUrl: CINEMETA_URL,
    flags: {official: true, protected: true},
    manifest: {
      id: 'com.linvo.cinemeta',
      version: '3.0.13',
      name: 'Cinemeta',
      description: 'Official Stremio catalog for movies and series.',
      types: ['movie', 'series'],
      idPrefixes: ['tt'],
      resources: ['catalog', 'meta'],
      catalogs: [
        {
          type: 'movie',
          id: 'top',
          name: 'Popular Movies',
          extra: [{name: 'search'}, {name: 'genre'}, {name: 'skip'}],
        },
        {
          type: 'series',
          id: 'top',
          name: 'Popular Series',
          extra: [{name: 'search'}, {name: 'genre'}, {name: 'skip'}],
        },
        {
          type: 'movie',
          id: 'year',
          name: 'New Movies',
          extra: [{name: 'genre'}, {name: 'skip'}],
        },
        {
          type: 'series',
          id: 'year',
          name: 'New Series',
          extra: [{name: 'genre'}, {name: 'skip'}],
        },
      ],
    },
  },
  {
    transportUrl: OPENSUBTITLES_V3_URL,
    flags: {official: true, protected: true},
    manifest: {
      id: 'org.stremio.opensubtitlesv3',
      version: '1.0.0',
      name: 'OpenSubtitles v3',
      description: 'Official OpenSubtitles v3 subtitles for Stremio.',
      types: ['movie', 'series'],
      idPrefixes: ['tt'],
      resources: ['subtitles'],
      catalogs: [],
    },
  },
];

export function normalizeManifestUrl(input: string): string {
  let url = input.trim();
  if (!url) {
    throw new Error(t('addon.invalidManifestUrl'));
  }
  if (url.startsWith('stremio://')) {
    url = `https://${url.slice('stremio://'.length)}`;
  }
  if (!/^https?:\/\//i.test(url)) {
    url = `https://${url}`;
  }
  const [withoutQuery, query] = url.split('?');
  const cleaned = withoutQuery.replace(/\/+$/, '');
  const withManifest = cleaned.endsWith('/manifest.json')
    ? cleaned
    : `${cleaned}/manifest.json`;
  return query ? `${withManifest}?${query}` : withManifest;
}

export function getAddonBaseUrl(transportUrl: string): string {
  const withoutQuery = transportUrl.split('?')[0];
  return withoutQuery.replace(/\/manifest\.json$/i, '').replace(/\/+$/, '');
}

export function buildAddonResourceUrl(
  transportUrl: string,
  resourcePath: string,
): string {
  const queryIdx = transportUrl.indexOf('?');
  const base = getAddonBaseUrl(transportUrl);
  const cleanPath = resourcePath.replace(/^\/+/, '');
  const url = `${base}/${cleanPath}`;
  if (queryIdx !== -1) {
    const query = transportUrl.slice(queryIdx + 1);
    return query ? `${url}?${query}` : url;
  }
  return url;
}

export async function fetchAddonManifest(
  inputUrl: string,
): Promise<AddonDescriptor> {
  const transportUrl = normalizeManifestUrl(inputUrl);
  const manifest = await fetchJsonWithTimeout<AddonManifest>(
    transportUrl,
    {},
    10000,
  );
  if (!manifest || !manifest.id || !manifest.name) {
    throw new Error(t('addon.invalidManifestFile'));
  }
  return {
    transportUrl,
    manifest,
    isManual: true,
  };
}

export function addonSupportsResource(
  manifest: AddonManifest,
  resourceName: string,
  type: string,
  id?: string,
): boolean {
  const resources = manifest.resources || [];
  for (const res of resources) {
    if (typeof res === 'string') {
      if (res === resourceName) {
        const typeOk = !manifest.types || manifest.types.includes(type);
        const prefixOk =
          !id ||
          !manifest.idPrefixes ||
          manifest.idPrefixes.some((p) => id.startsWith(p));
        if (typeOk && prefixOk) {
          return true;
        }
      }
    } else if (res && res.name === resourceName) {
      const types = res.types || manifest.types;
      const prefixes = res.idPrefixes || manifest.idPrefixes;
      const typeOk = !types || types.includes(type);
      const prefixOk = !id || !prefixes || prefixes.some((p) => id.startsWith(p));
      if (typeOk && prefixOk) {
        return true;
      }
    }
  }
  return false;
}

export async function fetchCatalog(
  addon: AddonDescriptor,
  type: string,
  catalogId: string,
  extra?: {
    search?: string;
    genre?: string;
    skip?: number;
    forceRefresh?: boolean;
    signal?: AbortSignalLike;
  },
): Promise<MetaPreview[]> {
  const extraParts: string[] = [];
  if (extra?.search) {
    extraParts.push(`search=${encodeURIComponent(extra.search)}`);
  }
  if (extra?.genre) {
    extraParts.push(`genre=${encodeURIComponent(extra.genre)}`);
  }
  if (extra?.skip && extra.skip > 0) {
    extraParts.push(`skip=${extra.skip}`);
  }
  const suffix =
    extraParts.length > 0
      ? `${encodeURIComponent(catalogId)}/${extraParts.join('&')}.json`
      : `${encodeURIComponent(catalogId)}.json`;

  const cacheKey = `${addon.transportUrl}|${type}|${suffix}`;
  if (!extra?.search && !extra?.forceRefresh) {
    const cached = readCache(catalogCache, cacheKey);
    if (cached) {
      return cached;
    }
  }

  const url = buildAddonResourceUrl(
    addon.transportUrl,
    `catalog/${encodeURIComponent(type)}/${suffix}`,
  );
  const data = await fetchJsonWithTimeout<{metas?: MetaPreview[]}>(
    url,
    {signal: extra?.signal},
    7000,
  );
  const items = Array.isArray(data?.metas) ? data.metas : [];
  if (!extra?.search && items.length > 0) {
    writeCache(catalogCache, cacheKey, items, CATALOG_CACHE_TTL_MS);
  }
  return items;
}

export async function fetchMeta(
  addons: AddonDescriptor[],
  type: string,
  id: string,
  options?: {forceRefresh?: boolean; signal?: AbortSignalLike},
): Promise<MetaDetail | null> {
  const cacheKey = `${type}|${id}`;
  if (!options?.forceRefresh) {
    const cached = readCache(metaCache, cacheKey);
    if (cached) {
      return cached;
    }
  }

  const candidates = addons.filter((a) =>
    addonSupportsResource(a.manifest, 'meta', type, id),
  );
  const cinemeta = DEFAULT_ADDONS[0];
  if (!candidates.some((a) => a.manifest.id === cinemeta.manifest.id)) {
    candidates.push(cinemeta);
  }

  if (id.startsWith('tt')) {
    candidates.sort((a, b) => {
      const aCine = a.manifest.id === cinemeta.manifest.id ? 0 : 1;
      const bCine = b.manifest.id === cinemeta.manifest.id ? 0 : 1;
      return aCine - bCine;
    });
  }

  for (const addon of candidates) {
    if (options?.signal?.aborted) {
      return null;
    }
    try {
      const url = buildAddonResourceUrl(
        addon.transportUrl,
        `meta/${encodeURIComponent(type)}/${encodeURIComponent(id)}.json`,
      );
      const data = await fetchJsonWithTimeout<{meta?: MetaDetail}>(
        url,
        {signal: options?.signal},
        5500,
      );
      if (data?.meta) {
        writeCache(metaCache, cacheKey, data.meta, META_CACHE_TTL_MS);
        return data.meta;
      }
    } catch {
      // Try next meta addon.
    }
  }
  return null;
}

/** Strictly accepts direct HTTP/HTTPS URLs (Debrid or direct streams); rejects P2P/BitTorrent/magnet/ytId. */
export function isDirectHttpStream(stream: StreamItem): boolean {
  if (typeof stream.url !== 'string') {
    return false;
  }
  const trimmed = stream.url.trim();
  return /^https?:\/\//i.test(trimmed);
}

export function normalizeStreamingServerUrl(raw?: string): string {
  if (!raw || typeof raw !== 'string') {
    return '';
  }
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return '';
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `http://${trimmed}`;
}

export function buildTorrentServerStreamUrl(
  stream: StreamItem,
  streamingServerUrl?: string,
): string | null {
  const serverBase = normalizeStreamingServerUrl(streamingServerUrl);
  if (!serverBase) {
    return null;
  }
  if (typeof stream.infoHash !== 'string') {
    return null;
  }
  const hash = stream.infoHash.trim().toLowerCase();
  if (!/^[a-f0-9]{32,64}$/i.test(hash)) {
    return null;
  }
  const fileIdx =
    typeof stream.fileIdx === 'number' && stream.fileIdx >= 0
      ? Math.floor(stream.fileIdx)
      : 0;
  return `${serverBase}/${hash}/${fileIdx}`;
}

export async function testStreamingServer(
  serverUrl: string,
): Promise<{ok: boolean; version?: string; error?: string}> {
  const normalized = normalizeStreamingServerUrl(serverUrl);
  if (!normalized) {
    return {ok: false, error: t('addon.invalidServerUrl')};
  }
  try {
    const data = await fetchJsonWithTimeout<{
      values?: {serverVersion?: string};
      serverVersion?: string;
    }>(`${normalized}/settings`, {}, 4000);
    const version = data?.values?.serverVersion || data?.serverVersion;
    return {ok: true, version};
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : t('addon.serverConnectFailed'),
    };
  }
}

export function parseAddonStreams(
  addonName: string,
  items: StreamItem[],
  streamingServerUrl?: string,
): {streams: ParsedStream[]; skippedP2pCount: number} {
  const streams: ParsedStream[] = [];
  let skippedP2pCount = 0;

  items.forEach((item, index) => {
    const direct = isDirectHttpStream(item);
    const torrentUrl = !direct
      ? buildTorrentServerStreamUrl(item, streamingServerUrl)
      : null;

    if (!direct && !torrentUrl) {
      skippedP2pCount += 1;
      return;
    }

    const streamUrl = direct ? item.url!.trim() : torrentUrl!;
    const rawTitle = (item.title || item.description || '').trim();
    const lines = rawTitle
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const filenameHint = item.behaviorHints?.filename?.trim();
    const title =
      filenameHint || lines[0] || item.name?.trim() || `${addonName} Stream`;

    const extraLines = lines.filter((l) => l !== title);
    const subtitle =
      extraLines.length > 0
        ? extraLines.join(' · ')
        : item.name && item.name.trim() !== title
        ? item.name.trim()
        : addonName;

    const metaSource = `${item.name || ''} ${rawTitle} ${filenameHint || ''}`;
    const parsedMeta = parseStreamMetadata(metaSource);

    streams.push({
      id: `${addonName}-${index}-${streamUrl.slice(-24)}`,
      url: streamUrl,
      addonName,
      title,
      subtitle,
      badges: parsedMeta.badges,
      resolution: parsedMeta.resolution,
      isCached: direct && parsedMeta.isCached,
      isTorrentServer: Boolean(torrentUrl),
      sizeLabel: parsedMeta.sizeLabel,
      seeders: parsedMeta.seeders,
      headers: item.behaviorHints?.proxyHeaders?.request,
      raw: item,
    });
  });

  return {streams, skippedP2pCount};
}

export interface AddonStreamProgress {
  addonName: string;
  transportUrl: string;
  streams: ParsedStream[];
  skippedP2pCount: number;
  failed: boolean;
}

export async function fetchStreamsProgressive(
  addons: AddonDescriptor[],
  type: string,
  videoId: string,
  options?: {
    streamingServerUrl?: string;
    forceRefresh?: boolean;
    signal?: AbortSignalLike;
    onAddonComplete?: (progress: AddonStreamProgress) => void;
  },
): Promise<{streams: ParsedStream[]; skippedP2pCount: number; totalAddons: number}> {
  const streamAddons = addons.filter((a) =>
    addonSupportsResource(a.manifest, 'stream', type, videoId),
  );
  const serverUrl = normalizeStreamingServerUrl(options?.streamingServerUrl);
  const addonKey = streamAddons.map((a) => a.transportUrl).join(',');
  const cacheKey = `${type}|${videoId}|${addonKey}|${serverUrl}`;

  if (!options?.forceRefresh) {
    const cached = readCache(streamCache, cacheKey);
    if (cached) {
      cached.addonBuckets.forEach((bucket) => {
        options?.onAddonComplete?.(bucket);
      });
      return {
        streams: cached.streams,
        skippedP2pCount: cached.skippedP2pCount,
        totalAddons: cached.totalAddons,
      };
    }
  }

  if (streamAddons.length === 0) {
    return {streams: [], skippedP2pCount: 0, totalAddons: 0};
  }

  const orderedBuckets: Array<AddonStreamProgress | undefined> = new Array(
    streamAddons.length,
  );

  await Promise.allSettled(
    streamAddons.map(async (addon, index) => {
      try {
        const url = buildAddonResourceUrl(
          addon.transportUrl,
          `stream/${encodeURIComponent(type)}/${encodeURIComponent(videoId)}.json`,
        );
        const data = await fetchJsonWithTimeout<{streams?: StreamItem[]}>(
          url,
          {signal: options?.signal},
          7500,
        );
        const rawItems = Array.isArray(data?.streams) ? data.streams : [];
        const parsed = parseAddonStreams(
          addon.manifest.name,
          rawItems,
          serverUrl,
        );
        const bucket: AddonStreamProgress = {
          addonName: addon.manifest.name,
          transportUrl: addon.transportUrl,
          streams: parsed.streams,
          skippedP2pCount: parsed.skippedP2pCount,
          failed: false,
        };
        orderedBuckets[index] = bucket;
        if (!options?.signal?.aborted) {
          options?.onAddonComplete?.(bucket);
        }
      } catch {
        const bucket: AddonStreamProgress = {
          addonName: addon.manifest.name,
          transportUrl: addon.transportUrl,
          streams: [],
          skippedP2pCount: 0,
          failed: true,
        };
        orderedBuckets[index] = bucket;
        if (!options?.signal?.aborted) {
          options?.onAddonComplete?.(bucket);
        }
      }
    }),
  );

  const completedBuckets = orderedBuckets.filter(
    (b): b is AddonStreamProgress => Boolean(b),
  );
  const streams: ParsedStream[] = [];
  let skippedP2pCount = 0;

  for (const bucket of completedBuckets) {
    streams.push(...bucket.streams);
    skippedP2pCount += bucket.skippedP2pCount;
  }

  if (!options?.signal?.aborted && completedBuckets.some((b) => !b.failed)) {
    writeCache(
      streamCache,
      cacheKey,
      {
        streams,
        skippedP2pCount,
        totalAddons: streamAddons.length,
        addonBuckets: completedBuckets,
      },
      STREAM_CACHE_TTL_MS,
    );
  }

  return {
    streams,
    skippedP2pCount,
    totalAddons: streamAddons.length,
  };
}

export async function fetchDirectStreams(
  addons: AddonDescriptor[],
  type: string,
  videoId: string,
  streamingServerUrl?: string,
): Promise<{streams: ParsedStream[]; skippedP2pCount: number}> {
  const res = await fetchStreamsProgressive(addons, type, videoId, {
    streamingServerUrl,
  });
  return {streams: res.streams, skippedP2pCount: res.skippedP2pCount};
}

interface RawSubtitle {
  id?: string;
  url?: string;
  lang?: string;
  label?: string;
  subtitleFileName?: string;
  movieReleaseName?: string;
}

export async function fetchSubtitles(
  addons: AddonDescriptor[],
  type: string,
  videoId: string,
  preferredLang = getDefaultSubtitleLang(getCurrentLanguage()),
): Promise<SubtitleItem[]> {
  const candidates = addons.filter((a) =>
    addonSupportsResource(a.manifest, 'subtitles', type, videoId),
  );
  const openSubs = DEFAULT_ADDONS[1];
  if (
    !candidates.some(
      (a) =>
        a.manifest.id === openSubs.manifest.id ||
        a.transportUrl === openSubs.transportUrl,
    )
  ) {
    candidates.unshift(openSubs);
  }

  const results = await Promise.allSettled(
    candidates.map(async (addon) => {
      const url = buildAddonResourceUrl(
        addon.transportUrl,
        `subtitles/${encodeURIComponent(type)}/${encodeURIComponent(
          videoId,
        )}.json`,
      );
      const data = await fetchJsonWithTimeout<{subtitles?: RawSubtitle[]}>(
        url,
        {},
        7500,
      );
      return {
        addonName: addon.manifest.name,
        subtitles: Array.isArray(data?.subtitles) ? data.subtitles : [],
      };
    }),
  );

  const seenUrls = new Set<string>();
  const collected: SubtitleItem[] = [];

  results.forEach((res) => {
    if (res.status !== 'fulfilled') {
      return;
    }
    const {addonName, subtitles} = res.value;
    subtitles.forEach((sub, idx) => {
      if (!sub.url || !/^https?:\/\//i.test(sub.url)) {
        return;
      }
      if (seenUrls.has(sub.url)) {
        return;
      }
      seenUrls.add(sub.url);
      const lang = (sub.lang || 'und').toLowerCase();
      const label =
        sub.label ||
        sub.subtitleFileName ||
        sub.movieReleaseName ||
        `${addonName} #${idx + 1}`;
      collected.push({
        id: sub.id || `${addonName}-${idx}`,
        url: sub.url,
        lang,
        label,
        addonName,
      });
    });
  });

  const scoreLang = (lang: string): number => {
    if (matchesPreferredLang(lang, preferredLang)) {
      return 0;
    }
    if (isEnglishLang(lang)) {
      return 1;
    }
    if (isSpanishLang(lang)) {
      return 2;
    }
    if (isFrenchLang(lang)) {
      return 3;
    }
    return 4;
  };

  collected.sort((a, b) => {
    const diff = scoreLang(a.lang) - scoreLang(b.lang);
    if (diff !== 0) {
      return diff;
    }
    return a.lang.localeCompare(b.lang);
  });

  return collected;
}
