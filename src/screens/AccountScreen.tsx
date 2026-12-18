import React, {useEffect, useState} from 'react';
import {ScrollView, StyleSheet, Text, TextInput, View} from 'react-native';
import {TVFocusGuideView} from '@amazon-devices/react-native-kepler';
import {
  normalizeStreamingServerUrl,
  testStreamingServer,
} from '../api/addonClient';
import {FocusableButton} from '../components/FocusableButton';
import {useApp} from '../context/AppContext';
import {COLORS, fs, s} from '../theme/theme';

interface AccountScreenProps {
  onOpenLogin: () => void;
}

const SUB_LANGS = [
  {code: 'spa', label: 'Español'},
  {code: 'eng', label: 'Inglés'},
  {code: 'por', label: 'Portugués'},
  {code: 'fre', label: 'Francés'},
];

const SUB_SIZES: Array<{id: 'small' | 'medium' | 'large'; label: string}> = [
  {id: 'small', label: 'Pequeño'},
  {id: 'medium', label: 'Mediano'},
  {id: 'large', label: 'Grande'},
];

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

  const [serverInput, setServerInput] = useState(
    settings.streamingServerUrl || '',
  );
  const [serverFocused, setServerFocused] = useState(false);
  const [testingServer, setTestingServer] = useState(false);
  const [serverStatus, setServerStatus] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  useEffect(() => {
    setServerInput(settings.streamingServerUrl || '');
  }, [settings.streamingServerUrl]);

  const isGuest = !session || session.isGuest;
  const userInitial = isGuest
    ? 'I'
    : (session?.user?.email?.trim()[0] || 'S').toUpperCase();

  const handleSaveAndTestServer = async () => {
    const normalized = normalizeStreamingServerUrl(serverInput);
    await updateSettings({streamingServerUrl: normalized});
    setServerInput(normalized);

    if (!normalized) {
      setServerStatus({
        ok: true,
        text: 'Servidor de streaming desactivado (solo enlaces HTTP/Debrid directos).',
      });
      return;
    }

    setTestingServer(true);
    const res = await testStreamingServer(normalized);
    setTestingServer(false);
    if (res.ok) {
      setServerStatus({
        ok: true,
        text: `Conectado correctamente${
          res.version ? ` (Stremio Server v${res.version})` : ''
        }. Los torrents P2P ahora se reproducirán a través de este servidor.`,
      });
    } else {
      setServerStatus({
        ok: false,
        text: `URL guardada, pero no se pudo conectar ahora: ${res.error}`,
      });
    }
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>
      <Text style={styles.heading}>Ajustes y Cuenta</Text>

      <View style={styles.card}>
        <View style={styles.profileRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{userInitial}</Text>
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.cardTitle}>Cuenta de Stremio</Text>
            <Text style={styles.accountEmail}>
              {isGuest
                ? 'Modo invitado local (sin sincronización)'
                : session?.user?.email}
            </Text>
            <Text style={styles.statsText}>
              {addons.length} addons · {savedLibrary.length} títulos en
              Biblioteca
            </Text>
          </View>
        </View>

        <TVFocusGuideView autoFocus style={styles.rowActions}>
          {isGuest ? (
            <FocusableButton
              label="Iniciar sesión con Stremio"
              variant="primary"
              pill
              hasTVPreferredFocus
              onPress={onOpenLogin}
            />
          ) : (
            <>
              <FocusableButton
                label={syncing ? 'Sincronizando...' : '↻ Sincronizar ahora'}
                variant="primary"
                pill
                hasTVPreferredFocus
                disabled={syncing}
                onPress={() => syncAccount()}
              />
              <FocusableButton
                label="Cerrar sesión"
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
        <Text style={styles.cardTitle}>
          Servidor de Streaming Stremio (Opcional · Torrents P2P)
        </Text>
        <Text style={styles.serverDesc}>
          Vega OS no ejecuta un motor BitTorrent local. Si tienes Stremio
          Desktop o stremio-server en tu red local (por ejemplo,{' '}
          http://192.168.1.50:11470), introdúcelo aquí para reproducir enlaces
          torrent (infoHash) directamente.
        </Text>
        <TVFocusGuideView autoFocus style={styles.serverRow}>
          <TextInput
            value={serverInput}
            onChangeText={setServerInput}
            placeholder="http://192.168.1.50:11470"
            placeholderTextColor={COLORS.textMuted}
            aria-label="URL del Stremio Streaming Server"
            accessibilityHint="Introduce la URL de tu servidor local de Stremio"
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
            label={testingServer ? 'Probando...' : 'Guardar y probar'}
            variant="primary"
            pill
            disabled={testingServer}
            onPress={handleSaveAndTestServer}
          />
          <FocusableButton
            label="Limpiar"
            variant="ghost"
            pill
            onPress={async () => {
              setServerInput('');
              await updateSettings({streamingServerUrl: ''});
              setServerStatus({
                ok: true,
                text: 'Servidor de streaming eliminado.',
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
            {serverStatus.text}
          </Text>
        ) : null}
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Subtítulos externos</Text>
        <Text style={styles.label}>Idioma prioritario (OpenSubtitles v3)</Text>
        <TVFocusGuideView autoFocus style={styles.rowActions}>
          {SUB_LANGS.map((lang) => (
            <FocusableButton
              key={lang.code}
              label={lang.label}
              compact
              pill
              active={settings.preferredSubLang === lang.code}
              variant={
                settings.preferredSubLang === lang.code ? 'primary' : 'ghost'
              }
              onPress={() => updateSettings({preferredSubLang: lang.code})}
            />
          ))}
        </TVFocusGuideView>

        <Text style={styles.label}>Tamaño en pantalla</Text>
        <TVFocusGuideView autoFocus style={styles.rowActions}>
          {SUB_SIZES.map((sz) => (
            <FocusableButton
              key={sz.id}
              label={sz.label}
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
