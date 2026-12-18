import {parseSubtitles, getActiveSubtitleText} from '../src/utils/subtitleParser';
import {
  buildAddonResourceUrl,
  buildTorrentServerStreamUrl,
  isDirectHttpStream,
  normalizeManifestUrl,
  parseAddonStreams,
} from '../src/api/addonClient';
import {parseStreamMetadata} from '../src/utils/format';
import {
  findNextEpisodeVideoId,
  formatContinueWatchingBadge,
  getContinueWatchingItems,
  isInContinueWatching,
  msToSec,
} from '../src/utils/continueWatching';
import {LibraryItem, MetaDetail} from '../src/types/stremio';
import {
  computeRowScrollOffset,
  computeScrollPaddingBottom,
} from '../src/utils/rowScroll';

const makeLibItem = (overrides: Partial<LibraryItem>): LibraryItem => ({
  _id: 'tt1234567',
  removed: false,
  temp: false,
  _ctime: '2026-01-01T00:00:00.000Z',
  _mtime: '2026-01-01T00:00:00.000Z',
  name: 'Test Item',
  type: 'movie',
  state: {
    timeOffset: 0,
    duration: 0,
  },
  ...overrides,
});

describe('VegaStremio core utilities', () => {
  it('filters only direct HTTP/HTTPS streams and rejects P2P', () => {
    expect(
      isDirectHttpStream({url: 'https://cdn.real-debrid.com/d/abc/movie.mkv'}),
    ).toBe(true);
    expect(isDirectHttpStream({url: 'http://192.168.1.10/video.mp4'})).toBe(
      true,
    );
    expect(isDirectHttpStream({infoHash: 'abcdef123456'})).toBe(false);
    expect(
      isDirectHttpStream({url: 'magnet:?xt=urn:btih:abcdef123456'}),
    ).toBe(false);
    expect(isDirectHttpStream({ytId: 'dQw4w9WgXcQ'})).toBe(false);
  });

  it('normalizes stremio:// and manifest URLs', () => {
    expect(normalizeManifestUrl('stremio://example.com/addon')).toBe(
      'https://example.com/addon/manifest.json',
    );
    expect(
      normalizeManifestUrl('https://example.com/manifest.json?cfg=1'),
    ).toBe('https://example.com/manifest.json?cfg=1');
  });

  it('parses SRT subtitles and resolves active cue text', () => {
    const srt = `1
00:00:01,000 --> 00:00:04,500
<i>Hola</i> mundo

2
00:00:05,000 --> 00:00:08,000
Segunda línea`;
    const cues = parseSubtitles(srt);
    expect(cues).toHaveLength(2);
    expect(getActiveSubtitleText(cues, 2.5)).toBe('Hola mundo');
    expect(getActiveSubtitleText(cues, 4.7)).toBeNull();
    expect(getActiveSubtitleText(cues, 6.0)).toBe('Segunda línea');
  });

  it('matches official stremio-core Continue Watching rules', () => {
    const tempHistoryMovie = makeLibItem({
      _id: 'tt0001',
      removed: true,
      temp: true,
      state: {
        timeOffset: 224094,
        duration: 7200000,
        lastWatched: '2026-12-16T20:00:00.000Z',
      },
    });
    const removedMovie = makeLibItem({
      _id: 'tt0002',
      removed: true,
      temp: false,
      state: {timeOffset: 120000, duration: 7200000},
    });
    const otherType = makeLibItem({
      _id: 'other1',
      type: 'other',
      state: {timeOffset: 120000, duration: 7200000},
    });
    const completedMovie = makeLibItem({
      _id: 'tt0003',
      state: {timeOffset: 6900000, duration: 7200000},
    });
    const nextEpSeries = makeLibItem({
      _id: 'tt0903747',
      type: 'series',
      removed: true,
      temp: true,
      state: {
        timeOffset: 1,
        duration: 2800000,
        video_id: 'tt0903747:2:6',
        lastWatched: '2026-12-16T22:00:00.000Z',
      },
    });

    expect(isInContinueWatching(tempHistoryMovie)).toBe(true);
    expect(isInContinueWatching(removedMovie)).toBe(false);
    expect(isInContinueWatching(otherType)).toBe(false);
    expect(isInContinueWatching(completedMovie)).toBe(false);
    expect(isInContinueWatching(nextEpSeries)).toBe(true);

    expect(msToSec(224094)).toBe(224);
    expect(formatContinueWatchingBadge(tempHistoryMovie, 'es')).toBe('3:44');
    expect(formatContinueWatchingBadge(nextEpSeries, 'es')).toBe('T2:E6 · Sig.');
    expect(formatContinueWatchingBadge(nextEpSeries, 'en')).toBe('S2:E6 · Next');
    expect(formatContinueWatchingBadge(nextEpSeries, 'fr')).toBe('S2:E6 · Suiv.');

    const list = getContinueWatchingItems([
      tempHistoryMovie,
      removedMovie,
      otherType,
      completedMovie,
      nextEpSeries,
    ]);
    expect(list.map((i) => i._id)).toEqual(['tt0903747', 'tt0001']);
  });

  it('advances to next episode when series episode finishes', () => {
    const meta: MetaDetail = {
      id: 'tt0903747',
      type: 'series',
      name: 'Breaking Bad',
      videos: [
        {id: 'tt0903747:2:1', title: 'S2E1', season: 2, episode: 1},
        {id: 'tt0903747:1:1', title: 'S1E1', season: 1, episode: 1},
        {id: 'tt0903747:1:2', title: 'S1E2', season: 1, episode: 2},
      ],
    };
    expect(findNextEpisodeVideoId(meta, 'tt0903747:1:1')).toBe(
      'tt0903747:1:2',
    );
    expect(findNextEpisodeVideoId(meta, 'tt0903747:1:2')).toBe(
      'tt0903747:2:1',
    );
    expect(findNextEpisodeVideoId(meta, 'tt0903747:2:1')).toBeNull();
  });

  it('builds addon resource URLs while preserving query parameters', () => {
    expect(
      buildAddonResourceUrl(
        'https://torrentio.strem.fun/providers=yts|sort=quality/manifest.json?apikey=abc',
        'stream/movie/tt1234567.json',
      ),
    ).toBe(
      'https://torrentio.strem.fun/providers=yts|sort=quality/stream/movie/tt1234567.json?apikey=abc',
    );
  });

  it('parses stream resolution, cache state, size, seeders, and torrent server URLs', () => {
    const meta = parseStreamMetadata(
      '[RD+] Torrentio 4K DV HDR10+ HEVC Atmos\nMovie.2025.2160p.mkv\n👤 142 💾 18.4 GB',
    );
    expect(meta.resolution).toBe('4K');
    expect(meta.isCached).toBe(true);
    expect(meta.sizeLabel).toBe('18.4 GB');
    expect(meta.seeders).toBe(142);
    expect(meta.badges).toEqual(
      expect.arrayContaining(['DV', 'HDR', 'HEVC', 'Atmos', 'RD+']),
    );

    const torrentItem = {
      name: 'Torrentio\n1080p',
      title: 'Example.1080p.mkv\n👤 88 💾 4.2 GB',
      infoHash: 'ABCDEF1234567890ABCDEF1234567890ABCDEF12',
      fileIdx: 2,
    };

    expect(buildTorrentServerStreamUrl(torrentItem, '')).toBeNull();
    expect(
      buildTorrentServerStreamUrl(torrentItem, 'http://192.168.1.50:11470/'),
    ).toBe(
      'http://192.168.1.50:11470/abcdef1234567890abcdef1234567890abcdef12/2',
    );

    const withoutServer = parseAddonStreams('Torrentio', [torrentItem]);
    expect(withoutServer.streams).toHaveLength(0);
    expect(withoutServer.skippedP2pCount).toBe(1);

    const withServer = parseAddonStreams(
      'Torrentio',
      [torrentItem],
      'http://192.168.1.50:11470',
    );
    expect(withServer.skippedP2pCount).toBe(0);
    expect(withServer.streams).toHaveLength(1);
    expect(withServer.streams[0].isTorrentServer).toBe(true);
    expect(withServer.streams[0].resolution).toBe('1080p');
    expect(withServer.streams[0].sizeLabel).toBe('4.2 GB');
  });

  it('computes anchored vertical row scroll offsets and trailing padding', () => {
    expect(computeRowScrollOffset(16, 16)).toBe(0);
    expect(computeRowScrollOffset(10, 16)).toBe(0);
    expect(computeRowScrollOffset(404, 16)).toBe(388);
    expect(computeRowScrollOffset(792, 16)).toBe(776);
    expect(computeRowScrollOffset(Number.NaN, 16)).toBe(0);

    expect(computeScrollPaddingBottom(740, 388, 300)).toBe(352);
    expect(computeScrollPaddingBottom(740, 500, 300)).toBe(300);
    expect(computeScrollPaddingBottom(0, 388, 280)).toBe(280);
  });
});
