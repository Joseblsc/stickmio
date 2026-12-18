import React, {useCallback, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {DEFAULT_ADDONS, fetchCatalog} from '../api/addonClient';
import {CatalogRow, CatalogRowItem} from '../components/CatalogRow';
import {FocusableButton} from '../components/FocusableButton';
import {useApp} from '../context/AppContext';
import {useAnchoredRowScroll} from '../hooks/useAnchoredRowScroll';
import {TranslationKey} from '../i18n';
import {useI18n} from '../i18n/useI18n';
import {COLORS, fs, s} from '../theme/theme';
import {AddonDescriptor, MetaPreview} from '../types/stremio';

interface SearchScreenProps {
  onOpenDetail: (item: MetaPreview) => void;
}

const DISCOVER_GENRES: Array<{labelKey: TranslationKey; value: string}> = [
  {labelKey: 'genre.action', value: 'Action'},
  {labelKey: 'genre.scifi', value: 'Sci-Fi'},
  {labelKey: 'genre.comedy', value: 'Comedy'},
  {labelKey: 'genre.drama', value: 'Drama'},
  {labelKey: 'genre.thriller', value: 'Thriller'},
  {labelKey: 'genre.animation', value: 'Animation'},
];

const MOVIES_ROW_KEY = 'search-movies';
const SERIES_ROW_KEY = 'search-series';
const SEARCH_TOP_INSET = s(14);
const SEARCH_DEFAULT_VIEWPORT_HEIGHT = s(820);
const SEARCH_ESTIMATED_ROW_HEIGHT = s(388);
const SEARCH_MIN_BOTTOM_PADDING = s(420);

export const SearchScreen: React.FC<SearchScreenProps> = ({onOpenDetail}) => {
  const {enabledAddons} = useApp();
  const {t} = useI18n();
  const [query, setQuery] = useState('');
  const [activeGenre, setActiveGenre] = useState<string | null>(null);
  const [inputFocused, setInputFocused] = useState(false);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [movieResults, setMovieResults] = useState<MetaPreview[]>([]);
  const [seriesResults, setSeriesResults] = useState<MetaPreview[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const {
    scrollViewRef,
    paddingBottom,
    onViewportLayout,
    registerRowLayout,
    scrollToRow,
    resetScroll,
    clearActiveRow,
  } = useAnchoredRowScroll({
    topInset: SEARCH_TOP_INSET,
    defaultViewportHeight: SEARCH_DEFAULT_VIEWPORT_HEIGHT,
    estimatedRowHeight: SEARCH_ESTIMATED_ROW_HEIGHT,
    minPaddingBottom: SEARCH_MIN_BOTTOM_PADDING,
  });

  const searchableCatalogs = useMemo(() => {
    const list: Array<{addon: AddonDescriptor; type: string; id: string}> = [];
    for (const addon of enabledAddons) {
      for (const cat of addon.manifest.catalogs || []) {
        const supportsSearch =
          cat.extra?.some((e) => e.name === 'search') ||
          cat.extraSupported?.includes('search');
        if (supportsSearch) {
          list.push({addon, type: cat.type, id: cat.id});
        }
      }
    }
    return list;
  }, [enabledAddons]);

  const runSearch = useCallback(async () => {
    const trimmed = query.trim();
    if (!trimmed) {
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    resetScroll(false);
    setActiveGenre(null);
    setSearching(true);
    setHasSearched(true);
    setMovieResults([]);
    setSeriesResults([]);

    const moviesMap = new Map<string, MetaPreview>();
    const seriesMap = new Map<string, MetaPreview>();

    try {
      await Promise.allSettled(
        searchableCatalogs.map(async (cat) => {
          const metas = await fetchCatalog(cat.addon, cat.type, cat.id, {
            search: trimmed,
            signal: controller.signal,
          });
          if (controller.signal.aborted) {
            return;
          }
          let changedMovies = false;
          let changedSeries = false;
          for (const item of metas) {
            if (item.type === 'series' || cat.type === 'series') {
              if (!seriesMap.has(item.id)) {
                seriesMap.set(item.id, item);
                changedSeries = true;
              }
            } else if (!moviesMap.has(item.id)) {
              moviesMap.set(item.id, item);
              changedMovies = true;
            }
          }
          if (changedMovies) {
            setMovieResults(Array.from(moviesMap.values()));
          }
          if (changedSeries) {
            setSeriesResults(Array.from(seriesMap.values()));
          }
        }),
      );
    } finally {
      if (!controller.signal.aborted) {
        setSearching(false);
      }
    }
  }, [query, resetScroll, searchableCatalogs]);

  const discoverByGenre = useCallback(
    async (genreValue: string) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      resetScroll(false);
      setActiveGenre(genreValue);
      setHasSearched(true);
      setSearching(true);
      setMovieResults([]);
      setSeriesResults([]);

      const cinemeta =
        enabledAddons.find((a) => a.manifest.id === 'com.linvo.cinemeta') ||
        DEFAULT_ADDONS[0];

      try {
        const [movRes, serRes] = await Promise.allSettled([
          fetchCatalog(cinemeta, 'movie', 'top', {
            genre: genreValue,
            signal: controller.signal,
          }),
          fetchCatalog(cinemeta, 'series', 'top', {
            genre: genreValue,
            signal: controller.signal,
          }),
        ]);
        if (controller.signal.aborted) {
          return;
        }
        if (movRes.status === 'fulfilled') {
          setMovieResults(movRes.value.slice(0, 20));
        }
        if (serRes.status === 'fulfilled') {
          setSeriesResults(serRes.value.slice(0, 20));
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    },
    [enabledAddons, resetScroll],
  );

  const movieRowItems = useMemo<CatalogRowItem[]>(
    () =>
      movieResults.map((preview) => ({
        key: `sm-${preview.id}`,
        preview,
      })),
    [movieResults],
  );

  const seriesRowItems = useMemo<CatalogRowItem[]>(
    () =>
      seriesResults.map((preview) => ({
        key: `ss-${preview.id}`,
        preview,
      })),
    [seriesResults],
  );

  const handleRowItemFocus = useCallback(
    (rowKey: string) => {
      scrollToRow(rowKey, true);
    },
    [scrollToRow],
  );

  const handleTopStripFocus = useCallback(() => {
    if (clearActiveRow()) {
      scrollViewRef.current?.scrollTo({y: 0, animated: true});
    }
  }, [clearActiveRow, scrollViewRef]);

  const resultsContentStyle = useMemo(
    () => [styles.resultsContent, {paddingBottom}],
    [paddingBottom],
  );

  return (
    <View style={styles.root}>
      <View style={styles.topStrip}>
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.heading}>{t('search.heading')}</Text>
            <Text style={styles.subheading}>{t('search.subheading')}</Text>
          </View>
        </View>

        <TVFocusGuideView autoFocus style={styles.searchBarRow}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('search.placeholder')}
            placeholderTextColor={COLORS.textMuted}
            aria-label={t('search.ariaLabel')}
            accessibilityHint={t('search.hint')}
            returnKeyType="search"
            editable={true}
            showSoftInputOnFocus={true}
            onSubmitEditing={runSearch}
            onFocus={() => {
              setInputFocused(true);
              handleTopStripFocus();
            }}
            onBlur={() => setInputFocused(false)}
            style={[styles.input, inputFocused && styles.inputFocused]}
          />
          <FocusableButton
            label={
              searching && !activeGenre
                ? t('search.searching')
                : t('search.button')
            }
            variant="primary"
            pill
            hasTVPreferredFocus
            disabled={searching}
            onFocus={handleTopStripFocus}
            onPress={runSearch}
          />
          <FocusableButton
            label={t('search.clear')}
            variant="ghost"
            pill
            onFocus={handleTopStripFocus}
            onPress={() => {
              abortRef.current?.abort();
              resetScroll(false);
              setQuery('');
              setActiveGenre(null);
              setHasSearched(false);
              setSearching(false);
              setMovieResults([]);
              setSeriesResults([]);
            }}
          />
        </TVFocusGuideView>

        <TVFocusGuideView autoFocus style={styles.genresRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.genresScroll}>
            {DISCOVER_GENRES.map((g) => {
              const isSelected = activeGenre === g.value;
              return (
                <View key={g.value} style={styles.genreBtnWrap}>
                  <FocusableButton
                    label={t(g.labelKey)}
                    compact
                    pill
                    active={isSelected}
                    variant={isSelected ? 'primary' : 'ghost'}
                    onFocus={handleTopStripFocus}
                    onPress={() => discoverByGenre(g.value)}
                  />
                </View>
              );
            })}
          </ScrollView>
        </TVFocusGuideView>
      </View>

      <ScrollView
        ref={scrollViewRef}
        onLayout={onViewportLayout}
        style={styles.resultsScroll}
        contentContainerStyle={resultsContentStyle}
        showsVerticalScrollIndicator={false}>
        {searching && movieResults.length === 0 && seriesResults.length === 0 ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={COLORS.accent} />
            <Text style={styles.infoText}>
              {activeGenre
                ? t('search.loadingGenre')
                : t('search.loadingCatalogs')}
            </Text>
          </View>
        ) : null}

        {!searching &&
        hasSearched &&
        movieResults.length === 0 &&
        seriesResults.length === 0 ? (
          <View style={styles.centerBox}>
            <Text style={styles.infoText}>
              {activeGenre
                ? t('search.emptyGenre')
                : t('search.emptyQuery', {query: query.trim()})}
            </Text>
          </View>
        ) : null}

        {movieRowItems.length > 0 ? (
          <CatalogRow
            rowKey={MOVIES_ROW_KEY}
            title={t('search.movies')}
            countBadge={movieRowItems.length}
            items={movieRowItems}
            onRowLayout={registerRowLayout}
            onRowItemFocus={handleRowItemFocus}
            onItemPress={onOpenDetail}
          />
        ) : null}

        {seriesRowItems.length > 0 ? (
          <CatalogRow
            rowKey={SERIES_ROW_KEY}
            title={t('search.series')}
            countBadge={seriesRowItems.length}
            items={seriesRowItems}
            onRowLayout={registerRowLayout}
            onRowItemFocus={handleRowItemFocus}
            onItemPress={onOpenDetail}
          />
        ) : null}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
    paddingHorizontal: s(48),
    paddingTop: s(32),
  },
  topStrip: {
    paddingBottom: s(14),
  },
  headerRow: {
    marginBottom: s(16),
  },
  heading: {
    color: COLORS.text,
    fontSize: fs(34),
    fontWeight: '800',
  },
  subheading: {
    color: COLORS.textSecondary,
    fontSize: fs(17),
    marginTop: s(4),
  },
  searchBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(14),
    marginBottom: s(14),
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.surface,
    color: COLORS.text,
    borderRadius: s(999),
    borderWidth: s(2.5),
    borderColor: COLORS.borderStrong,
    paddingHorizontal: s(26),
    paddingVertical: s(14),
    fontSize: fs(21),
  },
  inputFocused: {
    borderColor: COLORS.focusBorder,
    backgroundColor: COLORS.surfaceElevated,
  },
  genresRow: {
    marginBottom: s(4),
  },
  genresScroll: {
    paddingVertical: s(4),
    paddingRight: s(16),
  },
  genreBtnWrap: {
    marginRight: s(10),
  },
  resultsScroll: {
    flex: 1,
  },
  resultsContent: {
    paddingTop: SEARCH_TOP_INSET,
  },
  centerBox: {
    alignItems: 'center',
    paddingVertical: s(70),
  },
  infoText: {
    color: COLORS.textSecondary,
    fontSize: fs(21),
    marginTop: s(12),
  },
});
