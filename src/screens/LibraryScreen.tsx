import React, {useMemo, useState} from 'react';
import {FlatList, StyleSheet, Text, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FocusableButton} from '../components/FocusableButton';
import {PosterCard} from '../components/PosterCard';
import {useApp} from '../context/AppContext';
import {useI18n} from '../i18n/useI18n';
import {COLORS, fs, s} from '../theme/theme';
import {MetaPreview} from '../types/stremio';

interface LibraryScreenProps {
  onOpenDetail: (item: MetaPreview) => void;
}

export const LibraryScreen: React.FC<LibraryScreenProps> = ({onOpenDetail}) => {
  const {savedLibrary, session, syncing, syncAccount} = useApp();
  const {t} = useI18n();
  const [filter, setFilter] = useState<'all' | 'movie' | 'series'>('all');

  const items = useMemo(() => {
    if (filter === 'all') {
      return savedLibrary;
    }
    return savedLibrary.filter((item) => item.type === filter);
  }, [savedLibrary, filter]);

  return (
    <View style={styles.root}>
      <View style={styles.topRow}>
        <View>
          <Text style={styles.heading}>{t('library.heading')}</Text>
          <Text style={styles.subheading}>
            {items.length === 1
              ? t('library.countSingle')
              : t('library.countPlural', {count: items.length})}
          </Text>
        </View>
        <TVFocusGuideView autoFocus style={styles.filters}>
          <FocusableButton
            label={t('library.filterAll')}
            pill
            compact
            active={filter === 'all'}
            variant={filter === 'all' ? 'primary' : 'ghost'}
            hasTVPreferredFocus
            onPress={() => setFilter('all')}
          />
          <FocusableButton
            label={t('library.filterMovies')}
            pill
            compact
            active={filter === 'movie'}
            variant={filter === 'movie' ? 'primary' : 'ghost'}
            onPress={() => setFilter('movie')}
          />
          <FocusableButton
            label={t('library.filterSeries')}
            pill
            compact
            active={filter === 'series'}
            variant={filter === 'series' ? 'primary' : 'ghost'}
            onPress={() => setFilter('series')}
          />
          {session && !session.isGuest ? (
            <FocusableButton
              label={syncing ? t('library.syncing') : t('library.sync')}
              pill
              compact
              variant="secondary"
              disabled={syncing}
              onPress={() => syncAccount()}
            />
          ) : null}
        </TVFocusGuideView>
      </View>

      {items.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>{t('library.emptyTitle')}</Text>
          <Text style={styles.emptySub}>{t('library.emptySub')}</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          numColumns={6}
          keyExtractor={(item) => `lib-${item._id}`}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={5}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews={false}
          contentContainerStyle={styles.grid}
          columnWrapperStyle={styles.gridRow}
          renderItem={({item}) => {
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
              item.state?.duration > 0
                ? item.state.timeOffset / item.state.duration
                : undefined;
            return (
              <PosterCard
                item={preview}
                progressRatio={ratio}
                width={s(205)}
                height={s(302)}
                onPress={() => onOpenDetail(preview)}
              />
            );
          }}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
    paddingHorizontal: s(48),
    paddingTop: s(34),
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: s(26),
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
  filters: {
    flexDirection: 'row',
    gap: s(10),
  },
  grid: {
    paddingBottom: s(40),
  },
  gridRow: {
    marginBottom: s(28),
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: s(120),
  },
  emptyTitle: {
    color: COLORS.text,
    fontSize: fs(28),
    fontWeight: '700',
  },
  emptySub: {
    color: COLORS.textSecondary,
    fontSize: fs(20),
    textAlign: 'center',
    marginTop: s(10),
    lineHeight: fs(28),
  },
});
