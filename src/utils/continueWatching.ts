import {getCurrentLanguage, translate} from '../i18n';
import {AppLanguage, LibraryItem, MetaDetail} from '../types/stremio';
import {formatTime} from './format';

/** Converts Stremio cloud millisecond timestamps to seconds. */
export function msToSec(ms?: number): number {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) {
    return 0;
  }
  return Math.floor(ms / 1000);
}

/** Parses season/episode numbers from Stremio video_id (e.g. "tt0903747:2:5"). */
export function parseEpisodeFromVideoId(
  videoId?: string,
): {season: number; episode: number} | null {
  if (!videoId) {
    return null;
  }
  const parts = videoId.split(':');
  if (parts.length < 3) {
    return null;
  }
  const season = Number(parts[parts.length - 2]);
  const episode = Number(parts[parts.length - 1]);
  if (!Number.isInteger(season) || !Number.isInteger(episode)) {
    return null;
  }
  return {season, episode};
}

/**
 * Matches stremio-core `LibraryItem::is_in_continue_watching`:
 * - Ignores `type === 'other'`
 * - Accepts active library items (`!removed`) AND temporary watch-history entries (`temp === true`)
 * - Requires `timeOffset > 0` (including `1` ms next-episode markers) and `< 95%` watched
 */
export function isInContinueWatching(item: LibraryItem): boolean {
  if (!item || item.type === 'other') {
    return false;
  }
  if (item.removed && !item.temp) {
    return false;
  }
  const offset = item.state?.timeOffset || 0;
  if (offset <= 0) {
    return false;
  }
  const duration = item.state?.duration || 0;
  if (duration > 0 && offset / duration >= 0.95) {
    return false;
  }
  return true;
}

export function getContinueWatchingItems(
  library: LibraryItem[],
  limit = 20,
): LibraryItem[] {
  return library
    .filter(isInContinueWatching)
    .sort((a, b) => {
      const tA = a.state?.lastWatched || a._mtime || '';
      const tB = b.state?.lastWatched || b._mtime || '';
      return tB.localeCompare(tA);
    })
    .slice(0, limit);
}

export function formatContinueWatchingBadge(
  item: LibraryItem,
  lang: AppLanguage = getCurrentLanguage(),
): string {
  const sec = msToSec(item.state?.timeOffset);
  const ep =
    item.type === 'series'
      ? parseEpisodeFromVideoId(item.state?.video_id)
      : null;

  if (ep) {
    const tag = translate(lang, 'cw.seasonEpisodeTag', {
      season: ep.season,
      episode: ep.episode,
    });
    return sec >= 10
      ? `${tag} · ${formatTime(sec)}`
      : `${tag} · ${translate(lang, 'cw.nextShort')}`;
  }
  return sec >= 10 ? formatTime(sec) : translate(lang, 'cw.resume');
}

export function findNextEpisodeVideoId(
  meta: MetaDetail,
  currentVideoId: string,
): string | null {
  if (meta.type !== 'series' || !meta.videos || meta.videos.length === 0) {
    return null;
  }
  const sorted = [...meta.videos].sort((a, b) => {
    if (a.season === 0 && b.season !== 0) {
      return 1;
    }
    if (b.season === 0 && a.season !== 0) {
      return -1;
    }
    if (a.season !== b.season) {
      return a.season - b.season;
    }
    return a.episode - b.episode;
  });
  const idx = sorted.findIndex((v) => v.id === currentVideoId);
  if (idx === -1 || idx + 1 >= sorted.length) {
    return null;
  }
  return sorted[idx + 1].id;
}
