import React, {useEffect, useState} from 'react';
import {ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {
  normalizeStreamingServerUrl,
  testStreamingServer,
} from '../api/addonClient';
import {FocusableButton} from '../components/FocusableButton';
import {useApp} from '../context/AppContext';
import {
  detectDefaultLanguage,
  getLanguageNativeLabel,
  SUPPORTED_LANGUAGES,
  TranslationKey,
} from '../i18n';
import {useI18n} from '../i18n/useI18n';
import {COLORS, fs, s} from '../theme/theme';
import {getLanguageName} from '../utils/format';

interface AccountScreenProps {
  onOpenLogin: () => void;
}

const SUB_LANG_CODES = ['spa', 'eng', 'por', 'fre'] as const;

const SUB_SIZES: Array<{
  id: 'small' | 'medium' | 'large';
  labelKey: TranslationKey;
}> = [
  {id: 'small', labelKey: 'account.sizeSmall'},
  {id: 'medium', labelKey: 'account.sizeMedium'},
  {id: 'large', labelKey: 'account.sizeLarge'},
];

interface ServerStatusState {
  ok: boolean;
  key: TranslationKey;
  params?: Record<string, string | number>;
}

export const AccountScreen: React.FC<AccountScreenProps> = ({onOpenLogin}) => {
  const {
    session,
    addons,
    savedLibrary,
    settings,
    syncing,
    syncAccount,
    updateSettings,
    logout,
  } = useApp();
  const {language, languageSetting, setLanguage, t} = useI18n();
  const autoLabel = t('account.languageAuto', {
    lang: getLanguageNativeLabel(detectDefaultLanguage()),
  });

  const [serverInput, setServerInput] = useState(
    settings.streamingServerUrl || '',
  );
  const [serverFocused, setServerFocused] = useState(false);
  const [testingServer, setTestingServer] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerStatusState | null>(
    null,
  );

  useEffect(() => {
    setServerInput(settings.streamingServerUrl || '');
  }, [settings.streamingServerUrl]);

  const isGuest = !session || session.isGuest;
  const userInitial = isGuest
    ? t('nav.guestInitial')
    : (session?.user?.email?.trim()[0] || 'S').toUpperCase();

  const handleSaveAndTestServer = async () => {
    const normalized = normalizeStreamingServerUrl(serverInput);
    await updateSettings({streamingServerUrl: normalized});
    setServerInput(normalized);

    if (!normalized) {
      setServerStatus({
        ok: true,
        key: 'account.serverDisabled',
      });
      return;
    }

    setTestingServer(true);
    const res = await testStreamingServer(normalized);
    setTestingServer(false);
    if (res.ok) {
      setServerStatus({
        ok: true,
        key: 'account.serverConnected',
        params: {
          version: res.version ? ` (Stremio Server v${res.version})` : '',
        },
      });
    } else {
      setServerStatus({
        ok: false,
        key: 'account.serverError',
        params: {error: res.error || ''},
      });
    }
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>
      <Text style={styles.heading}>{t('account.heading')}</Text>

      <View style={styles.card}>
        <View style={styles.profileRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{userInitial}</Text>
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.cardTitle}>{t('account.cardTitle')}</Text>
            <Text style={styles.accountEmail}>
              {isGuest ? t('account.guestDesc') : session?.user?.email}
            </Text>
            <Text style={styles.statsText}>
              {t('account.stats', {
                addons: addons.length,
                addonWord:
                  addons.length === 1
                    ? t('account.addonSingular')
                    : t('account.addonPlural'),
                library: savedLibrary.length,
                titleWord:
                  savedLibrary.length === 1
                    ? t('account.titleSingular')
                    : t('account.titlePlural'),
              })}
            </Text>
          </View>
        </View>

        <TVFocusGuideView autoFocus style={styles.rowActions}>
          {isGuest ? (
            <FocusableButton
              label={t('account.signIn')}
              variant="primary"
              pill
              hasTVPreferredFocus
              onPress={onOpenLogin}
            />
          ) : (
            <>
              <FocusableButton
                label={syncing ? t('account.syncing') : t('account.syncNow')}
                variant="primary"
                pill
                hasTVPreferredFocus
                disabled={syncing}
                onPress={() => syncAccount()}
              />
              <FocusableButton
                label={t('account.signOut')}
                variant="danger"
                pill
                onPress={async () => {
                  await logout();
                  onOpenLogin();
                }}
              />
            </>
          )}
        </TVFocusGuideView>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t('account.languageTitle')}</Text>
        <Text style={styles.serverDesc}>{t('account.languageDesc')}</Text>
        <TVFocusGuideView autoFocus style={styles.rowActions}>
          <FocusableButton
            label={autoLabel}
            compact
            pill
            active={languageSetting === 'auto'}
            variant={languageSetting === 'auto' ? 'primary' : 'ghost'}
            onPress={() => setLanguage('auto')}
          />
          {SUPPORTED_LANGUAGES.map((lang) => (
            <FocusableButton
              key={lang.code}
              label={lang.label}
              compact
              pill
              active={languageSetting === lang.code}
              variant={languageSetting === lang.code ? 'primary' : 'ghost'}
              onPress={() => setLanguage(lang.code)}
            />
          ))}
        </TVFocusGuideView>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t('account.serverTitle')}</Text>
        <Text style={styles.serverDesc}>{t('account.serverDesc')}</Text>
        <TVFocusGuideView autoFocus style={styles.serverRow}>
          <TextInput
            value={serverInput}
            onChangeText={setServerInput}
            placeholder="http://192.168.1.50:11470"
            placeholderTextColor={COLORS.textMuted}
            aria-label={t('account.serverUrlLabel')}
            accessibilityHint={t('account.serverUrlHint')}
            autoCapitalize="none"
            autoCorrect={false}
            editable={true}
            showSoftInputOnFocus={true}
            onFocus={() => setServerFocused(true)}
            onBlur={() => setServerFocused(false)}
            onSubmitEditing={handleSaveAndTestServer}
            style={[styles.input, serverFocused && styles.inputFocused]}
          />
          <FocusableButton
            label={
              testingServer ? t('account.testing') : t('account.saveAndTest')
            }
            variant="primary"
            pill
            disabled={testingServer}
            onPress={handleSaveAndTestServer}
          />
          <FocusableButton
            label={t('account.clear')}
            variant="ghost"
            pill
            onPress={async () => {
              setServerInput('');
              await updateSettings({streamingServerUrl: ''});
              setServerStatus({
                ok: true,
                key: 'account.serverCleared',
              });
            }}
          />
        </TVFocusGuideView>
        {serverStatus ? (
          <Text
            style={[
              styles.serverFeedback,
              serverStatus.ok ? styles.feedbackOk : styles.feedbackErr,
            ]}>
            {t(serverStatus.key, serverStatus.params)}
          </Text>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t('account.subsTitle')}</Text>
        <Text style={styles.label}>{t('account.subsLangLabel')}</Text>
        <TVFocusGuideView autoFocus style={styles.rowActions}>
          {SUB_LANG_CODES.map((code) => (
            <FocusableButton
              key={code}
              label={getLanguageName(code, language)}
              compact
              pill
              active={settings.preferredSubLang === code}
              variant={settings.preferredSubLang === code ? 'primary' : 'ghost'}
              onPress={() => updateSettings({preferredSubLang: code})}
            />
          ))}
        </TVFocusGuideView>

        <Text style={styles.label}>{t('account.subsSizeLabel')}</Text>
        <TVFocusGuideView autoFocus style={styles.rowActions}>
          {SUB_SIZES.map((sz) => (
            <FocusableButton
              key={sz.id}
              label={t(sz.labelKey)}
              compact
              pill
              active={settings.subtitleSize === sz.id}
              variant={settings.subtitleSize === sz.id ? 'primary' : 'ghost'}
              onPress={() => updateSettings({subtitleSize: sz.id})}
            />
          ))}
        </TVFocusGuideView>
      </View>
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
  heading: {
    color: COLORS.text,
    fontSize: fs(34),
    fontWeight: '800',
    marginBottom: s(22),
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: s(18),
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: s(26),
    marginBottom: s(20),
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(20),
    marginBottom: s(18),
  },
  avatar: {
    width: s(68),
    height: s(68),
    borderRadius: s(34),
    backgroundColor: COLORS.accentSoft,
    borderWidth: 2,
    borderColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: COLORS.text,
    fontSize: fs(28),
    fontWeight: '800',
  },
  profileInfo: {
    flex: 1,
  },
  cardTitle: {
    color: COLORS.text,
    fontSize: fs(23),
    fontWeight: '700',
  },
  accountEmail: {
    color: COLORS.accentBright,
    fontSize: fs(20),
    fontWeight: '600',
    marginTop: s(4),
  },
  statsText: {
    color: COLORS.textSecondary,
    fontSize: fs(17),
    marginTop: s(4),
  },
  serverDesc: {
    color: COLORS.textSecondary,
    fontSize: fs(17),
    lineHeight: fs(24),
    marginTop: s(8),
    marginBottom: s(14),
  },
  serverRow: {
    flexDirection: 'row',
    gap: s(12),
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
  serverFeedback: {
    marginTop: s(12),
    fontSize: fs(17),
    fontWeight: '600',
  },
  feedbackOk: {
    color: COLORS.emerald,
  },
  feedbackErr: {
    color: '#FCA5A5',
  },
  label: {
    color: COLORS.textSecondary,
    fontSize: fs(18),
    marginTop: s(14),
    marginBottom: s(10),
  },
  rowActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(12),
  },
});
