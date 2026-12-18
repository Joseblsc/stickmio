import React, {useCallback, useEffect, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {createQrLink, pollQrLink, QrLinkCreateResult} from '../api/stremioApi';
import {FocusableButton} from '../components/FocusableButton';
import {StickmioLogoMark} from '../components/StickmioIcons';
import {useApp} from '../context/AppContext';
import {
  detectDefaultLanguage,
  getLanguageNativeLabel,
  SUPPORTED_LANGUAGES,
  TranslationKey,
} from '../i18n';
import {useI18n} from '../i18n/useI18n';
import {COLORS, fs, s} from '../theme/theme';

interface LoginScreenProps {
  onSuccess: () => void;
}

type QrStatusKey =
  | 'generating'
  | 'connecting'
  | 'waiting'
  | 'error'
  | 'linked';

type ErrorState = {key: TranslationKey} | {raw: string} | null;

const QR_STATUS_KEYS: Record<QrStatusKey, TranslationKey> = {
  generating: 'login.qrGenerating',
  connecting: 'login.qrConnecting',
  waiting: 'login.qrWaiting',
  error: 'login.qrErrorStatus',
  linked: 'login.qrLinked',
};

export const LoginScreen: React.FC<LoginScreenProps> = ({onSuccess}) => {
  const {loginWithAuthKey, loginWithCredentials, loginAsGuest} = useApp();
  const {languageSetting, setLanguage, t} = useI18n();
  const autoLangName = t('account.languageAuto', {
    lang: getLanguageNativeLabel(detectDefaultLanguage()),
  });
  const [mode, setMode] = useState<'qr' | 'email'>('qr');
  const [qr, setQr] = useState<QrLinkCreateResult | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrStatusKey, setQrStatusKey] = useState<QrStatusKey>('generating');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailFocused, setEmailFocused] = useState(false);
  const [passFocused, setPassFocused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorState, setErrorState] = useState<ErrorState>(null);

  const errorText = errorState
    ? 'key' in errorState
      ? t(errorState.key)
      : errorState.raw
    : null;

  const generateQr = useCallback(async () => {
    setQrLoading(true);
    setErrorState(null);
    setQrStatusKey('connecting');
    try {
      const result = await createQrLink();
      setQr(result);
      setQrStatusKey('waiting');
    } catch (err) {
      setErrorState(
        err instanceof Error ? {raw: err.message} : {key: 'login.qrCreateError'},
      );
      setQrStatusKey('error');
    } finally {
      setQrLoading(false);
    }
  }, []);

  useEffect(() => {
    if (mode === 'qr') {
      generateQr();
    }
  }, [mode, generateQr]);

  useEffect(() => {
    if (mode !== 'qr' || !qr?.code) {
      return;
    }
    let cancelled = false;
    const interval = setInterval(async () => {
      if (cancelled) {
        return;
      }
      try {
        const res = await pollQrLink(qr.code);
        if (res.status === 'linked' && !cancelled) {
          clearInterval(interval);
          setQrStatusKey('linked');
          setSubmitting(true);
          try {
            await loginWithAuthKey(res.authKey);
            if (!cancelled) {
              onSuccess();
            }
          } catch (err) {
            if (!cancelled) {
              setErrorState(
                err instanceof Error
                  ? {raw: err.message}
                  : {key: 'login.qrLoginError'},
              );
              setSubmitting(false);
            }
          }
        }
      } catch {
        // Keep polling while user completes login on phone/PC.
      }
    }, 3500);

    const expiryRefresh = setTimeout(() => {
      if (!cancelled) {
        generateQr();
      }
    }, 4.5 * 60 * 1000);

    return () => {
      cancelled = true;
      clearInterval(interval);
      clearTimeout(expiryRefresh);
    };
  }, [mode, qr, loginWithAuthKey, onSuccess, generateQr]);

  const handleEmailLogin = async () => {
    if (!email.trim() || !password) {
      setErrorState({key: 'login.missingCredentials'});
      return;
    }
    setErrorState(null);
    setSubmitting(true);
    try {
      await loginWithCredentials(email, password);
      onSuccess();
    } catch (err) {
      setErrorState(
        err instanceof Error
          ? {raw: err.message}
          : {key: 'login.invalidCredentials'},
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGuest = async () => {
    setSubmitting(true);
    await loginAsGuest();
    setSubmitting(false);
    onSuccess();
  };

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <StickmioLogoMark size={s(58)} />
          <View>
            <Text style={styles.title}>{t('login.title')}</Text>
            <Text style={styles.subtitle}>{t('login.subtitle')}</Text>
          </View>
        </View>

        <TVFocusGuideView autoFocus style={styles.langRow}>
          <FocusableButton
            label={t('login.languageAutoShort')}
            compact
            pill
            active={languageSetting === 'auto'}
            variant={languageSetting === 'auto' ? 'primary' : 'ghost'}
            accessibilityHint={t('login.languageHint', {lang: autoLangName})}
            onPress={() => setLanguage('auto')}
          />
          {SUPPORTED_LANGUAGES.map((lang) => {
            const active = languageSetting === lang.code;
            return (
              <FocusableButton
                key={lang.code}
                label={lang.label}
                compact
                pill
                active={active}
                variant={active ? 'primary' : 'ghost'}
                accessibilityHint={t('login.languageHint', {lang: lang.label})}
                onPress={() => setLanguage(lang.code)}
              />
            );
          })}
        </TVFocusGuideView>
      </View>

      <TVFocusGuideView autoFocus style={styles.modeRow}>
        <FocusableButton
          label={t('login.modeQr')}
          pill
          active={mode === 'qr'}
          variant={mode === 'qr' ? 'primary' : 'ghost'}
          hasTVPreferredFocus={mode === 'qr'}
          onPress={() => {
            setErrorState(null);
            setMode('qr');
          }}
        />
        <FocusableButton
          label={t('login.modeEmail')}
          pill
          active={mode === 'email'}
          variant={mode === 'email' ? 'primary' : 'ghost'}
          onPress={() => {
            setErrorState(null);
            setMode('email');
          }}
        />
        <FocusableButton
          label={t('login.modeGuest')}
          pill
          variant="ghost"
          disabled={submitting}
          onPress={handleGuest}
        />
      </TVFocusGuideView>

      {errorText ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{errorText}</Text>
        </View>
      ) : null}

      {mode === 'qr' ? (
        <View style={styles.card}>
          <View style={styles.qrLeft}>
            <View style={styles.qrFrame}>
              {qrLoading || !qr ? (
                <ActivityIndicator size="large" color={COLORS.accent} />
              ) : (
                <Image
                  source={{uri: qr.qrcode}}
                  aria-label={t('login.qrImageLabel')}
                  style={styles.qrImage}
                  resizeMode="contain"
                />
              )}
            </View>
          </View>

          <View style={styles.qrRight}>
            <Text style={styles.cardHeading}>{t('login.qrHeading')}</Text>
            <Text style={styles.stepText}>{t('login.qrStep1')}</Text>
            <Text style={styles.linkText}>
              {qr?.link || 'https://link.stremio.com'}
            </Text>
            <Text style={styles.stepText}>{t('login.qrStep2')}</Text>
            <View style={styles.codePill}>
              <Text style={styles.codeText}>
                {qr?.code ? qr.code.split('').join('  ') : '-  -  -  -'}
              </Text>
            </View>

            <View style={styles.statusRow}>
              <ActivityIndicator size="small" color={COLORS.accentBright} />
              <Text style={styles.statusText}>
                {t(QR_STATUS_KEYS[qrStatusKey])}
              </Text>
            </View>

            <View style={styles.qrActions}>
              <FocusableButton
                label={t('login.qrGenerateNew')}
                variant="secondary"
                pill
                disabled={qrLoading || submitting}
                onPress={generateQr}
              />
            </View>
          </View>
        </View>
      ) : (
        <View style={styles.emailCard}>
          <Text style={styles.cardHeading}>{t('login.emailHeading')}</Text>
          <Text style={styles.inputLabel}>{t('login.emailLabel')}</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder={t('login.emailPlaceholder')}
            placeholderTextColor={COLORS.textMuted}
            aria-label={t('login.emailLabel')}
            accessibilityHint={t('login.emailHint')}
            autoCapitalize="none"
            keyboardType="email-address"
            editable={true}
            showSoftInputOnFocus={true}
            onFocus={() => setEmailFocused(true)}
            onBlur={() => setEmailFocused(false)}
            style={[styles.input, emailFocused && styles.inputFocused]}
          />

          <Text style={styles.inputLabel}>{t('login.passwordLabel')}</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            placeholderTextColor={COLORS.textMuted}
            aria-label={t('login.passwordLabel')}
            accessibilityHint={t('login.passwordHint')}
            secureTextEntry
            editable={true}
            showSoftInputOnFocus={true}
            onFocus={() => setPassFocused(true)}
            onBlur={() => setPassFocused(false)}
            onSubmitEditing={handleEmailLogin}
            style={[styles.input, passFocused && styles.inputFocused]}
          />

          <View style={styles.emailActions}>
            <FocusableButton
              label={submitting ? t('login.signingIn') : t('login.signIn')}
              variant="primary"
              pill
              disabled={submitting}
              onPress={handleEmailLogin}
            />
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
    paddingHorizontal: s(80),
    paddingVertical: s(48),
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: s(20),
    marginBottom: s(28),
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(20),
    flex: 1,
  },
  langRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(8),
  },
  title: {
    color: COLORS.text,
    fontSize: fs(40),
    fontWeight: '800',
  },
  subtitle: {
    color: COLORS.textSecondary,
    fontSize: fs(19),
    marginTop: s(4),
  },
  modeRow: {
    flexDirection: 'row',
    gap: s(14),
    marginBottom: s(26),
  },
  errorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.18)',
    borderWidth: 1,
    borderColor: COLORS.danger,
    borderRadius: s(12),
    paddingHorizontal: s(20),
    paddingVertical: s(12),
    marginBottom: s(20),
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: fs(19),
    fontWeight: '600',
  },
  card: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: s(24),
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: s(44),
    alignItems: 'center',
    gap: s(56),
  },
  qrLeft: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrFrame: {
    width: s(350),
    height: s(350),
    backgroundColor: '#FFFFFF',
    borderRadius: s(20),
    alignItems: 'center',
    justifyContent: 'center',
    padding: s(18),
  },
  qrImage: {
    width: '100%',
    height: '100%',
  },
  qrRight: {
    flex: 1,
  },
  cardHeading: {
    color: COLORS.text,
    fontSize: fs(32),
    fontWeight: '800',
    marginBottom: s(16),
  },
  stepText: {
    color: COLORS.textSecondary,
    fontSize: fs(21),
    marginTop: s(10),
  },
  linkText: {
    color: COLORS.accentBright,
    fontSize: fs(25),
    fontWeight: '700',
    marginTop: s(6),
    marginBottom: s(8),
  },
  codePill: {
    marginTop: s(12),
    alignSelf: 'flex-start',
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 2,
    borderColor: COLORS.accent,
    borderRadius: s(14),
    paddingHorizontal: s(28),
    paddingVertical: s(14),
  },
  codeText: {
    color: COLORS.text,
    fontSize: fs(38),
    fontWeight: '800',
    letterSpacing: s(4),
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(12),
    marginTop: s(22),
  },
  statusText: {
    color: COLORS.textSecondary,
    fontSize: fs(19),
  },
  qrActions: {
    flexDirection: 'row',
    marginTop: s(22),
  },
  emailCard: {
    backgroundColor: COLORS.surface,
    borderRadius: s(24),
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: s(44),
    maxWidth: s(820),
  },
  inputLabel: {
    color: COLORS.textSecondary,
    fontSize: fs(19),
    marginBottom: s(8),
    marginTop: s(14),
  },
  input: {
    backgroundColor: COLORS.bg,
    color: COLORS.text,
    borderRadius: s(12),
    borderWidth: s(2.5),
    borderColor: COLORS.borderStrong,
    paddingHorizontal: s(20),
    paddingVertical: s(15),
    fontSize: fs(21),
  },
  inputFocused: {
    borderColor: COLORS.focusBorder,
  },
  emailActions: {
    flexDirection: 'row',
    marginTop: s(26),
  },
});
