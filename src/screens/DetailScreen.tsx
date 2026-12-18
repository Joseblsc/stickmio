import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {
  AddonStreamProgress,
  addonSupportsResource,
  fetchMeta,
  fetchStreamsProgressive,
} from '../api/addonClient';
import {FocusableButton} from '../components/FocusableButton';
import {GradientScrim} from '../components/GradientScrim';
import {PlayTriangleIcon} from '../components/StickmioIcons';
import {useApp} from '../context/AppContext';
import {useI18n} from '../i18n/useI18n';
import {COLORS, fs, s} from '../theme/theme';
import {
  MetaDetail,
  MetaPreview,
  ParsedStream,
  VideoEpisode,
} from '../types/stremio';
import {msToSec} from '../utils/continueWatching';
import {formatTime} from '../utils/format';

interface DetailScreenProps {
  type: string;
  id: string;
  preview?: MetaPreview;
  onBack: () => void;
  onPlay: (params: {
    stream: ParsedStream;
    streams?: ParsedStream[];
    meta: MetaDetail;
    videoId: string;
    episode?: VideoEpisode;
    startOffsetSec?: number;
  }) => void;
}

function getResolutionBadgeStyle(res?: ParsedStream['resolution']) {
  if (res === '4K') {
    return styles.resBadge4K;
  }
  if (res === '1080p') {
    return styles.resBadge1080;
  }
  if (res === '720p') {
    return styles.resBadge720;
  }
  return styles.resBadgeSD;
}

