import React, {useCallback, useEffect, useState} from 'react';
import {
  ActivityIndicator,
  BackHandler,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  HWEvent,
  useTVEventHandler,
} from '@amazon-devices/react-native-kepler';
import {Sidebar} from './components/Sidebar';
import {StickmioLogoMark} from './components/StickmioIcons';
import {AppProvider, useApp} from './context/AppContext';
import {useI18n} from './i18n/useI18n';
import {AccountScreen} from './screens/AccountScreen';
import {AddonsScreen} from './screens/AddonsScreen';
import {DetailScreen} from './screens/DetailScreen';
import {HomeScreen} from './screens/HomeScreen';
import {LibraryScreen} from './screens/LibraryScreen';
import {LoginScreen} from './screens/LoginScreen';
import {PlayerScreen} from './screens/PlayerScreen';
import {SearchScreen} from './screens/SearchScreen';
import {COLORS, fs, s} from './theme/theme';
import {MainTab, MetaPreview, Route} from './types/stremio';

const AppShell: React.FC = () => {
  const {ready, session} = useApp();
  const {t} = useI18n();
  const [route, setRoute] = useState<Route>({name: 'login'});
  const [lastTab, setLastTab] = useState<MainTab>('home');

  useEffect(() => {
    if (!ready) {
      return;
    }
    if (session && route.name === 'login') {
      setRoute({name: 'main', tab: 'home'});
    } else if (!session && route.name !== 'login') {
      setRoute({name: 'login'});
    }
  }, [ready, session, route.name]);

  const handleBackNavigation = useCallback((): boolean => {
    if (route.name === 'player') {
      return true;
    }
    if (route.name === 'detail') {
      setRoute({name: 'main', tab: lastTab});
      return true;
    }
    if (route.name === 'main' && route.tab !== 'home') {
      setRoute({name: 'main', tab: 'home'});
      setLastTab('home');
      return true;
    }
    return false;
  }, [route, lastTab]);

  useEffect(() => {
    const sub = BackHandler.addEventListener(
      'hardwareBackPress',
      handleBackNavigation,
    );
    return () => sub.remove();
  }, [handleBackNavigation]);

  useTVEventHandler((evt: HWEvent) => {
    if (evt.eventKeyAction !== undefined && evt.eventKeyAction !== 0) {
      return;
    }
    if (evt.eventType === 'back' && route.name !== 'player') {
      handleBackNavigation();
    }
  });

  if (!ready) {
    return (
      <View style={styles.splash}>
        <StickmioLogoMark size={s(72)} />
        <ActivityIndicator
          size="large"
          color={COLORS.accent}
          style={styles.splashSpinner}
        />
        <Text style={styles.splashText}>{t('app.loading')}</Text>
      </View>
    );
  }

  if (route.name === 'login') {
    return (
      <LoginScreen onSuccess={() => setRoute({name: 'main', tab: 'home'})} />
    );
  }

  if (route.name === 'player') {
    return (
      <PlayerScreen
        stream={route.stream}
        streams={route.streams}
        meta={route.meta}
        videoId={route.videoId}
        episode={route.episode}
        startOffsetSec={route.startOffsetSec}
        onExit={() =>
          setRoute({
            name: 'detail',
            type: route.meta.type,
            id: route.meta.id,
            preview: route.meta,
          })
        }
      />
    );
  }

  if (route.name === 'detail') {
    return (
      <DetailScreen
        type={route.type}
        id={route.id}
        preview={route.preview}
        onBack={() => setRoute({name: 'main', tab: lastTab})}
        onPlay={(params) => setRoute({name: 'player', ...params})}
      />
    );
  }

  const openDetail = (item: MetaPreview) => {
    setLastTab(route.tab);
    setRoute({
      name: 'detail',
      type: item.type,
      id: item.id,
      preview: item,
    });
  };

  return (
    <View style={styles.mainLayout}>
      <Sidebar
        activeTab={route.tab}
        onSelectTab={(tab) => {
          setLastTab(tab);
          setRoute({name: 'main', tab});
        }}
      />
      <View style={styles.content}>
        {route.tab === 'home' ? <HomeScreen onOpenDetail={openDetail} /> : null}
        {route.tab === 'search' ? (
          <SearchScreen onOpenDetail={openDetail} />
        ) : null}
        {route.tab === 'library' ? (
          <LibraryScreen onOpenDetail={openDetail} />
        ) : null}
        {route.tab === 'addons' ? <AddonsScreen /> : null}
        {route.tab === 'account' ? (
          <AccountScreen onOpenLogin={() => setRoute({name: 'login'})} />
        ) : null}
      </View>
    </View>
  );
};

export const App: React.FC = () => {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
};

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashSpinner: {
    marginTop: s(24),
  },
  splashText: {
    color: COLORS.textSecondary,
    fontSize: fs(22),
    marginTop: s(14),
    fontWeight: '600',
  },
  mainLayout: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: COLORS.bg,
  },
  content: {
    flex: 1,
  },
});
