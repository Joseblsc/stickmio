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
import {StremioLogoMark} from '../components/StremioIcons';
import {useApp} from '../context/AppContext';
import {COLORS, fs, s} from '../theme/theme';

interface LoginScreenProps {
  onSuccess: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({onSuccess}) => {
  const {loginWithAuthKey, loginWithCredentials, loginAsGuest} = useApp();
  const [mode, setMode] = useState<'qr' | 'email'>('qr');
  const [qr, setQr] = useState<QrLinkCreateResult | null>(null);
  const [qrLoading, setQrLoading] = useState(false);
  const [qrStatus, setQrStatus] = useState('Generando código QR...');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailFocused, setEmailFocused] = useState(false);
  const [passFocused, setPassFocused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generateQr = useCallback(async () => {
    setQrLoading(true);
    setError(null);
    setQrStatus('Conectando con link.stremio.com...');
    try {
      const result = await createQrLink();
      setQr(result);
      setQrStatus('Esperando autorización desde tu móvil o PC...');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo generar el código QR',
      );
      setQrStatus('Error al generar código QR');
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
          setQrStatus('¡Cuenta vinculada! Sincronizando...');
          setSubmitting(true);
          try {
            await loginWithAuthKey(res.authKey);
            if (!cancelled) {
              onSuccess();
            }
          } catch (err) {
            if (!cancelled) {
              setError(
                err instanceof Error
                  ? err.message
                  : 'Error al iniciar sesión con QR',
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
      setError('Introduce tu correo y contraseña de Stremio.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await loginWithCredentials(email, password);
      onSuccess();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Credenciales incorrectas o error de red',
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
        <StremioLogoMark size={s(58)} />
        <View>
          <Text style={styles.title}>Stremio para Vega OS</Text>
          <Text style={styles.subtitle}>
            Libertad para ver tus catálogos y addons en Fire TV
          </Text>
        </View>
      </View>

      <TVFocusGuideView autoFocus style={styles.modeRow}>
        <FocusableButton
          label="Código QR (Recomendado)"
          pill
          active={mode === 'qr'}
          variant={mode === 'qr' ? 'primary' : 'ghost'}
          hasTVPreferredFocus={mode === 'qr'}
          onPress={() => {
            setError(null);
            setMode('qr');
          }}
        />
        <FocusableButton
          label="Correo y contraseña"
          pill
          active={mode === 'email'}
          variant={mode === 'email' ? 'primary' : 'ghost'}
          onPress={() => {
            setError(null);
            setMode('email');
          }}
        />
        <FocusableButton
          label="Continuar como invitado"
          pill
          variant="ghost"
          disabled={submitting}
          onPress={handleGuest}
        />
      </TVFocusGuideView>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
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
                  aria-label="Código QR de vinculación de Stremio"
                  style={styles.qrImage}
                  resizeMode="contain"
                />
              )}
            </View>
          </View>

          <View style={styles.qrRight}>
            <Text style={styles.cardHeading}>Vincula tu cuenta Stremio</Text>
            <Text style={styles.stepText}>
              1. Escanea el código QR con tu móvil o entra en:
            </Text>
            <Text style={styles.linkText}>
              {qr?.link || 'https://link.stremio.com'}
            </Text>
            <Text style={styles.stepText}>
              2. O introduce este código de vinculación:
            </Text>
            <View style={styles.codePill}>
              <Text style={styles.codeText}>
                {qr?.code ? qr.code.split('').join('  ') : '-  -  -  -'}
              </Text>
            </View>

            <View style={styles.statusRow}>
              <ActivityIndicator size="small" color={COLORS.accentBright} />
              <Text style={styles.statusText}>{qrStatus}</Text>
            </View>

            <View style={styles.qrActions}>
              <FocusableButton
                label="Generar nuevo código"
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
          <Text style={styles.cardHeading}>Iniciar sesión con Stremio</Text>
          <Text style={styles.inputLabel}>Correo electrónico</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="tu@correo.com"
            placeholderTextColor={COLORS.textMuted}
            aria-label="Correo electrónico"
            accessibilityHint="Introduce el correo de tu cuenta Stremio"
            autoCapitalize="none"
            keyboardType="email-address"
            editable={true}
            showSoftInputOnFocus={true}
            onFocus={() => setEmailFocused(true)}
            onBlur={() => setEmailFocused(false)}
            style={[styles.input, emailFocused && styles.inputFocused]}
          />

          <Text style={styles.inputLabel}>Contraseña</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            placeholderTextColor={COLORS.textMuted}
            aria-label="Contraseña"
            accessibilityHint="Introduce tu contraseña de Stremio"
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
              label={submitting ? 'Iniciando sesión...' : 'Iniciar sesión'}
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
    gap: s(20),
    marginBottom: s(28),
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
