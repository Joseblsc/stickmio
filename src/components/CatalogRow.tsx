import React, {useCallback} from 'react';
import {
  FlatList,
  LayoutChangeEvent,
  ListRenderItemInfo,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {COLORS, fs, s} from '../theme/theme';
import {MetaPreview} from '../types/stremio';
import {
  POSTER_CARD_HEIGHT,
  POSTER_CARD_STRIDE,
  POSTER_CARD_WIDTH,
  PosterCard,
} from './PosterCard';

export interface CatalogRowItem {
  key: string;
  preview: MetaPreview;
  progressRatio?: number;
  badgeText?: string;
}

interface CatalogRowProps {
  rowKey: string;
  title: string;
  items: CatalogRowItem[];
  countBadge?: number;
  addonName?: string;
  preferredFocusFirstItem?: boolean;
  onRowLayout: (rowKey: string, y: number, height: number) => void;
  onRowItemFocus: (rowKey: string, item: MetaPreview) => void;
  onItemPress: (item: MetaPreview) => void;
}

const getHorizontalItemLayout = (
  _data: ArrayLike<CatalogRowItem> | null | undefined,
  index: number,
) => ({
  length: POSTER_CARD_STRIDE,
  offset: POSTER_CARD_STRIDE * index,
  index,
});

const CatalogRowComponent: React.FC<CatalogRowProps> = ({
  rowKey,
  title,
  items,
  countBadge,
  addonName,
  preferredFocusFirstItem = false,
  onRowLayout,
  onRowItemFocus,
  onItemPress,
}) => {
  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const {y, height} = event.nativeEvent.layout;
      onRowLayout(rowKey, y, height);
    },
    [onRowLayout, rowKey],
  );

  const handleFocusItem = useCallback(
    (item: MetaPreview) => {
      onRowItemFocus(rowKey, item);
    },
    [onRowItemFocus, rowKey],
  );

  const renderItem = useCallback(
    ({item, index}: ListRenderItemInfo<CatalogRowItem>) => (
      <PosterCard
        item={item.preview}
        width={POSTER_CARD_WIDTH}
        height={POSTER_CARD_HEIGHT}
        hasTVPreferredFocus={preferredFocusFirstItem && index === 0}
        progressRatio={item.progressRatio}
        badgeText={item.badgeText}
        onFocusItem={handleFocusItem}
        onPressItem={onItemPress}
      />
    ),
    [handleFocusItem, onItemPress, preferredFocusFirstItem],
  );

  const keyExtractor = useCallback((item: CatalogRowItem) => item.key, []);

  return (
    <View style={styles.rowSection} onLayout={handleLayout}>
      <View style={styles.rowHeader}>
        <Text style={styles.rowTitle}>{title}</Text>
        {typeof countBadge === 'number' ? (
          <Text style={styles.rowTag}>{countBadge}</Text>
        ) : null}
        {addonName ? <Text style={styles.rowAddonTag}>{addonName}</Text> : null}
      </View>
      <TVFocusGuideView autoFocus style={styles.listBleed}>
        <FlatList
          horizontal
          data={items}
          keyExtractor={keyExtractor}
          getItemLayout={getHorizontalItemLayout}
          contentContainerStyle={styles.listContent}
          showsHorizontalScrollIndicator={false}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={5}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews={false}
          renderItem={renderItem}
        />
      </TVFocusGuideView>
    </View>
  );
};

export const CatalogRow = React.memo(CatalogRowComponent);

const styles = StyleSheet.create({
  rowSection: {
    marginBottom: s(18),
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    marginBottom: s(4),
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
  listBleed: {
    marginLeft: -s(10),
  },
  listContent: {
    paddingVertical: s(12),
    paddingLeft: s(10),
    paddingRight: s(48),
  },
});
