export interface StremioUser {
  _id: string;
  email: string;
  fullname?: string;
  avatar?: string;
}

export interface StremioSession {
  authKey: string;
  user: StremioUser;
  isGuest?: boolean;
}

export interface AddonCatalogExtra {
  name: string;
  isRequired?: boolean;
  options?: string[];
  optionsLimit?: number;
}

export interface AddonCatalogDef {
  type: string;
  id: string;
  name?: string;
  extra?: AddonCatalogExtra[];
  extraSupported?: string[];
  extraRequired?: string[];
}

export interface AddonResourceDef {
  name: string;
  types?: string[];
  idPrefixes?: string[];
}

export interface AddonManifest {
  id: string;
  version: string;
  name: string;
  description?: string;
  logo?: string;
  background?: string;
  types?: string[];
  idPrefixes?: string[];
  resources: Array<string | AddonResourceDef>;
  catalogs?: AddonCatalogDef[];
  behaviorHints?: {
    adult?: boolean;
    p2p?: boolean;
    configurable?: boolean;
    configurationRequired?: boolean;
  };
}

export interface AddonDescriptor {
  transportUrl: string;
  manifest: AddonManifest;
  flags?: {
    official?: boolean;
    protected?: boolean;
  };
  isManual?: boolean;
}

export interface MetaPreview {
  id: string;
  type: string;
  name: string;
  poster?: string;
  posterShape?: string;
  background?: string;
  logo?: string;
  description?: string;
  releaseInfo?: string;
  imdbRating?: string;
  genres?: string[];
}

export interface VideoEpisode {
  id: string;
  title: string;
  name?: string;
  season: number;
  episode: number;
  released?: string;
  overview?: string;
  thumbnail?: string;
}

export interface MetaDetail extends MetaPreview {
  runtime?: string;
  cast?: string[];
  director?: string[];
  videos?: VideoEpisode[];
  year?: string;
}

export interface StreamItem {
  name?: string;
  title?: string;
  description?: string;
  url?: string;
  infoHash?: string;
  fileIdx?: number;
  sources?: string[];
  externalUrl?: string;
  ytId?: string;
  behaviorHints?: {
    proxyHeaders?: {
      request?: Record<string, string>;
    };
    filename?: string;
    bingeGroup?: string;
    notWebReady?: boolean;
  };
}

export interface ParsedStream {
  id: string;
  url: string;
  addonName: string;
  title: string;
  subtitle: string;
  badges: string[];
  resolution?: '4K' | '1080p' | '720p' | 'SD';
  isCached?: boolean;
  isTorrentServer?: boolean;
  sizeLabel?: string;
  seeders?: number;
  headers?: Record<string, string>;
  raw: StreamItem;
}

export interface SubtitleItem {
  id: string;
  url: string;
  lang: string;
  label: string;
  addonName: string;
}

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

export interface LibraryItemState {
  lastWatched?: string;
  timeWatched?: number;
  timeOffset: number;
  overallTimeWatched?: number;
  timesWatched?: number;
  flaggedWatched?: number;
  duration: number;
  video_id?: string;
  watched?: string;
}

export interface LibraryItem {
  _id: string;
  removed: boolean;
  temp: boolean;
  _ctime: string;
  _mtime: string;
  state: LibraryItemState;
  name: string;
  type: string;
  poster?: string;
  posterShape?: string;
  background?: string;
  logo?: string;
  year?: string;
}

export type AppLanguage = 'en' | 'es' | 'fr';
export type AppLanguageSetting = 'auto' | AppLanguage;

export interface AppSettings {
  language: AppLanguageSetting;
  preferredSubLang: string;
  subtitleSize: 'small' | 'medium' | 'large';
  streamingServerUrl?: string;
}

export type MainTab = 'home' | 'search' | 'library' | 'addons' | 'account';

export type Route =
  | {name: 'login'}
  | {name: 'main'; tab: MainTab}
  | {name: 'detail'; type: string; id: string; preview?: MetaPreview}
  | {
      name: 'player';
      stream: ParsedStream;
      streams?: ParsedStream[];
      meta: MetaDetail;
      videoId: string;
      episode?: VideoEpisode;
      startOffsetSec?: number;
    };
