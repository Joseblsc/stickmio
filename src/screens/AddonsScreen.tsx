import React, {useState} from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {FocusableButton} from '../components/FocusableButton';
import {useApp} from '../context/AppContext';
import {TranslationKey} from '../i18n';
import {useI18n} from '../i18n/useI18n';
import {COLORS, fs, s} from '../theme/theme';
import {AddonManifest} from '../types/stremio';

function describeResources(
  manifest: AddonManifest,
  t: (key: TranslationKey) => string,
): string[] {
  const labels = new Set<string>();
  for (const r of manifest.resources || []) {
    const name = typeof r === 'string' ? r : r.name;
    if (name === 'catalog') {
      labels.add(t('addons.resCatalog'));
    } else if (name === 'meta') {
      labels.add(t('addons.resMeta'));
    } else if (name === 'stream') {
      labels.add(t('addons.resStreams'));
    } else if (name === 'subtitles') {
      labels.add(t('addons.resSubtitles'));
    }
  }
  return Array.from(labels);
}

type AddonFeedback =
  | {
      type: 'ok' | 'err';
      key: TranslationKey;
      params?: Record<string, string | number>;
    }
  | {type: 'ok' | 'err'; raw: string};

export const AddonsScreen: React.FC = () => {
  const {
    addons,
    disabledUrls,
    session,
    syncing,
    syncAccount,
    addManualAddonByUrl,
    removeAddon,
    toggleAddonEnabled,
  } = useApp();
  const {t} = useI18n();
  const [urlInput, setUrlInput] = useState('');
  const [inputFocused, setInputFocused] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});
  const [feedback, setFeedback] = useState<AddonFeedback | null>(null);

  const feedbackText = feedback
    ? 'key' in feedback
      ? t(feedback.key, feedback.params)
      : feedback.raw
    : null;

  const handleInstall = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setFeedback({
        type: 'err',
        key: 'addons.missingUrl',
      });
      return;
    }
    setInstalling(true);
    setFeedback(null);
    try {
      const installed = await addManualAddonByUrl(trimmed);
      setUrlInput('');
      setFeedback({
        type: 'ok',
        key: 'addons.installSuccess',
        params: {name: installed.manifest.name},
      });
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? {type: 'err', raw: err.message}
          : {type: 'err', key: 'addons.installError'},
      );
    } finally {
      setInstalling(false);
    }
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>
      <View style={styles.headerRow}>
        <View style={styles.headerTextWrap}>
          <Text style={styles.heading}>{t('addons.heading')}</Text>
          <Text style={styles.subheading}>{t('addons.subheading')}</Text>
        </View>
        {session && !session.isGuest ? (
          <FocusableButton
            label={syncing ? t('addons.syncing') : t('addons.syncAccount')}
            variant="secondary"
            pill
            disabled={syncing}
            onPress={() => syncAccount()}
          />
        ) : null}
      </View>

      <View style={styles.installBox}>
        <Text style={styles.installTitle}>{t('addons.installTitle')}</Text>
        <TVFocusGuideView autoFocus style={styles.installRow}>
          <TextInput
            value={urlInput}
            onChangeText={setUrlInput}
            placeholder={t('addons.urlPlaceholder')}
            placeholderTextColor={COLORS.textMuted}
            aria-label={t('addons.urlLabel')}
            accessibilityHint={t('addons.urlHint')}
            autoCapitalize="none"
            autoCorrect={false}
            editable={true}
            showSoftInputOnFocus={true}
            onSubmitEditing={handleInstall}
            onFocus={() => setInputFocused(true)}
            onBlur={() => setInputFocused(false)}
            style={[styles.input, inputFocused && styles.inputFocused]}
          />
          <FocusableButton
            label={installing ? t('addons.installing') : t('addons.install')}
            variant="primary"
            pill
            hasTVPreferredFocus
            disabled={installing}
            onPress={handleInstall}
          />
        </TVFocusGuideView>
        {installing ? (
          <View style={styles.inlineRow}>
            <ActivityIndicator size="small" color={COLORS.accentBright} />
            <Text style={styles.inlineInfo}>{t('addons.downloading')}</Text>
          </View>
        ) : null}
        {feedback && feedbackText ? (
          <Text
            style={[
              styles.feedbackText,
              feedback.type === 'ok' ? styles.feedbackOk : styles.feedbackErr,
            ]}>
            {feedbackText}
          </Text>
        ) : null}
      </View>

      <Text style={styles.sectionLabel}>
        {t('addons.installedCount', {count: addons.length})}
      </Text>

      {addons.map((addon) => {
        const isDisabled = disabledUrls.includes(addon.transportUrl);
        const resources = describeResources(addon.manifest, t);
        const isProtected = Boolean(addon.flags?.protected);
        const hasLogo = Boolean(
          addon.manifest.logo && !failedLogos[addon.transportUrl],
        );
        const description =
          addon.manifest.id === 'com.linvo.cinemeta'
            ? t('addons.cinemetaDesc')
            : addon.manifest.id === 'org.stremio.opensubtitlesv3'
            ? t('addons.opensubsDesc')
            : addon.manifest.description;

        return (
          <View
            key={addon.transportUrl}
            style={[styles.addonCard, isDisabled && styles.addonDisabled]}>
            <View style={styles.addonLogoWrap}>
              {hasLogo ? (
                <Image
                  source={{uri: addon.manifest.logo}}
                  aria-label={addon.manifest.name}
                  style={styles.addonLogo}
                  resizeMode="contain"
                  onError={() =>
                    setFailedLogos((prev) => ({
                      ...prev,
                      [addon.transportUrl]: true,
                    }))
                  }
                />
              ) : (
                <Text style={styles.addonMonogram}>
                  {addon.manifest.name.trim()[0]?.toUpperCase() || 'A'}
                </Text>
              )}
            </View>

            <View style={styles.addonInfo}>
              <View style={styles.addonTitleRow}>
                <Text style={styles.addonName}>{addon.manifest.name}</Text>
                <View style={styles.versionPill}>
                  <Text style={styles.addonVersion}>
                    v{addon.manifest.version}
                  </Text>
                </View>
                {isProtected ? (
                  <View style={styles.pillOfficial}>
                    <Text style={styles.pillOfficialText}>
                      {t('addons.official')}
                    </Text>
                  </View>
                ) : null}
                {isDisabled ? (
                  <View style={styles.pillDisabled}>
                    <Text style={styles.pillDisabledText}>
                      {t('addons.disabled')}
                    </Text>
                  </View>
                ) : null}
              </View>

              {description ? (
                <Text style={styles.addonDesc} numberOfLines={2}>
                  {description}
                </Text>
              ) : null}

              <View style={styles.pillsRow}>
                {resources.map((res) => (
                  <View key={res} style={styles.resourcePill}>
                    <Text style={styles.resourceText}>{res}</Text>
                  </View>
                ))}
              </View>
            </View>

            <TVFocusGuideView autoFocus style={styles.addonActions}>
              <FocusableButton
                label={isDisabled ? t('addons.enable') : t('addons.disable')}
                compact
                pill
                variant={isDisabled ? 'primary' : 'ghost'}
                onPress={() => toggleAddonEnabled(addon.transportUrl)}
              />
              {!isProtected ? (
                <FocusableButton
                  label={t('addons.remove')}
                  compact
                  pill
                  variant="danger"
                  onPress={() => removeAddon(addon.transportUrl)}
                />
              ) : null}
            </TVFocusGuideView>
          </View>
        );
      })}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  content: {
    paddingHorizontal: s(48),
    paddingVertical: s(34),
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: s(24),
    gap: s(24),
  },
  headerTextWrap: {
    flex: 1,
  },
  heading: {
    color: COLORS.text,
    fontSize: fs(34),
    fontWeight: '800',
  },
  subheading: {
    color: COLORS.textSecondary,
    fontSize: fs(18),
    marginTop: s(4),
  },
  installBox: {
    backgroundColor: COLORS.surface,
    borderRadius: s(18),
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: s(24),
    marginBottom: s(28),
  },
  installTitle: {
    color: COLORS.text,
    fontSize: fs(21),
    fontWeight: '700',
    marginBottom: s(12),
  },
  installRow: {
    flexDirection: 'row',
    gap: s(14),
    alignItems: 'center',
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.bg,
    color: COLORS.text,
    borderRadius: s(999),
    borderWidth: s(2.5),
    borderColor: COLORS.borderStrong,
    paddingHorizontal: s(22),
    paddingVertical: s(13),
    fontSize: fs(19),
  },
  inputFocused: {
    borderColor: COLORS.focusBorder,
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
    marginTop: s(12),
  },
  inlineInfo: {
    color: COLORS.textSecondary,
    fontSize: fs(17),
  },
  feedbackText: {
    marginTop: s(12),
    fontSize: fs(18),
    fontWeight: '600',
  },
  feedbackOk: {
    color: COLORS.emerald,
  },
  feedbackErr: {
    color: '#FCA5A5',
  },
  sectionLabel: {
    color: COLORS.text,
    fontSize: fs(23),
    fontWeight: '700',
    marginBottom: s(14),
  },
  addonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: s(16),
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: s(20),
    marginBottom: s(14),
    gap: s(20),
  },
  addonDisabled: {
    opacity: 0.58,
  },
  addonLogoWrap: {
    width: s(68),
    height: s(68),
    borderRadius: s(14),
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  addonLogo: {
    width: s(50),
    height: s(50),
  },
  addonMonogram: {
    color: COLORS.accentBright,
    fontSize: fs(28),
    fontWeight: '800',
  },
  addonInfo: {
    flex: 1,
  },
  addonTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(10),
    flexWrap: 'wrap',
  },
  addonName: {
    color: COLORS.text,
    fontSize: fs(22),
    fontWeight: '700',
  },
  versionPill: {
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: s(6),
    paddingHorizontal: s(8),
    paddingVertical: s(2),
  },
  addonVersion: {
    color: COLORS.textSecondary,
    fontSize: fs(14),
    fontWeight: '600',
  },
  pillOfficial: {
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: s(9),
    paddingVertical: s(3),
    borderRadius: s(6),
  },
  pillOfficialText: {
    color: COLORS.accentBright,
    fontSize: fs(13),
    fontWeight: '700',
  },
  pillDisabled: {
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    paddingHorizontal: s(9),
    paddingVertical: s(3),
    borderRadius: s(6),
  },
  pillDisabledText: {
    color: COLORS.warning,
    fontSize: fs(13),
    fontWeight: '700',
  },
  addonDesc: {
    color: COLORS.textSecondary,
    fontSize: fs(17),
    marginTop: s(6),
  },
  pillsRow: {
    flexDirection: 'row',
    gap: s(8),
    marginTop: s(10),
    flexWrap: 'wrap',
  },
  resourcePill: {
    backgroundColor: COLORS.emeraldSoft,
    borderRadius: s(6),
    paddingHorizontal: s(10),
    paddingVertical: s(4),
  },
  resourceText: {
    color: COLORS.emerald,
    fontSize: fs(14),
    fontWeight: '700',
  },
  addonActions: {
    flexDirection: 'row',
    gap: s(10),
  },
});
