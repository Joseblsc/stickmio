import React, {useState} from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {useApp} from '../context/AppContext';
import {TranslationKey} from '../i18n';
import {useI18n} from '../i18n/useI18n';
import {COLORS, fs, s} from '../theme/theme';
import {MainTab} from '../types/stremio';
import {NavIcon, StickmioLogoMark} from './StickmioIcons';

interface SidebarProps {
  activeTab: MainTab;
  onSelectTab: (tab: MainTab) => void;
}

const NAV_ITEMS: Array<{id: MainTab; labelKey: TranslationKey}> = [
  {id: 'home', labelKey: 'nav.home'},
  {id: 'search', labelKey: 'nav.search'},
  {id: 'library', labelKey: 'nav.library'},
  {id: 'addons', labelKey: 'nav.addons'},
  {id: 'account', labelKey: 'nav.account'},
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
}) => {
  const {session} = useApp();
  const {t} = useI18n();
  const [focusedTab, setFocusedTab] = useState<MainTab | null>(null);
  const expanded = focusedTab !== null;

  const userInitial = session?.isGuest
    ? t('nav.guestInitial')
    : (session?.user?.email?.trim()[0] || 'S').toUpperCase();

  return (
    <TVFocusGuideView
      autoFocus
      trapFocusLeft
      style={[styles.container, expanded && styles.containerExpanded]}>
      <View style={[styles.brand, !expanded && styles.brandCollapsed]}>
        <StickmioLogoMark size={s(42)} />
        {expanded ? (
          <View style={styles.brandTextWrap}>
            <Text style={styles.brandTitle}>Stickmio</Text>
            <Text style={styles.brandSub}>Vega TV</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.menu}>
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          const isFocused = focusedTab === item.id;
          const label = t(item.labelKey);
          return (
            <Pressable
              key={item.id}
              role="button"
              aria-label={label}
              accessibilityHint={t('nav.goToHint', {label})}
              onPress={() => onSelectTab(item.id)}
              onFocus={() => setFocusedTab(item.id)}
              onBlur={() =>
                setFocusedTab((cur) => (cur === item.id ? null : cur))
              }
              style={[
                styles.navItem,
                !expanded && styles.navItemCollapsed,
                isActive && styles.navItemActive,
                isFocused && styles.navItemFocused,
              ]}>
              {isActive ? <View style={styles.activeIndicator} /> : null}
              <View style={styles.iconSlot}>
                <NavIcon tab={item.id} active={isActive || isFocused} size={s(22)} />
              </View>
              {expanded ? (
                <Text
                  numberOfLines={1}
                  style={[
                    styles.navLabel,
                    (isActive || isFocused) && styles.navTextActive,
                  ]}>
                  {label}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.footer, !expanded && styles.footerCollapsed]}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{userInitial}</Text>
        </View>
        {expanded ? (
          <View style={styles.footerInfo}>
            <Text style={styles.footerTitle} numberOfLines={1}>
              {session?.isGuest
                ? t('nav.guestMode')
                : session?.user?.email || t('nav.noSession')}
            </Text>
            <Text style={styles.footerSub}>Vega OS</Text>
          </View>
        ) : null}
      </View>
    </TVFocusGuideView>
  );
};

const styles = StyleSheet.create({
  container: {
    width: s(88),
    backgroundColor: COLORS.bgDeep,
    borderRightWidth: 1,
    borderRightColor: COLORS.border,
    paddingHorizontal: s(12),
    paddingVertical: s(30),
    justifyContent: 'space-between',
  },
  containerExpanded: {
    width: s(248),
    paddingHorizontal: s(16),
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(14),
    paddingHorizontal: s(6),
    marginBottom: s(24),
  },
  brandCollapsed: {
    justifyContent: 'center',
    paddingHorizontal: 0,
  },
  brandTextWrap: {
    flex: 1,
  },
  brandTitle: {
    color: COLORS.text,
    fontSize: fs(23),
    fontWeight: '800',
    letterSpacing: s(0.3),
  },
  brandSub: {
    color: COLORS.accentBright,
    fontSize: fs(13),
    fontWeight: '700',
  },
  menu: {
    flex: 1,
    justifyContent: 'center',
    gap: s(8),
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(14),
    paddingHorizontal: s(14),
    paddingVertical: s(14),
    borderRadius: s(12),
    borderWidth: s(2.5),
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  navItemCollapsed: {
    justifyContent: 'center',
    paddingHorizontal: 0,
  },
  navItemActive: {
    backgroundColor: COLORS.accentSoft,
  },
  navItemFocused: {
    backgroundColor: COLORS.surfaceFocused,
    borderColor: COLORS.focusBorder,
  },
  activeIndicator: {
    position: 'absolute',
    left: 0,
    top: s(10),
    bottom: s(10),
    width: s(4),
    borderRadius: s(2),
    backgroundColor: COLORS.accentBright,
  },
  iconSlot: {
    width: s(26),
    alignItems: 'center',
    justifyContent: 'center',
  },
  navLabel: {
    color: COLORS.textSecondary,
    fontSize: fs(20),
    fontWeight: '600',
    flex: 1,
  },
  navTextActive: {
    color: COLORS.text,
    fontWeight: '700',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    paddingTop: s(16),
    paddingHorizontal: s(6),
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  footerCollapsed: {
    justifyContent: 'center',
    paddingHorizontal: 0,
  },
  avatar: {
    width: s(38),
    height: s(38),
    borderRadius: s(19),
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: COLORS.accentBright,
    fontSize: fs(17),
    fontWeight: '800',
  },
  footerInfo: {
    flex: 1,
  },
  footerTitle: {
    color: COLORS.text,
    fontSize: fs(15),
    fontWeight: '600',
  },
  footerSub: {
    color: COLORS.textMuted,
    fontSize: fs(13),
    marginTop: s(2),
  },
});
