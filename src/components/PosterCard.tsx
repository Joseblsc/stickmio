import React, {useCallback, useState} from 'react';
import {Image, Pressable, StyleSheet, Text, View} from 'react-native';
import {useI18n} from '../i18n/useI18n';
import {COLORS, fs, s} from '../theme/theme';
import {MetaPreview} from '../types/stremio';
import {PlayTriangleIcon} from './StickmioIcons';

export const POSTER_CARD_WIDTH = s(180);
export const POSTER_CARD_HEIGHT = s(266);
export const POSTER_CARD_GAP = s(20);
export const POSTER_CARD_STRIDE = POSTER_CARD_WIDTH + POSTER_CARD_GAP;

interface PosterCardProps {
  item: MetaPreview;
  onPress?: () => void;
  onPressItem?: (item: MetaPreview) => void;
  onFocus?: () => void;
  onFocusItem?: (item: MetaPreview) => void;
  hasTVPreferredFocus?: boolean;
  progressRatio?: number;
  badgeText?: string;
  width?: number;
  height?: number;
}

const PosterCardComponent: React.FC<PosterCardProps> = ({
  item,
  onPress,
  onPressItem,
  onFocus,
  onFocusItem,
  hasTVPreferredFocus = false,
  progressRatio,
  badgeText,
  width = POSTER_CARD_WIDTH,
  height = POSTER_CARD_HEIGHT,
}) => {
  const {t} = useI18n();
  const [focused, setFocused] = useState(false);
  const isContinueWatching =
    typeof progressRatio === 'number' && progressRatio > 0;

  const handlePress = useCallback(() => {
    onPress?.();
    onPressItem?.(item);
  }, [item, onPress, onPressItem]);

  const handleFocus = useCallback(() => {
    setFocused(true);
    onFocus?.();
    onFocusItem?.(item);
  }, [item, onFocus, onFocusItem]);

  const handleBlur = useCallback(() => {
    setFocused(false);
  }, []);

  return (
    <View style={[styles.wrapper, {width}]}>
      <Pressable
        role="button"
        aria-label={item.name}
        accessibilityHint={t('poster.openDetailsHint', {name: item.name})}
        hasTVPreferredFocus={hasTVPreferredFocus}
        onPress={handlePress}
        onFocus={handleFocus}
        onBlur={handleBlur}
        style={[
          styles.card,
          {width, height},
          focused && styles.cardFocused,
        ]}>
        {item.poster ? (
          <Image
            source={{uri: item.poster}}
            aria-label={item.name}
            style={styles.poster}
            resizeMode="cover"
          />
        ) : (
          <View style={styles.placeholder}>
            <Text style={styles.placeholderText} numberOfLines={3}>
              {item.name}
            </Text>
          </View>
        )}

        {badgeText ? (
          <View style={styles.cwBadge}>
            <Text style={styles.cwBadgeText}>{badgeText}</Text>
          </View>
        ) : item.imdbRating ? (
          <View style={styles.ratingBadge}>
            <Text style={styles.ratingStar}>★</Text>
            <Text style={styles.ratingText}>{item.imdbRating}</Text>
          </View>
        ) : null}

        {isContinueWatching && focused ? (
          <View style={styles.playOverlay}>
            <View style={styles.playCircle}>
              <PlayTriangleIcon size={s(16)} color="#FFFFFF" />
            </View>
          </View>
        ) : null}

        {isContinueWatching ? (
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {width: `${Math.min(100, Math.max(4, progressRatio * 100))}%`},
              ]}
            />
          </View>
        ) : null}
      </Pressable>

      <Text
        numberOfLines={1}
        style={[styles.title, focused && styles.titleFocused]}>
        {item.name}
      </Text>
      {item.releaseInfo ? (
        <Text numberOfLines={1} style={styles.meta}>
          {item.releaseInfo}
        </Text>
      ) : null}
    </View>
  );
};

export const PosterCard = React.memo(PosterCardComponent);

const styles = StyleSheet.create({
  wrapper: {
    marginRight: POSTER_CARD_GAP,
  },
  card: {
    borderRadius: s(10),
    overflow: 'hidden',
    backgroundColor: COLORS.surface,
    borderWidth: s(3),
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  cardFocused: {
    borderColor: COLORS.focusBorder,
    transform: [{scale: 1.06}],
  },
  poster: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: s(16),
    backgroundColor: COLORS.surfaceElevated,
  },
  placeholderText: {
    color: COLORS.textSecondary,
    fontSize: fs(19),
    fontWeight: '700',
    textAlign: 'center',
  },
  ratingBadge: {
    position: 'absolute',
    top: s(8),
    right: s(8),
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(4),
    backgroundColor: 'rgba(8, 7, 13, 0.84)',
    paddingHorizontal: s(8),
    paddingVertical: s(3),
    borderRadius: s(6),
    borderWidth: 1,
    borderColor: 'rgba(245, 197, 24, 0.35)',
  },
  ratingStar: {
    color: COLORS.gold,
    fontSize: fs(13),
    fontWeight: '800',
  },
  ratingText: {
    color: COLORS.text,
    fontSize: fs(13),
    fontWeight: '700',
  },
  cwBadge: {
    position: 'absolute',
    top: s(8),
    left: s(8),
    backgroundColor: 'rgba(123, 91, 245, 0.92)',
    paddingHorizontal: s(9),
    paddingVertical: s(4),
    borderRadius: s(6),
  },
  cwBadgeText: {
    color: '#FFFFFF',
    fontSize: fs(13),
    fontWeight: '700',
  },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(12, 11, 19, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playCircle: {
    width: s(52),
    height: s(52),
    borderRadius: s(26),
    backgroundColor: 'rgba(123, 91, 245, 0.94)',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: s(6),
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.accent,
  },
  title: {
    marginTop: s(10),
    color: COLORS.textSecondary,
    fontSize: fs(18),
    fontWeight: '600',
  },
  titleFocused: {
    color: COLORS.text,
    fontWeight: '700',
  },
  meta: {
    marginTop: s(2),
    color: COLORS.textMuted,
    fontSize: fs(14),
  },
});
