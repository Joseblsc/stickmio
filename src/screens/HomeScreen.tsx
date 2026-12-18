import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  FlatList,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {fetchCatalog} from '../api/addonClient';
import {FocusableButton} from '../components/FocusableButton';
import {GradientScrim} from '../components/GradientScrim';
import {PosterCard} from '../components/PosterCard';
import {useApp} from '../context/AppContext';
import {useI18n} from '../i18n/useI18n';
import {COLORS, fs, s} from '../theme/theme';
import {AddonDescriptor, MetaPreview} from '../types/stremio';
import {formatContinueWatchingBadge} from '../utils/continueWatching';

interface CatalogRowData {
  key: string;
  title: string;
  addonName: string;
  items: MetaPreview[];
}

interface HomeScreenProps {
  onOpenDetail: (item: MetaPreview) => void;
}

const SKELETON_ITEMS = [0, 1, 2, 3, 4, 5, 6];

export const HomeScreen: React.FC<HomeScreenProps> = ({onOpenDetail}) => {
  const {enabledAddons, continueWatching, syncing} = useApp();
  const {language, t} = useI18n();
  const [rowsByKey, setRowsByKey] = useState<Record<string, CatalogRowData>>({});
  const [loading, setLoading] = useState(true);
  const [spotlight, setSpotlight] = useState<MetaPreview | null>(null);
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const catalogTargets = useMemo(() => {
    const targets: Array<{
      key: string;
      title: string;
      addonName: string;
      addon: AddonDescriptor;
      type: string;
      id: string;
    }> = [];

    for (const addon of enabledAddons) {
      for (const cat of addon.manifest.catalogs || []) {
        const requiresSearch =
          cat.extraRequired?.includes('search') ||
          cat.extra?.some((e) => e.name === 'search' && e.isRequired);
        if (requiresSearch) {
          continue;
        }
        let catTitle: string;
        if (addon.manifest.id === 'com.linvo.cinemeta') {
          if (cat.type === 'movie' && cat.id === 'top') {
            catTitle = t('home.catalogTopMovies');
          } else if (cat.type === 'series' && cat.id === 'top') {
            catTitle = t('home.catalogTopSeries');
          } else if (cat.type === 'movie' && cat.id === 'year') {
            catTitle = t('home.catalogYearMovies');
          } else if (cat.type === 'series' && cat.id === 'year') {
            catTitle = t('home.catalogYearSeries');
          } else {
            catTitle =
              cat.name ||
              (cat.type === 'movie'
                ? t('home.moviesLabel')
                : cat.type === 'series'
                ? t('home.seriesLabel')
                : cat.type);
          }
        } else {
          const typeLabel =
            cat.type === 'movie'
              ? t('home.moviesLabel')
              : cat.type === 'series'
              ? t('home.seriesLabel')
              : cat.type;
          catTitle = cat.name || typeLabel;
        }
        targets.push({
          key: `${addon.transportUrl}-${cat.type}-${cat.id}`,
          title: catTitle,
          addonName: addon.manifest.name,
          addon,
          type: cat.type,
          id: cat.id,
        });
        if (targets.length >= 8) {
          return targets;
        }
      }
    }
    return targets;
  }, [enabledAddons, t]);

  const loadCatalogs = useCallback(
    async (forceRefresh = false) => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setRowsByKey({});

      let resolvedCount = 0;
      const total = catalogTargets.length;
      if (total === 0) {
        setLoading(false);
        return;
      }

      await Promise.allSettled(
        catalogTargets.map(async (target) => {
          try {
            const items = await fetchCatalog(
              target.addon,
              target.type,
              target.id,
              {forceRefresh, signal: controller.signal},
            );
            if (controller.signal.aborted) {
              return;
            }
            const trimmed = items.slice(0, 20);
            if (trimmed.length > 0) {
              setRowsByKey((prev) => ({
                ...prev,
                [target.key]: {
                  key: target.key,
                  title: target.title,
                  addonName: target.addonName,
                  items: trimmed,
                },
              }));
              setSpotlight((prev) => prev || trimmed[0]);
            }
          } finally {
            resolvedCount += 1;
            if (!controller.signal.aborted && resolvedCount >= total) {
              setLoading(false);
            }
          }
        }),
      );
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    },
    [catalogTargets],
  );

  useEffect(() => {
    loadCatalogs(false);
    return () => {
      abortRef.current?.abort();
    };
  }, [loadCatalogs]);

  const rows = useMemo(() => {
    const ordered: CatalogRowData[] = [];
    for (const target of catalogTargets) {
      const row = rowsByKey[target.key];
      if (row && row.items.length > 0) {
        ordered.push(row);
      }
    }
    return ordered;
  }, [catalogTargets, rowsByKey]);

  const activeSpotlight = useMemo<MetaPreview | null>(() => {
    if (spotlight) {
      return spotlight;
    }
    if (continueWatching.length > 0) {
      const cw = continueWatching[0];
      return {
        id: cw._id,
        type: cw.type,
        name: cw.name,
        poster: cw.poster,
        background: cw.background,
        logo: cw.logo,
        releaseInfo: cw.year,
      };
    }
    return rows[0]?.items[0] || null;
  }, [spotlight, continueWatching, rows]);

  const showLogoImage = Boolean(
    activeSpotlight?.logo && activeSpotlight.logo !== failedLogoUrl,
  );

  return (
    <View style={styles.root}>
      <View style={styles.backdropStage}>
        {activeSpotlight?.background || activeSpotlight?.poster ? (
          <Image
            source={{
              uri: activeSpotlight.background || activeSpotlight.poster,
            }}
            aria-label={activeSpotlight?.name || t('home.backdropLabel')}
            style={styles.heroBg}
            resizeMode="cover"
          />
        ) : null}
        <GradientScrim direction="left" color={COLORS.bg} maxOpacity={0.96} />
        <GradientScrim direction="bottom" color={COLORS.bg} maxOpacity={1} />
      </View>

      <View style={styles.hero}>
        <View style={styles.heroTopBar}>
          <View style={styles.heroEyebrowPill}>
            <View
              style={[
                styles.statusDot,
                syncing ? styles.statusDotSyncing : styles.statusDotReady,
              ]}
            />
            <Text style={styles.heroEyebrow}>
              {syncing ? t('home.syncingAccount') : t('home.boardTitle')}
            </Text>
          </View>
        </View>

        <View style={styles.heroContent}>
          {showLogoImage ? (
            <Image
              source={{uri: activeSpotlight!.logo}}
              aria-label={activeSpotlight!.name}
              style={styles.heroLogo}
              resizeMode="contain"
              onError={() => setFailedLogoUrl(activeSpotlight?.logo || null)}
            />
          ) : (
            <Text style={styles.heroTitle} numberOfLines={2}>
              {activeSpotlight?.name || t('home.welcomeTitle')}
            </Text>
          )}

          <View style={styles.heroMetaRow}>
            {activeSpotlight?.imdbRating ? (
              <View style={styles.imdbPill}>
                <Text style={styles.imdbLabel}>IMDb</Text>
                <Text style={styles.imdbValue}>
                  ★ {activeSpotlight.imdbRating}
                </Text>
              </View>
            ) : null}
            {activeSpotlight?.releaseInfo ? (
              <View style={styles.metaPill}>
                <Text style={styles.metaPillText}>
                  {activeSpotlight.releaseInfo}
                </Text>
              </View>
            ) : null}
            {activeSpotlight?.type ? (
              <View style={styles.metaPill}>
                <Text style={styles.metaPillText}>
                  {activeSpotlight.type === 'series'
                    ? t('home.typeSeries')
                    : t('home.typeMovie')}
                </Text>
              </View>
            ) : null}
            {activeSpotlight?.genres && activeSpotlight.genres.length > 0 ? (
              <Text style={styles.heroGenres} numberOfLines={1}>
                {activeSpotlight.genres.slice(0, 3).join(' · ')}
              </Text>
            ) : null}
          </View>

          <Text style={styles.heroDesc} numberOfLines={2}>
            {activeSpotlight?.description || t('home.defaultDesc')}
          </Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {continueWatching.length > 0 ? (
          <View style={styles.rowSection}>
            <View style={styles.rowHeader}>
              <Text style={styles.rowTitle}>{t('home.continueWatching')}</Text>
              <Text style={styles.rowTag}>{continueWatching.length}</Text>
            </View>
            <TVFocusGuideView autoFocus>
              <FlatList
                horizontal
                data={continueWatching}
                keyExtractor={(item) => `cw-${item._id}`}
                showsHorizontalScrollIndicator={false}
                initialNumToRender={8}
                maxToRenderPerBatch={8}
                windowSize={5}
                updateCellsBatchingPeriod={50}
                removeClippedSubviews={false}
                renderItem={({item, index}) => {
                  const preview: MetaPreview = {
                    id: item._id,
                    type: item.type,
                    name: item.name,
                    poster: item.poster,
                    background: item.background,
                    logo: item.logo,
                    releaseInfo: item.year,
                  };
                  const ratio =
                    item.state.duration > 0 && item.state.timeOffset > 1000
                      ? item.state.timeOffset / item.state.duration
                      : 0.06;
                  return (
                    <PosterCard
                      item={preview}
                      hasTVPreferredFocus={index === 0}
                      progressRatio={ratio}
                      badgeText={formatContinueWatchingBadge(item, language)}
                      onFocus={() => setSpotlight(preview)}
                      onPress={() => onOpenDetail(preview)}
                    />
                  );
                }}
              />
            </TVFocusGuideView>
          </View>
        ) : null}

        {loading && rows.length === 0 ? (
          <View style={styles.rowSection}>
            <View style={styles.skeletonTitle} />
            <View style={styles.skeletonRow}>
              {SKELETON_ITEMS.map((idx) => (
                <View key={idx} style={styles.skeletonCard} />
              ))}
            </View>
          </View>
        ) : null}

        {!loading && rows.length === 0 ? (
          <View style={styles.centerBox}>
            <Text style={styles.emptyTitle}>{t('home.emptyTitle')}</Text>
            <Text style={styles.emptySub}>{t('home.emptySub')}</Text>
            <View style={styles.retryWrap}>
              <FocusableButton
                label={t('home.retry')}
                variant="primary"
                hasTVPreferredFocus
                onPress={() => loadCatalogs(true)}
              />
            </View>
          </View>
        ) : null}

        {rows.map((row, rowIndex) => (
          <View key={row.key} style={styles.rowSection}>
            <View style={styles.rowHeader}>
              <Text style={styles.rowTitle}>{row.title}</Text>
              <Text style={styles.rowAddonTag}>{row.addonName}</Text>
            </View>
            <TVFocusGuideView autoFocus>
              <FlatList
                horizontal
                data={row.items}
                keyExtractor={(item) => `${row.key}-${item.id}`}
                showsHorizontalScrollIndicator={false}
                initialNumToRender={8}
                maxToRenderPerBatch={8}
                windowSize={5}
                updateCellsBatchingPeriod={50}
                removeClippedSubviews={false}
                renderItem={({item, index}) => (
                  <PosterCard
                    item={item}
                    hasTVPreferredFocus={
                      continueWatching.length === 0 &&
                      rowIndex === 0 &&
                      index === 0
                    }
                    onFocus={() => setSpotlight(item)}
                    onPress={() => onOpenDetail(item)}
                  />
                )}
              />
            </TVFocusGuideView>
          </View>
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  backdropStage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: s(640),
    overflow: 'hidden',
  },
  heroBg: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.62,
  },
  hero: {
    height: s(370),
    justifyContent: 'space-between',
    paddingHorizontal: s(48),
    paddingTop: s(28),
    paddingBottom: s(22),
  },
  heroTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  heroEyebrowPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
    backgroundColor: 'rgba(21, 19, 36, 0.72)',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: s(999),
    paddingHorizontal: s(14),
    paddingVertical: s(6),
  },
  statusDot: {
    width: s(8),
    height: s(8),
    borderRadius: s(4),
  },
  statusDotReady: {
    backgroundColor: COLORS.accentBright,
  },
  statusDotSyncing: {
    backgroundColor: COLORS.emerald,
  },
  heroEyebrow: {
    color: COLORS.textSecondary,
    fontSize: fs(13),
    fontWeight: '700',
    letterSpacing: s(1.3),
  },
  heroContent: {
    maxWidth: s(820),
  },
  heroLogo: {
    height: s(92),
    width: s(440),
    marginBottom: s(12),
  },
  heroTitle: {
    color: COLORS.text,
    fontSize: fs(48),
    fontWeight: '800',
    marginBottom: s(10),
  },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: s(10),
    marginBottom: s(12),
  },
  imdbPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(6),
    backgroundColor: COLORS.goldSoft,
    borderWidth: 1,
    borderColor: 'rgba(245, 197, 24, 0.4)',
    borderRadius: s(6),
    paddingHorizontal: s(10),
    paddingVertical: s(4),
  },
  imdbLabel: {
    color: COLORS.gold,
    fontSize: fs(14),
    fontWeight: '800',
  },
  imdbValue: {
    color: COLORS.text,
    fontSize: fs(15),
    fontWeight: '700',
  },
  metaPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: s(6),
    paddingHorizontal: s(10),
    paddingVertical: s(4),
  },
  metaPillText: {
    color: COLORS.text,
    fontSize: fs(14),
    fontWeight: '700',
  },
  heroGenres: {
    color: COLORS.textSecondary,
    fontSize: fs(16),
    fontWeight: '600',
  },
  heroDesc: {
    color: COLORS.textSecondary,
    fontSize: fs(19),
    lineHeight: fs(27),
    maxWidth: s(740),
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: s(10),
    paddingBottom: s(40),
    paddingLeft: s(48),
    paddingRight: s(24),
  },
  rowSection: {
    marginBottom: s(32),
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    marginBottom: s(14),
  },
  rowTitle: {
    color: COLORS.text,
    fontSize: fs(24),
    fontWeight: '700',
  },
  rowTag: {
    color: COLORS.accentBright,
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: s(10),
    paddingVertical: s(2),
    borderRadius: s(999),
    fontSize: fs(14),
    fontWeight: '700',
  },
  rowAddonTag: {
    color: COLORS.textMuted,
    fontSize: fs(15),
    fontWeight: '600',
  },
  skeletonTitle: {
    width: s(240),
    height: s(26),
    borderRadius: s(6),
    backgroundColor: COLORS.surfaceElevated,
    marginBottom: s(16),
  },
  skeletonRow: {
    flexDirection: 'row',
    gap: s(20),
  },
  skeletonCard: {
    width: s(186),
    height: s(278),
    borderRadius: s(10),
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: s(70),
  },
  emptyTitle: {
    color: COLORS.text,
    fontSize: fs(24),
    fontWeight: '700',
  },
  emptySub: {
    color: COLORS.textSecondary,
    fontSize: fs(18),
    marginTop: s(8),
  },
  retryWrap: {
    marginTop: s(20),
  },
});