export const DetailScreen: React.FC<DetailScreenProps> = ({
  type,
  id,
  preview,
  onBack,
  onPlay,
}) => {
  const {enabledAddons, library, settings, isInLibrary, toggleLibraryItem} =
    useApp();
  const {t} = useI18n();
  const [meta, setMeta] = useState<MetaDetail>({
    id,
    type,
    name: preview?.name || t('detail.loading'),
    poster: preview?.poster,
    background: preview?.background,
    logo: preview?.logo,
    description: preview?.description,
    releaseInfo: preview?.releaseInfo,
    imdbRating: preview?.imdbRating,
    genres: preview?.genres,
  });
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [selectedEpisode, setSelectedEpisode] = useState<
    VideoEpisode | undefined
  >(undefined);

  const [addonBuckets, setAddonBuckets] = useState<
    Record<string, AddonStreamProgress>
  >({});
  const [completedAddons, setCompletedAddons] = useState(0);
  const [totalStreamAddons, setTotalStreamAddons] = useState(0);
  const [loadingStreams, setLoadingStreams] = useState(false);
  const [selectedAddonFilter, setSelectedAddonFilter] = useState<string>('all');
  const [focusedStreamId, setFocusedStreamId] = useState<string | null>(null);
  const [focusedEpId, setFocusedEpId] = useState<string | null>(null);

  const streamAbortRef = useRef<AbortController | null>(null);

  const savedEntry = useMemo(
    () =>
      library.find(
        (item) => item._id === id && (!item.removed || item.temp),
      ),
    [library, id],
  );
  const savedVideoIdRef = useRef(savedEntry?.state?.video_id);
  savedVideoIdRef.current = savedEntry?.state?.video_id;

  const seasons = useMemo(() => {
    const videos = meta.videos || [];
    const set = new Set<number>();
    for (const v of videos) {
      if (typeof v.season === 'number') {
        set.add(v.season);
      }
    }
    return Array.from(set).sort((a, b) => {
      if (a === 0) {
        return 1;
      }
      if (b === 0) {
        return -1;
      }
      return a - b;
    });
  }, [meta.videos]);

  const seasonEpisodes = useMemo(() => {
    return (meta.videos || [])
      .filter((v) => v.season === selectedSeason)
      .sort((a, b) => a.episode - b.episode);
  }, [meta.videos, selectedSeason]);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingMeta(true);
    fetchMeta(enabledAddons, type, id, {signal: controller.signal})
      .then((detail) => {
        if (controller.signal.aborted || !detail) {
          return;
        }
        setMeta(detail);
        if (type === 'series' && detail.videos && detail.videos.length > 0) {
          const savedVid = savedVideoIdRef.current;
          const matchingEp = savedVid
            ? detail.videos.find((v) => v.id === savedVid)
            : undefined;
          const fallbackSeason =
            detail.videos.find((v) => v.season > 0)?.season ??
            detail.videos[0].season;
          const initialEp =
            matchingEp ||
            detail.videos.find((v) => v.season === fallbackSeason) ||
            detail.videos[0];
          setSelectedSeason(initialEp.season);
          setSelectedEpisode(initialEp);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingMeta(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [enabledAddons, type, id]);

  const targetVideoId = useMemo(() => {
    if (type !== 'series') {
      return id;
    }
    if (selectedEpisode?.id) {
      return selectedEpisode.id;
    }
    if (!loadingMeta) {
      return `${id}:1:1`;
    }
    return null;
  }, [type, id, selectedEpisode, loadingMeta]);

  const streamAddons = useMemo(() => {
    if (!targetVideoId) {
      return [];
    }
    return enabledAddons.filter((a) =>
      addonSupportsResource(a.manifest, 'stream', type, targetVideoId),
    );
  }, [enabledAddons, type, targetVideoId]);

  const loadStreams = useCallback(
    async (videoIdToLoad: string, forceRefresh = false) => {
      if (streamAbortRef.current) {
        streamAbortRef.current.abort();
      }
      const controller = new AbortController();
      streamAbortRef.current = controller;

      const total = enabledAddons.filter((a) =>
        addonSupportsResource(a.manifest, 'stream', type, videoIdToLoad),
      ).length;

      setAddonBuckets({});
      setCompletedAddons(0);
      setTotalStreamAddons(total);
      setSelectedAddonFilter('all');
      setLoadingStreams(total > 0);

      try {
        await fetchStreamsProgressive(enabledAddons, type, videoIdToLoad, {
          streamingServerUrl: settings.streamingServerUrl,
          forceRefresh,
          signal: controller.signal,
          onAddonComplete: (progress) => {
            if (controller.signal.aborted) {
              return;
            }
            setAddonBuckets((prev) => ({
              ...prev,
              [progress.transportUrl]: progress,
            }));
            setCompletedAddons((c) => c + 1);
          },
        });
      } finally {
        if (!controller.signal.aborted) {
          setLoadingStreams(false);
        }
      }
    },
    [enabledAddons, type, settings.streamingServerUrl],
  );

  useEffect(() => {
    if (!targetVideoId) {
      return;
    }
    loadStreams(targetVideoId, false);
    return () => {
      streamAbortRef.current?.abort();
    };
  }, [targetVideoId, loadStreams]);

  const {streams, skippedP2p, addonTabs} = useMemo(() => {
    const merged: ParsedStream[] = [];
    let skipped = 0;
    const tabs: Array<{key: string; label: string; count: number}> = [];

    for (const addon of streamAddons) {
      const bucket = addonBuckets[addon.transportUrl];
      if (!bucket) {
        continue;
      }
      merged.push(...bucket.streams);
      skipped += bucket.skippedP2pCount;
      if (bucket.streams.length > 0) {
        tabs.push({
          key: addon.transportUrl,
          label: addon.manifest.name,
          count: bucket.streams.length,
        });
      }
    }

    return {streams: merged, skippedP2p: skipped, addonTabs: tabs};
  }, [streamAddons, addonBuckets]);

  const filteredStreams = useMemo(() => {
    if (selectedAddonFilter === 'all') {
      return streams;
    }
    return addonBuckets[selectedAddonFilter]?.streams || [];
  }, [selectedAddonFilter, streams, addonBuckets]);

  const resumeOffsetSec = useMemo(() => {
    if (!savedEntry?.state?.timeOffset || !targetVideoId) {
      return 0;
    }
    if (type === 'series' && savedEntry.state.video_id !== targetVideoId) {
      return 0;
    }
    const sec = msToSec(savedEntry.state.timeOffset);
    return sec > 1 ? sec : 0;
  }, [savedEntry, type, targetVideoId]);

  const inLib = isInLibrary(meta.id);
  const showLogoImage = Boolean(meta.logo && meta.logo !== failedLogoUrl);
  const pendingAddons = Math.max(0, totalStreamAddons - completedAddons);

  const launchStream = (stream: ParsedStream) => {
    if (!targetVideoId) {
      return;
    }
    onPlay({
      stream,
      streams: filteredStreams.length > 0 ? filteredStreams : streams,
      meta,
      videoId: targetVideoId,
      episode: selectedEpisode,
      startOffsetSec: resumeOffsetSec,
    });
  };

  return (
    <View style={styles.root}>
      {meta.background || meta.poster ? (
        <Image
          source={{uri: meta.background || meta.poster}}
          aria-label={meta.name}
          style={styles.backdrop}
          resizeMode="cover"
        />
      ) : null}
      <GradientScrim direction="left" color={COLORS.bg} maxOpacity={0.97} />
      <GradientScrim direction="bottom" color={COLORS.bg} maxOpacity={0.95} />

      <View style={styles.splitContainer}>
        {/* LEFT PANE: Title, Metadata, Actions & Episodes */}
        <View style={styles.leftPane}>
          <View style={styles.topNavRow}>
            <FocusableButton
              label={t('detail.back')}
              variant="ghost"
              compact
              pill
              onPress={onBack}
            />
            {meta.type ? (
              <View style={styles.typePill}>
                <Text style={styles.typePillText}>
                  {meta.type === 'series'
                    ? t('home.typeSeries')
                    : t('home.typeMovie')}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.titleBlock}>
            {showLogoImage ? (
              <Image
                source={{uri: meta.logo}}
                aria-label={meta.name}
                style={styles.logoImg}
                resizeMode="contain"
                onError={() => setFailedLogoUrl(meta.logo || null)}
              />
            ) : (
              <Text style={styles.title} numberOfLines={2}>
                {meta.name}
              </Text>
            )}
          </View>

          <View style={styles.metaRow}>
            {meta.imdbRating ? (
              <View style={styles.imdbPill}>
                <Text style={styles.imdbLabel}>IMDb</Text>
                <Text style={styles.imdbVal}>★ {meta.imdbRating}</Text>
              </View>
            ) : null}
            {meta.releaseInfo || meta.year ? (
              <Text style={styles.metaChip}>
                {meta.releaseInfo || meta.year}
              </Text>
            ) : null}
            {meta.runtime ? (
              <Text style={styles.metaChip}>{meta.runtime}</Text>
            ) : null}
            {meta.genres && meta.genres.length > 0 ? (
              <Text style={styles.genresText} numberOfLines={1}>
                {meta.genres.slice(0, 3).join(' · ')}
              </Text>
            ) : null}
          </View>

          {meta.description ? (
            <Text style={styles.desc} numberOfLines={type === 'series' ? 3 : 5}>
              {meta.description}
            </Text>
          ) : null}

          {meta.cast && meta.cast.length > 0 ? (
            <Text style={styles.cast} numberOfLines={1}>
              {t('detail.cast', {cast: meta.cast.slice(0, 5).join(', ')})}
            </Text>
          ) : null}

          <TVFocusGuideView autoFocus style={styles.actionsRow}>
            {streams.length > 0 ? (
              <FocusableButton
                label={
                  resumeOffsetSec > 10
                    ? t('detail.resume', {time: formatTime(resumeOffsetSec)})
                    : t('detail.play')
                }
                variant="primary"
                pill
                hasTVPreferredFocus
                onPress={() => launchStream(streams[0])}
              />
            ) : null}

            <FocusableButton
              label={inLib ? t('detail.inLibrary') : t('detail.addToLibrary')}
              variant={inLib ? 'secondary' : 'ghost'}
              pill
              hasTVPreferredFocus={streams.length === 0}
              onPress={() => toggleLibraryItem(meta)}
            />

            <FocusableButton
              label={t('detail.refresh')}
              variant="ghost"
              pill
              onPress={() => targetVideoId && loadStreams(targetVideoId, true)}
            />
          </TVFocusGuideView>

          {type === 'series' && seasons.length > 0 ? (
            <View style={styles.seriesPanel}>
              <TVFocusGuideView autoFocus style={styles.seasonsBar}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.seasonsScroll}>
                  {seasons.map((sNum) => (
                    <View key={`s-${sNum}`} style={styles.seasonBtnWrap}>
                      <FocusableButton
                        label={
                          sNum === 0
                            ? t('detail.specials')
                            : t('detail.seasonShort', {season: sNum})
                        }
                        compact
                        pill
                        active={selectedSeason === sNum}
                        variant={selectedSeason === sNum ? 'primary' : 'ghost'}
                        onPress={() => {
                          setSelectedSeason(sNum);
                          const first = (meta.videos || []).find(
                            (v) => v.season === sNum,
                          );
                          if (first) {
                            setSelectedEpisode(first);
                          }
                        }}
                      />
                    </View>
                  ))}
                </ScrollView>
              </TVFocusGuideView>

              <TVFocusGuideView autoFocus style={styles.episodesWrap}>
                <FlatList
                  data={seasonEpisodes}
                  keyExtractor={(ep) => ep.id}
                  showsVerticalScrollIndicator={false}
                  initialNumToRender={8}
                  maxToRenderPerBatch={8}
                  windowSize={5}
                  updateCellsBatchingPeriod={50}
                  removeClippedSubviews={false}
                  renderItem={({item: ep}) => {
                    const active = selectedEpisode?.id === ep.id;
                    const focused = focusedEpId === ep.id;
                    const epFallback = t('detail.episodeFallback', {
                      episode: ep.episode,
                    });
                    return (
                      <Pressable
                        role="button"
                        aria-label={`${t('detail.seasonShort', {
                          season: ep.season,
                        })} E${ep.episode} ${ep.title || ep.name || ''}`}
                        accessibilityHint={t('detail.episodeSelectHint')}
                        onPress={() => setSelectedEpisode(ep)}
                        onFocus={() => setFocusedEpId(ep.id)}
                        onBlur={() =>
                          setFocusedEpId((cur) => (cur === ep.id ? null : cur))
                        }
                        style={[
                          styles.epRow,
                          active && styles.epRowActive,
                          focused && styles.epRowFocused,
                        ]}>
                        {ep.thumbnail ? (
                          <Image
                            source={{uri: ep.thumbnail}}
                            aria-label={ep.title || epFallback}
                            style={styles.epThumb}
                            resizeMode="cover"
                          />
                        ) : (
                          <View style={styles.epThumbFallback}>
                            <Text style={styles.epThumbText}>
                              E{ep.episode}
                            </Text>
                          </View>
                        )}
                        <View style={styles.epInfo}>
                          <Text style={styles.epCode}>
                            {t('detail.episodeLabel', {episode: ep.episode})}
                          </Text>
                          <Text style={styles.epTitle} numberOfLines={1}>
                            {ep.title || ep.name || epFallback}
                          </Text>
                          {ep.overview ? (
                            <Text style={styles.epOverview} numberOfLines={1}>
                              {ep.overview}
                            </Text>
                          ) : null}
                        </View>
                      </Pressable>
                    );
                  }}
                />
              </TVFocusGuideView>
            </View>
          ) : null}
        </View>

        {/* RIGHT PANE: Progressive Streams Panel */}
        <View style={styles.rightPane}>
          <View style={styles.streamsHeader}>
            <View style={styles.streamsTitleWrap}>
              <Text style={styles.streamsHeading}>
                {t('detail.streamsHeading')}
              </Text>
              {selectedEpisode ? (
                <View style={styles.epTagPill}>
                  <Text style={styles.epTagText}>
                    {t('cw.seasonEpisodeTag', {
                      season: selectedEpisode.season,
                      episode: selectedEpisode.episode,
                    })}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.streamsStatusRow}>
              {loadingStreams && pendingAddons > 0 ? (
                <View style={styles.loadingPill}>
                  <ActivityIndicator size="small" color={COLORS.accentBright} />
                  <Text style={styles.loadingPillText}>
                    {pendingAddons}{' '}
                    {pendingAddons === 1
                      ? t('detail.addonSingular')
                      : t('detail.addonPlural')}
                    ...
                  </Text>
                </View>
              ) : null}
              <Text style={styles.streamsCount}>
                {filteredStreams.length === 1
                  ? t('detail.streamsCountSingle')
                  : t('detail.streamsCount', {count: filteredStreams.length})}
                {skippedP2p > 0 ? ` · ${skippedP2p} P2P` : ''}
              </Text>
            </View>
          </View>

          {addonTabs.length > 1 ? (
            <TVFocusGuideView autoFocus style={styles.addonFilterBar}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.addonFilterScroll}>
                <View style={styles.filterBtnWrap}>
                  <FocusableButton
                    label={t('detail.allStreams', {count: streams.length})}
                    compact
                    pill
                    active={selectedAddonFilter === 'all'}
                    variant={selectedAddonFilter === 'all' ? 'primary' : 'ghost'}
                    onPress={() => setSelectedAddonFilter('all')}
                  />
                </View>
                {addonTabs.map((tab) => (
                  <View key={tab.key} style={styles.filterBtnWrap}>
                    <FocusableButton
                      label={`${tab.label} (${tab.count})`}
                      compact
                      pill
                      active={selectedAddonFilter === tab.key}
                      variant={
                        selectedAddonFilter === tab.key ? 'primary' : 'ghost'
                      }
                      onPress={() => setSelectedAddonFilter(tab.key)}
                    />
                  </View>
                ))}
              </ScrollView>
            </TVFocusGuideView>
          ) : null}

          {loadingStreams && streams.length === 0 ? (
            <View style={styles.loadingStreamsBox}>
              <ActivityIndicator size="large" color={COLORS.accent} />
              <Text style={styles.loadingStreamsTitle}>
                {t('detail.loadingStreamsTitle')}
              </Text>
              <Text style={styles.loadingStreamsSub}>
                {t('detail.loadingStreamsSub')}
              </Text>
            </View>
          ) : filteredStreams.length === 0 ? (
            <View style={styles.emptyStreams}>
              <Text style={styles.emptyStreamsTitle}>
                {t('detail.emptyStreamsTitle')}
              </Text>
              <Text style={styles.emptyStreamsSub}>
                {skippedP2p > 0
                  ? t('detail.emptyStreamsSkippedP2p', {count: skippedP2p})
                  : t('detail.emptyStreamsNone')}
              </Text>
            </View>
          ) : (
            <TVFocusGuideView autoFocus style={styles.streamsListWrap}>
              <FlatList
                data={filteredStreams}
                keyExtractor={(item) => item.id}
                showsVerticalScrollIndicator={false}
                initialNumToRender={8}
                maxToRenderPerBatch={8}
                windowSize={5}
                updateCellsBatchingPeriod={50}
                removeClippedSubviews={false}
                renderItem={({item: stream}) => {
                  const isFocused = focusedStreamId === stream.id;
                  return (
                    <Pressable
                      role="button"
                      aria-label={`${stream.addonName} ${stream.resolution || ''} ${stream.title}`}
                      accessibilityHint={t('detail.playStreamHint')}
                      onPress={() => launchStream(stream)}
                      onFocus={() => setFocusedStreamId(stream.id)}
                      onBlur={() =>
                        setFocusedStreamId((cur) =>
                          cur === stream.id ? null : cur,
                        )
                      }
                      style={[
                        styles.streamRow,
                        isFocused && styles.streamRowFocused,
                      ]}>
                      <View style={styles.streamLeftCol}>
                        <View style={styles.resRow}>
                          <View
                            style={[
                              styles.resBadge,
                              getResolutionBadgeStyle(stream.resolution),
                            ]}>
                            <Text style={styles.resBadgeText}>
                              {stream.resolution || 'HD'}
                            </Text>
                          </View>
                          {stream.isCached ? (
                            <View style={styles.cachedBadge}>
                              <Text style={styles.cachedBadgeText}>⚡</Text>
                            </View>
                          ) : stream.isTorrentServer ? (
                            <View style={styles.serverBadge}>
                              <Text style={styles.serverBadgeText}>SRV</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={styles.streamAddon} numberOfLines={1}>
                          {stream.addonName}
                        </Text>
                      </View>

                      <View style={styles.streamMainCol}>
                        <Text style={styles.streamTitle} numberOfLines={2}>
                          {stream.title}
                        </Text>
                        <View style={styles.streamMetaChips}>
                          {stream.sizeLabel ? (
                            <View style={styles.specChip}>
                              <Text style={styles.specChipText}>
                                {stream.sizeLabel}
                              </Text>
                            </View>
                          ) : null}
                          {typeof stream.seeders === 'number' ? (
                            <View style={styles.specChip}>
                              <Text style={styles.specChipText}>
                                👤 {stream.seeders}
                              </Text>
                            </View>
                          ) : null}
                          {stream.badges.slice(0, 4).map((b) => (
                            <View key={b} style={styles.specChip}>
                              <Text style={styles.specChipText}>{b}</Text>
                            </View>
                          ))}
                        </View>
                      </View>

                      <View
                        style={[
                          styles.playIconBtn,
                          isFocused && styles.playIconBtnFocused,
                        ]}>
                        <PlayTriangleIcon size={s(13)} color="#FFFFFF" />
                      </View>
                    </Pressable>
                  );
                }}
              />
            </TVFocusGuideView>
          )}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.48,
  },
  splitContainer: {
    flex: 1,
    flexDirection: 'row',
    paddingHorizontal: s(48),
    paddingVertical: s(32),
    gap: s(36),
  },
  leftPane: {
    flex: 0.45,
  },
  topNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    marginBottom: s(16),
  },
  typePill: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: s(999),
    paddingHorizontal: s(12),
    paddingVertical: s(5),
  },
  typePillText: {
    color: COLORS.textSecondary,
    fontSize: fs(13),
    fontWeight: '700',
    letterSpacing: s(1),
  },
  titleBlock: {
    marginBottom: s(10),
  },
  logoImg: {
    height: s(88),
    width: s(420),
  },
  title: {
    color: COLORS.text,
    fontSize: fs(42),
    fontWeight: '800',
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: s(10),
    marginBottom: s(12),
  },
  imdbPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(5),
    backgroundColor: COLORS.goldSoft,
    borderWidth: 1,
    borderColor: 'rgba(245, 197, 24, 0.42)',
    borderRadius: s(6),
    paddingHorizontal: s(10),
    paddingVertical: s(4),
  },
  imdbLabel: {
    color: COLORS.gold,
    fontSize: fs(14),
    fontWeight: '800',
  },
  imdbVal: {
    color: COLORS.text,
    fontSize: fs(15),
    fontWeight: '700',
  },
  metaChip: {
    color: COLORS.text,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: s(10),
    paddingVertical: s(4),
    borderRadius: s(6),
    fontSize: fs(15),
    fontWeight: '600',
  },
  genresText: {
    color: COLORS.textSecondary,
    fontSize: fs(16),
    fontWeight: '600',
  },
  desc: {
    color: COLORS.textSecondary,
    fontSize: fs(18),
    lineHeight: fs(26),
  },
  cast: {
    color: COLORS.textMuted,
    fontSize: fs(15),
    marginTop: s(8),
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(12),
    marginTop: s(18),
  },
  seriesPanel: {
    flex: 1,
    marginTop: s(20),
  },
  seasonsBar: {
    marginBottom: s(12),
  },
  seasonsScroll: {
    paddingRight: s(12),
  },
  seasonBtnWrap: {
    marginRight: s(8),
  },
  episodesWrap: {
    flex: 1,
  },
  epRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceGlass,
    borderRadius: s(12),
    borderWidth: s(2.5),
    borderColor: COLORS.border,
    padding: s(10),
    marginBottom: s(10),
    gap: s(14),
  },
  epRowActive: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accentSoft,
  },
  epRowFocused: {
    borderColor: COLORS.focusBorder,
    backgroundColor: COLORS.surfaceFocused,
  },
  epThumb: {
    width: s(124),
    height: s(70),
    borderRadius: s(8),
    backgroundColor: COLORS.surfaceElevated,
  },
  epThumbFallback: {
    width: s(124),
    height: s(70),
    borderRadius: s(8),
    backgroundColor: COLORS.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  epThumbText: {
    color: COLORS.accentBright,
    fontSize: fs(20),
    fontWeight: '800',
  },
  epInfo: {
    flex: 1,
  },
  epCode: {
    color: COLORS.accentBright,
    fontSize: fs(13),
    fontWeight: '700',
    letterSpacing: s(0.8),
  },
  epTitle: {
    color: COLORS.text,
    fontSize: fs(17),
    fontWeight: '700',
    marginTop: s(2),
  },
  epOverview: {
    color: COLORS.textMuted,
    fontSize: fs(14),
    marginTop: s(2),
  },
  rightPane: {
    flex: 0.55,
    backgroundColor: 'rgba(15, 13, 26, 0.84)',
    borderRadius: s(20),
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: s(24),
  },
  streamsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: s(14),
  },
  streamsTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
  },
  streamsHeading: {
    color: COLORS.text,
    fontSize: fs(25),
    fontWeight: '800',
  },
  epTagPill: {
    backgroundColor: COLORS.accentSoft,
    borderRadius: s(8),
    paddingHorizontal: s(10),
    paddingVertical: s(4),
  },
  epTagText: {
    color: COLORS.accentBright,
    fontSize: fs(15),
    fontWeight: '700',
  },
  streamsStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
  },
  loadingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: s(999),
    paddingHorizontal: s(12),
    paddingVertical: s(4),
  },
  loadingPillText: {
    color: COLORS.accentBright,
    fontSize: fs(14),
    fontWeight: '600',
  },
  streamsCount: {
    color: COLORS.textSecondary,
    fontSize: fs(16),
    fontWeight: '600',
  },
  addonFilterBar: {
    marginBottom: s(14),
  },
  addonFilterScroll: {
    paddingRight: s(12),
  },
  filterBtnWrap: {
    marginRight: s(8),
  },
  loadingStreamsBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: s(40),
  },
  loadingStreamsTitle: {
    color: COLORS.text,
    fontSize: fs(22),
    fontWeight: '700',
    marginTop: s(16),
  },
  loadingStreamsSub: {
    color: COLORS.textSecondary,
    fontSize: fs(17),
    textAlign: 'center',
    marginTop: s(8),
  },
  emptyStreams: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: s(36),
  },
  emptyStreamsTitle: {
    color: COLORS.text,
    fontSize: fs(22),
    fontWeight: '700',
  },
  emptyStreamsSub: {
    color: COLORS.textSecondary,
    fontSize: fs(17),
    textAlign: 'center',
    lineHeight: fs(25),
    marginTop: s(10),
  },
  streamsListWrap: {
    flex: 1,
  },
  streamRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: s(12),
    borderWidth: s(2.5),
    borderColor: COLORS.border,
    paddingHorizontal: s(18),
    paddingVertical: s(14),
    marginBottom: s(10),
    gap: s(18),
  },
  streamRowFocused: {
    borderColor: COLORS.focusBorder,
    backgroundColor: COLORS.surfaceFocused,
  },
  streamLeftCol: {
    width: s(148),
  },
  resRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    marginBottom: s(6),
  },
  resBadge: {
    borderRadius: s(6),
    paddingHorizontal: s(9),
    paddingVertical: s(3),
  },
  resBadge4K: {
    backgroundColor: 'rgba(245, 197, 24, 0.22)',
    borderWidth: 1,
    borderColor: COLORS.gold,
  },
  resBadge1080: {
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accent,
  },
  resBadge720: {
    backgroundColor: COLORS.cyanSoft,
    borderWidth: 1,
    borderColor: COLORS.cyan,
  },
  resBadgeSD: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  resBadgeText: {
    color: COLORS.text,
    fontSize: fs(14),
    fontWeight: '800',
  },
  cachedBadge: {
    backgroundColor: COLORS.emeraldSoft,
    borderWidth: 1,
    borderColor: COLORS.emerald,
    borderRadius: s(6),
    paddingHorizontal: s(7),
    paddingVertical: s(3),
  },
  cachedBadgeText: {
    color: COLORS.emerald,
    fontSize: fs(13),
    fontWeight: '800',
  },
  serverBadge: {
    backgroundColor: COLORS.cyanSoft,
    borderWidth: 1,
    borderColor: COLORS.cyan,
    borderRadius: s(6),
    paddingHorizontal: s(7),
    paddingVertical: s(3),
  },
  serverBadgeText: {
    color: COLORS.cyan,
    fontSize: fs(12),
    fontWeight: '800',
  },
  streamAddon: {
    color: COLORS.textSecondary,
    fontSize: fs(15),
    fontWeight: '600',
  },
  streamMainCol: {
    flex: 1,
  },
  streamTitle: {
    color: COLORS.text,
    fontSize: fs(18),
    fontWeight: '700',
  },
  streamMetaChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(6),
    marginTop: s(6),
  },
  specChip: {
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: s(5),
    paddingHorizontal: s(8),
    paddingVertical: s(2),
  },
  specChipText: {
    color: COLORS.textSecondary,
    fontSize: fs(13),
    fontWeight: '600',
  },
  playIconBtn: {
    width: s(42),
    height: s(42),
    borderRadius: s(21),
    backgroundColor: COLORS.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playIconBtnFocused: {
    backgroundColor: COLORS.accent,
  },
});
