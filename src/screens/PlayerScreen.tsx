import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  HWEvent,
  TVFocusGuideView,
  useKeplerAppStateManager,
  useTVEventHandler,
} from '@amazon-devices/react-native-kepler';
import {
  AudioTrack,
  KeplerVideoSurfaceView,
  VideoPlayer,
} from '@amazon-devices/react-native-w3cmedia';
import {fetchSubtitles} from '../api/addonClient';
import {FocusableButton} from '../components/FocusableButton';
import {GradientScrim} from '../components/GradientScrim';
import {useApp} from '../context/AppContext';
import {t} from '../i18n';
import {useI18n} from '../i18n/useI18n';
import {COLORS, fs, s} from '../theme/theme';
import {
  MetaDetail,
  ParsedStream,
  SubtitleCue,
  SubtitleItem,
  VideoEpisode,
} from '../types/stremio';
import {
  formatTime,
  getLanguageName,
  matchesPreferredLang,
} from '../utils/format';
import {attachStrippedMkvMse, MkvMseController} from '../utils/mkvMsePlayer';
import {
  formatMatroskaLargeBlockError,
  parseMatroskaLargeBlockError,
} from '../utils/mkvStripper';
import {getActiveSubtitleText, parseSubtitles} from '../utils/subtitleParser';

interface PlayerScreenProps {
  stream: ParsedStream;
  streams?: ParsedStream[];
  meta: MetaDetail;
  videoId: string;
  episode?: VideoEpisode;
  startOffsetSec?: number;
  onExit: () => void;
}

interface AudioTrackItem {
  id: string;
  label: string;
  language: string;
  enabled: boolean;
  ref: AudioTrack;
}

interface HeadProbeResult {
  finalUrl: string;
  status: number;
  contentType: string;
  isHtmlOrJson: boolean;
}

interface DirectRetryConfig {
  url: string;
  headers?: Record<string, string>;
  probe: HeadProbeResult | null;
  stage0Error?: string;
}

const BROWSER_UA =
  'Mozilla/5.0 (Linux; Android 12; AFTKRT) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const DIRECT_INITIAL_WATCHDOG_MS = 35000;
const DIRECT_RETRY_WATCHDOG_MS = 40000;
const MSE_INITIAL_WATCHDOG_MS = 35000;
const PROGRESS_WATCHDOG_EXTEND_MS = 20000;
const MAX_STARTUP_WAIT_MS = 90000;

async function probeStreamWithHead(
  url: string,
  headers?: Record<string, string>,
): Promise<HeadProbeResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      headers: {
        'User-Agent': BROWSER_UA,
        ...(headers || {}),
      },
      signal: controller.signal,
    });
    const finalUrl = response.url || url;
    const contentType = (
      response.headers.get('content-type') || ''
    ).toLowerCase();
    const isHtmlOrJson =
      contentType.includes('text/html') ||
      contentType.includes('application/json') ||
      contentType.includes('text/plain');
    return {
      finalUrl,
      status: response.status,
      contentType,
      isHtmlOrJson,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function warmTorrentServerStream(stream: ParsedStream): Promise<void> {
  if (!stream.isTorrentServer || !stream.raw.infoHash) {
    return;
  }
  const match = stream.url.match(/^(https?:\/\/[^/]+)/i);
  if (!match) {
    return;
  }
  const origin = match[1];
  const hash = stream.raw.infoHash.trim().toLowerCase();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    await fetch(`${origin}/${hash}/create`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        torrent: {
          infoHash: hash,
          announce: stream.raw.sources || [],
        },
      }),
      signal: controller.signal,
    });
  } catch {
    // Non-fatal: Stremio server also creates torrent on GET /<hash>/<fileIdx>.
  } finally {
    clearTimeout(timer);
  }
}

function buildDiagnosticsLine(
  url: string,
  probe: HeadProbeResult | null,
  extraParts: string[] = [],
): string {
  const cleanPath = (probe?.finalUrl || url).split('?')[0];
  const hostMatch = cleanPath.match(/^https?:\/\/([^/]+)/i);
  const extMatch = cleanPath.match(/\.([a-z0-9]{2,5})$/i);
  const parts = [
    hostMatch ? hostMatch[1] : '',
    extMatch ? extMatch[1].toUpperCase() : '',
    probe?.status ? `HTTP ${probe.status}` : '',
    probe?.contentType || '',
    ...extraParts,
  ].filter(Boolean);
  return parts.length > 0 ? `\n[${parts.join(' · ')}]` : '';
}

export const PlayerScreen: React.FC<PlayerScreenProps> = ({
  stream,
  streams = [],
  meta,
  videoId,
  episode,
  startOffsetSec = 0,
  onExit,
}) => {
  const {enabledAddons, settings, saveWatchProgress} = useApp();
  const {language, t: tr} = useI18n();
  const appStateManager = useKeplerAppStateManager();

  const [activeStream, setActiveStream] = useState<ParsedStream>(stream);
  const [retryNonce, setRetryNonce] = useState(0);
  const [playbackMode, setPlaybackMode] = useState<'direct' | 'mse-mkv'>(
    'direct',
  );
  const [retryConfig, setRetryConfig] = useState<DirectRetryConfig | null>(
    null,
  );

  const playerRef = useRef<VideoPlayer | null>(null);
  const surfaceHandleRef = useRef<string | null>(null);
  const mseControllerRef = useRef<MkvMseController | null>(null);
  const mseTargetUrlRef = useRef<string>(stream.url);
  const matroskaBlockSizeRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    matroskaBlockSizeRef.current = undefined;
    mseTargetUrlRef.current = stream.url;
    setPlaybackMode('direct');
    setRetryConfig(null);
    setActiveStream(stream);
  }, [stream]);
  const initializedRef = useRef(false);
  const sourceLoadedRef = useRef(false);
  const disposedRef = useRef(false);
  const initialSeekDoneRef = useRef(false);
  const userPausedRef = useRef(false);
  const hadProgressRef = useRef(false);
  const attemptStageRef = useRef<0 | 1 | 2>(0);
  const recoveringRef = useRef(false);
  const lastLoadedUrlRef = useRef(stream.url);
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const lastUiTimeRef = useRef(-1);
  const lastUiDurRef = useRef(0);
  const osdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const watchdogTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevDeinitPromiseRef = useRef<Promise<unknown>>(Promise.resolve());
  const exitingRef = useRef(false);
  const lastBackHandledAtRef = useRef(0);

  const [buffering, setBuffering] = useState(true);
  const [loadingStatus, setLoadingStatus] = useState<string>(() =>
    t('player.connecting'),
  );
  const [paused, setPaused] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showOsd, setShowOsd] = useState(true);
  const [activeModal, setActiveModal] = useState<
    'none' | 'audio' | 'subs' | 'streams'
  >('none');

  const [audioTracks, setAudioTracks] = useState<AudioTrackItem[]>([]);
  const [subtitles, setSubtitles] = useState<SubtitleItem[]>([]);
  const [subsLoading, setSubsLoading] = useState(true);
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [subCues, setSubCues] = useState<SubtitleCue[]>([]);
  const [subOffsetSec, setSubOffsetSec] = useState(0);
  const [focusedModalId, setFocusedModalId] = useState<string | null>(null);

  const nextAlternativeStream = useMemo(() => {
    if (streams.length <= 1) {
      return null;
    }
    const idx = streams.findIndex((item) => item.id === activeStream.id);
    if (idx === -1) {
      return streams[0].id !== activeStream.id ? streams[0] : null;
    }
    if (idx + 1 < streams.length) {
      return streams[idx + 1];
    }
    return streams[0].id !== activeStream.id ? streams[0] : null;
  }, [streams, activeStream.id]);

  const resetOsdTimer = useCallback(() => {
    setShowOsd(true);
    if (osdTimerRef.current) {
      clearTimeout(osdTimerRef.current);
    }
    osdTimerRef.current = setTimeout(() => {
      setShowOsd(false);
    }, 5500);
  }, []);

  const persistProgress = useCallback(() => {
    saveWatchProgress({
      meta,
      videoId,
      timeOffset: currentTimeRef.current,
      duration: durationRef.current,
    });
  }, [saveWatchProgress, meta, videoId]);

  const refreshAudioTracks = useCallback(() => {
    const player = playerRef.current;
    if (!player?.audioTracks) {
      return;
    }
    const list = player.audioTracks;
    const next: AudioTrackItem[] = [];
    for (let i = 0; i < list.length; i++) {
      const track = (list as unknown as Record<number, AudioTrack | undefined>)[
        i
      ];
      if (!track) {
        continue;
      }
      const langLabel = track.language
        ? getLanguageName(track.language, language)
        : t('player.trackFallback', {index: i + 1});
      next.push({
        id: track.id || `audio-${i}`,
        label: track.label || langLabel,
        language: track.language || '',
        enabled: Boolean(track.enabled),
        ref: track,
      });
    }
    setAudioTracks(next);
  }, [language]);

  const handleExit = useCallback(() => {
    if (exitingRef.current) {
      return;
    }
    exitingRef.current = true;
    persistProgress();
    try {
      playerRef.current?.pause();
    } catch {
      // Ignore pause errors on exit.
    }
    onExit();
  }, [persistProgress, onExit]);

  const loadUrlIntoPlayer = useCallback(
    (url: string, headers?: Record<string, string>) => {
      const player = playerRef.current;
      const surface = surfaceHandleRef.current;
      if (disposedRef.current || !player || !surface) {
        return;
      }
      sourceLoadedRef.current = true;
      lastLoadedUrlRef.current = url;
      player.autoplay = true;
      player.setSurfaceHandle(surface);
      if (headers && Object.keys(headers).length > 0) {
        player.setSrcWithCustomHeaders(url, headers);
      } else {
        player.src = url;
      }
    },
    [],
  );

  const tryInitialAttach = useCallback(() => {
    if (
      disposedRef.current ||
      !initializedRef.current ||
      !surfaceHandleRef.current ||
      sourceLoadedRef.current
    ) {
      return;
    }
    if (playbackMode === 'mse-mkv') {
      const player = playerRef.current;
      const surface = surfaceHandleRef.current;
      if (!player || !surface) {
        return;
      }
      sourceLoadedRef.current = true;
      const targetUrl = mseTargetUrlRef.current || activeStream.url;
      lastLoadedUrlRef.current = targetUrl;
      player.autoplay = true;
      player.setSurfaceHandle(surface);
      setLoadingStatus(t('player.repairingMkv'));
      attachStrippedMkvMse({
        player,
        url: targetUrl,
        headers: {
          'User-Agent': BROWSER_UA,
          ...(activeStream.headers || {}),
        },
        startOffsetSec,
        onStatus: (status) => {
          if (!disposedRef.current) {
            setLoadingStatus(status);
          }
        },
        onError: (reason) => {
          if (!disposedRef.current) {
            if (watchdogTimerRef.current) {
              clearTimeout(watchdogTimerRef.current);
              watchdogTimerRef.current = null;
            }
            mseControllerRef.current?.dispose();
            mseControllerRef.current = null;
            setBuffering(false);
            setErrorMsg(
              formatMatroskaLargeBlockError(
                matroskaBlockSizeRef.current,
                reason,
                language,
              ) + buildDiagnosticsLine(targetUrl, null),
            );
          }
        },
      })
        .then((controller) => {
          if (disposedRef.current) {
            controller.dispose();
            return;
          }
          mseControllerRef.current = controller;
        })
        .catch((err) => {
          if (!disposedRef.current) {
            if (watchdogTimerRef.current) {
              clearTimeout(watchdogTimerRef.current);
              watchdogTimerRef.current = null;
            }
            setBuffering(false);
            const reason = err instanceof Error ? err.message : String(err);
            setErrorMsg(
              formatMatroskaLargeBlockError(
                matroskaBlockSizeRef.current,
                reason,
                language,
              ) + buildDiagnosticsLine(targetUrl, null),
            );
          }
        });
      return;
    }
    if (retryConfig) {
      loadUrlIntoPlayer(retryConfig.url, retryConfig.headers);
      return;
    }
    loadUrlIntoPlayer(activeStream.url, activeStream.headers);
  }, [
    playbackMode,
    retryConfig,
    activeStream.url,
    activeStream.headers,
    startOffsetSec,
    language,
    loadUrlIntoPlayer,
  ]);

  // Initialize VideoPlayer with direct-first playback and HEAD/UA recovery
  useEffect(() => {
    disposedRef.current = false;
    const player = new VideoPlayer();
    playerRef.current = player;
    initializedRef.current = false;
    sourceLoadedRef.current = false;
    initialSeekDoneRef.current = false;
    userPausedRef.current = false;
    hadProgressRef.current = false;
    attemptStageRef.current = retryConfig ? 1 : 0;
    recoveringRef.current = false;
    lastLoadedUrlRef.current = retryConfig ? retryConfig.url : activeStream.url;
    lastUiTimeRef.current = -1;
    lastUiDurRef.current = 0;
    const attemptStartMs = Date.now();

    setErrorMsg(null);
    setBuffering(true);
    setPaused(false);
    setLoadingStatus(
      playbackMode === 'mse-mkv'
        ? t('player.repairingMkv')
        : retryConfig
        ? t('player.connecting')
        : activeStream.isTorrentServer
        ? t('player.connectingTorrent')
        : t('player.connecting'),
    );

    const clearWatchdog = () => {
      if (watchdogTimerRef.current) {
        clearTimeout(watchdogTimerRef.current);
        watchdogTimerRef.current = null;
      }
    };

    const getReadyStateDiag = (): string => {
      try {
        return `RS:${player.readyState}`;
      } catch {
        return '';
      }
    };

    const scheduleWatchdog = (delayMs: number) => {
      clearWatchdog();
      const remainingCeiling =
        MAX_STARTUP_WAIT_MS - (Date.now() - attemptStartMs);
      const effectiveDelay = Math.max(
        1000,
        Math.min(delayMs, remainingCeiling),
      );
      watchdogTimerRef.current = setTimeout(() => {
        if (disposedRef.current || hadProgressRef.current) {
          return;
        }
        if (playbackMode === 'mse-mkv') {
          mseControllerRef.current?.dispose();
          mseControllerRef.current = null;
          setBuffering(false);
          setErrorMsg(
            formatMatroskaLargeBlockError(
              matroskaBlockSizeRef.current,
              t('player.mseTimeout'),
              language,
            ) + buildDiagnosticsLine(lastLoadedUrlRef.current, null),
          );
          return;
        }
        if (!retryConfig && attemptStageRef.current === 0) {
          handleFailureOrTimeout(t('player.openTimeout'));
          return;
        }
        if (retryConfig && attemptStageRef.current === 1) {
          attemptStageRef.current = 2;
          setBuffering(false);
          const extraParts = [getReadyStateDiag()];
          if (
            retryConfig.stage0Error &&
            retryConfig.stage0Error !== t('player.openTimeout')
          ) {
            extraParts.push(retryConfig.stage0Error.slice(0, 80));
          }
          setErrorMsg(
            t('player.streamTimeout') +
              buildDiagnosticsLine(
                retryConfig.url,
                retryConfig.probe,
                extraParts,
              ),
          );
        }
      }, effectiveDelay);
    };

    let lastExtendedAtMs = attemptStartMs;
    const extendStartupWatchdog = (statusText?: string) => {
      if (
        disposedRef.current ||
        hadProgressRef.current ||
        recoveringRef.current
      ) {
        return;
      }
      const now = Date.now();
      if (now - attemptStartMs >= MAX_STARTUP_WAIT_MS - 1000) {
        return;
      }
      if (statusText) {
        setLoadingStatus(statusText);
      }
      if (now - lastExtendedAtMs >= 1500) {
        lastExtendedAtMs = now;
        scheduleWatchdog(PROGRESS_WATCHDOG_EXTEND_MS);
      }
    };

    const syncClock = () => {
      if (disposedRef.current || !playerRef.current) {
        return;
      }
      const ct = playerRef.current.currentTime;
      const dur = playerRef.current.duration;
      if (Number.isFinite(ct)) {
        currentTimeRef.current = ct;
        if (ct > 0.25) {
          hadProgressRef.current = true;
          clearWatchdog();
          setBuffering(false);
        }
        const bucket = Math.floor(ct * 4);
        if (bucket !== lastUiTimeRef.current) {
          lastUiTimeRef.current = bucket;
          setCurrentTime(ct);
        }
      }
      if (Number.isFinite(dur) && dur > 0) {
        durationRef.current = dur;
        if (Math.abs(dur - lastUiDurRef.current) > 0.5) {
          lastUiDurRef.current = dur;
          setDuration(dur);
        }
      }
      if (!hadProgressRef.current && !recoveringRef.current) {
        try {
          const rs = playerRef.current.readyState;
          const bufferedLen = playerRef.current.buffered?.length ?? 0;
          if (rs >= 1 || bufferedLen > 0) {
            extendStartupWatchdog(t('player.buffering'));
          }
        } catch {
          // Ignore readyState/buffered inspection errors during startup.
        }
      }
    };

    const handleFailureOrTimeout = async (nativeErrMessage?: string) => {
      if (disposedRef.current || recoveringRef.current) {
        return;
      }
      clearWatchdog();

      if (playbackMode === 'mse-mkv') {
        mseControllerRef.current?.dispose();
        mseControllerRef.current = null;
        setBuffering(false);
        setErrorMsg(
          formatMatroskaLargeBlockError(
            matroskaBlockSizeRef.current,
            nativeErrMessage,
            language,
          ) + buildDiagnosticsLine(lastLoadedUrlRef.current, null),
        );
        return;
      }

      const largeBlock = parseMatroskaLargeBlockError(nativeErrMessage);
      if (largeBlock.matched) {
        recoveringRef.current = true;
        matroskaBlockSizeRef.current = largeBlock.blockSizeBytes;
        setBuffering(true);
        setLoadingStatus(t('player.mkvLargeAttachment'));

        const probe = await probeStreamWithHead(
          activeStream.url,
          activeStream.headers,
        );
        if (disposedRef.current) {
          return;
        }
        mseTargetUrlRef.current =
          probe?.finalUrl && !probe.isHtmlOrJson
            ? probe.finalUrl
            : lastLoadedUrlRef.current || activeStream.url;
        recoveringRef.current = false;
        setPlaybackMode('mse-mkv');
        return;
      }

      if (attemptStageRef.current === 0) {
        recoveringRef.current = true;
        attemptStageRef.current = 1;
        setBuffering(true);
        setLoadingStatus(t('player.resolvingHeaders'));

        const probe = await probeStreamWithHead(
          activeStream.url,
          activeStream.headers,
        );
        if (disposedRef.current) {
          return;
        }

        if (probe?.isHtmlOrJson && probe.status >= 200 && probe.status < 400) {
          setBuffering(false);
          setErrorMsg(
            t('player.nonVideoError', {contentType: probe.contentType}) +
              buildDiagnosticsLine(activeStream.url, probe),
          );
          recoveringRef.current = false;
          return;
        }

        if (probe && (probe.status === 404 || probe.status === 410)) {
          setBuffering(false);
          setErrorMsg(
            t('player.httpUnavailable', {status: probe.status}) +
              buildDiagnosticsLine(activeStream.url, probe),
          );
          recoveringRef.current = false;
          return;
        }

        const nextUrl =
          probe?.finalUrl &&
          probe.finalUrl !== lastLoadedUrlRef.current &&
          !probe.isHtmlOrJson
            ? probe.finalUrl
            : activeStream.url;

        const retryHeaders: Record<string, string> = {
          'User-Agent': BROWSER_UA,
          ...(activeStream.headers || {}),
        };

        recoveringRef.current = false;
        setRetryConfig({
          url: nextUrl,
          headers: retryHeaders,
          probe,
          stage0Error: nativeErrMessage,
        });
        return;
      }

      if (attemptStageRef.current === 1) {
        attemptStageRef.current = 2;
        const probe =
          retryConfig?.probe ??
          (await probeStreamWithHead(activeStream.url, activeStream.headers));
        if (disposedRef.current) {
          return;
        }
        setBuffering(false);
        const detailPrefix =
          probe && probe.status >= 400
            ? t('player.httpErrorPrefix', {status: probe.status})
            : '';
        setErrorMsg(
          detailPrefix +
            (nativeErrMessage || t('player.playbackFailed')) +
            buildDiagnosticsLine(lastLoadedUrlRef.current, probe, [
              getReadyStateDiag(),
            ]),
        );
      }
    };

    const onLoadedMetadata = () => {
      if (disposedRef.current) {
        return;
      }
      hadProgressRef.current = true;
      clearWatchdog();
      syncClock();
      refreshAudioTracks();
      if (
        playbackMode !== 'mse-mkv' &&
        startOffsetSec > 10 &&
        !initialSeekDoneRef.current &&
        playerRef.current
      ) {
        initialSeekDoneRef.current = true;
        try {
          playerRef.current.currentTime = startOffsetSec;
        } catch {
          // Ignore if seek not yet ready.
        }
      }
      if (player.paused && !userPausedRef.current) {
        player.play().catch(() => {});
      }
    };

    const onLoadStart = () => {
      extendStartupWatchdog(t('player.connecting'));
    };

    const onDurationChange = () => {
      syncClock();
      extendStartupWatchdog(t('player.buffering'));
    };

    const onProgress = () => {
      extendStartupWatchdog(t('player.buffering'));
    };

    const onLoadedData = () => {
      if (disposedRef.current) {
        return;
      }
      hadProgressRef.current = true;
      clearWatchdog();
      syncClock();
      refreshAudioTracks();
      if (player.paused && !userPausedRef.current) {
        player.play().catch(() => {});
      }
    };

    const onCanPlay = () => {
      if (disposedRef.current) {
        return;
      }
      hadProgressRef.current = true;
      clearWatchdog();
      setBuffering(false);
      if (player.paused && !userPausedRef.current) {
        player.play().catch(() => {});
      }
    };

    const onPlaying = () => {
      if (disposedRef.current) {
        return;
      }
      hadProgressRef.current = true;
      clearWatchdog();
      setBuffering(false);
      setPaused(false);
      syncClock();
      refreshAudioTracks();
    };

    const onPause = () => {
      if (disposedRef.current) {
        return;
      }
      setPaused(true);
      syncClock();
      persistProgress();
    };

    const onWaiting = () => {
      if (!disposedRef.current && !recoveringRef.current) {
        setLoadingStatus(t('player.buffering'));
        setBuffering(true);
      }
    };

    const onEnded = () => {
      if (disposedRef.current) {
        return;
      }
      clearWatchdog();
      persistProgress();
      onExit();
    };

    const onError = () => {
      if (disposedRef.current) {
        return;
      }
      const err = player.error;
      handleFailureOrTimeout(err?.message);
    };

    player.addEventListener('loadstart', onLoadStart);
    player.addEventListener('durationchange', onDurationChange);
    player.addEventListener('progress', onProgress);
    player.addEventListener('loadedmetadata', onLoadedMetadata);
    player.addEventListener('loadeddata', onLoadedData);
    player.addEventListener('canplay', onCanPlay);
    player.addEventListener('playing', onPlaying);
    player.addEventListener('playbackstarted', onPlaying);
    player.addEventListener('pause', onPause);
    player.addEventListener('waiting', onWaiting);
    player.addEventListener('timeupdate', syncClock);
    player.addEventListener('ended', onEnded);
    player.addEventListener('error', onError);

    prevDeinitPromiseRef.current
      .catch(() => {})
      .then(() => {
        if (disposedRef.current) {
          return null;
        }
        return Promise.all([
          player.initialize(),
          warmTorrentServerStream(activeStream),
        ]);
      })
      .then((res) => {
        if (disposedRef.current || !res) {
          return;
        }
        initializedRef.current = true;
        try {
          player.audioTracks?.addEventListener('addtrack', refreshAudioTracks);
          player.audioTracks?.addEventListener('change', refreshAudioTracks);
        } catch {
          // AudioTrackList listener optional.
        }
        tryInitialAttach();
        if (playbackMode === 'mse-mkv') {
          scheduleWatchdog(MSE_INITIAL_WATCHDOG_MS);
        } else if (retryConfig) {
          scheduleWatchdog(DIRECT_RETRY_WATCHDOG_MS);
        } else {
          scheduleWatchdog(DIRECT_INITIAL_WATCHDOG_MS);
        }
      })
      .catch((err) => {
        if (!disposedRef.current) {
          clearWatchdog();
          setBuffering(false);
          setErrorMsg(
            err instanceof Error ? err.message : t('player.initError'),
          );
        }
      });

    const subtitleClock = setInterval(syncClock, 250);
    const saveClock = setInterval(persistProgress, 30000);
    resetOsdTimer();

    return () => {
      disposedRef.current = true;
      clearWatchdog();
      clearInterval(subtitleClock);
      clearInterval(saveClock);
      if (osdTimerRef.current) {
        clearTimeout(osdTimerRef.current);
      }
      mseControllerRef.current?.dispose();
      mseControllerRef.current = null;
      try {
        player.removeEventListener('loadstart', onLoadStart);
        player.removeEventListener('durationchange', onDurationChange);
        player.removeEventListener('progress', onProgress);
        player.removeEventListener('loadedmetadata', onLoadedMetadata);
        player.removeEventListener('loadeddata', onLoadedData);
        player.removeEventListener('canplay', onCanPlay);
        player.removeEventListener('playing', onPlaying);
        player.removeEventListener('playbackstarted', onPlaying);
        player.removeEventListener('pause', onPause);
        player.removeEventListener('waiting', onWaiting);
        player.removeEventListener('timeupdate', syncClock);
        player.removeEventListener('ended', onEnded);
        player.removeEventListener('error', onError);
        player.pause();
        if (surfaceHandleRef.current) {
          player.clearSurfaceHandle(surfaceHandleRef.current);
        }
      } catch {
        // Ignore cleanup errors.
      }
      prevDeinitPromiseRef.current = player.deinitialize().catch(() => {});
      playerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStream.id, activeStream.url, retryNonce, playbackMode, retryConfig]);

  // Pause & save when Fire TV app goes to background
  useEffect(() => {
    const sub = appStateManager.addAppStateListener('change', (nextState) => {
      if (nextState !== 'active') {
        persistProgress();
        try {
          playerRef.current?.pause();
        } catch {
          // Ignore.
        }
      }
    });
    return () => sub.remove();
  }, [appStateManager, persistProgress]);

  // Load external subtitles
  const loadSubtitleTrack = useCallback(async (sub: SubtitleItem | null) => {
    if (!sub) {
      setSelectedSubId(null);
      setSubCues([]);
      return;
    }
    setSelectedSubId(sub.id);
    try {
      const res = await fetch(sub.url);
      const text = await res.text();
      setSubCues(parseSubtitles(text));
    } catch {
      setSubCues([]);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setSubsLoading(true);
    fetchSubtitles(enabledAddons, meta.type, videoId, settings.preferredSubLang)
      .then((list) => {
        if (cancelled) {
          return;
        }
        setSubtitles(list);
        const best =
          list.find((item) =>
            matchesPreferredLang(item.lang, settings.preferredSubLang),
          ) || null;
        if (best) {
          loadSubtitleTrack(best);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setSubsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    enabledAddons,
    meta.type,
    videoId,
    settings.preferredSubLang,
    loadSubtitleTrack,
  ]);

  const onSurfaceViewCreated = useCallback(
    (surfaceHandle: string) => {
      surfaceHandleRef.current = surfaceHandle;
      tryInitialAttach();
    },
    [tryInitialAttach],
  );

  const onSurfaceViewDestroyed = useCallback((surfaceHandle: string) => {
    surfaceHandleRef.current = null;
    try {
      playerRef.current?.clearSurfaceHandle(surfaceHandle);
    } catch {
      // Ignore if already deinitialized.
    }
  }, []);

  const togglePlayPause = useCallback(() => {
    const player = playerRef.current;
    if (!player) {
      return;
    }
    if (player.paused) {
      userPausedRef.current = false;
      player.play().catch(() => {});
      setPaused(false);
    } else {
      userPausedRef.current = true;
      player.pause();
      setPaused(true);
    }
    resetOsdTimer();
  }, [resetOsdTimer]);

  const seekBy = useCallback(
    (deltaSec: number) => {
      const player = playerRef.current;
      if (!player) {
        return;
      }
      const maxDur = durationRef.current > 0 ? durationRef.current : Infinity;
      const target = Math.max(
        0,
        Math.min(maxDur, currentTimeRef.current + deltaSec),
      );
      try {
        if (playbackMode === 'mse-mkv' && mseControllerRef.current) {
          const handled = mseControllerRef.current.seekTo(target);
          if (!handled) {
            player.currentTime = target;
          }
        } else {
          player.currentTime = target;
        }
        currentTimeRef.current = target;
        setCurrentTime(target);
      } catch {
        // Ignore invalid seek.
      }
      resetOsdTimer();
    },
    [playbackMode, resetOsdTimer],
  );

  const selectAudioTrack = (track: AudioTrackItem) => {
    audioTracks.forEach((item) => {
      try {
        item.ref.enabled = item.id === track.id;
      } catch {
        // Ignore track errors.
      }
    });
    setAudioTracks((prev) =>
      prev.map((item) => ({...item, enabled: item.id === track.id})),
    );
    setActiveModal('none');
    resetOsdTimer();
  };

  const handlePlayerBack = useCallback((): boolean => {
    const now = Date.now();
    if (now - lastBackHandledAtRef.current < 300) {
      return true;
    }
    lastBackHandledAtRef.current = now;
    if (activeModal !== 'none') {
      setActiveModal('none');
      resetOsdTimer();
      return true;
    }
    handleExit();
    return true;
  }, [activeModal, resetOsdTimer, handleExit]);

  useEffect(() => {
    const sub = BackHandler.addEventListener(
      'hardwareBackPress',
      handlePlayerBack,
    );
    return () => sub.remove();
  }, [handlePlayerBack]);

  useTVEventHandler((evt: HWEvent) => {
    if (evt.eventKeyAction !== undefined && evt.eventKeyAction !== 0) {
      return;
    }
    const key = evt.eventType;

    if (key === 'back') {
      handlePlayerBack();
      return;
    }

    if (activeModal !== 'none') {
      return;
    }

    if (key === 'playpause' || key === 'pause') {
      togglePlayPause();
      return;
    }
    if (key === 'skip_backward') {
      seekBy(-30);
      return;
    }
    if (key === 'skip_forward') {
      seekBy(30);
      return;
    }

    if (!showOsd) {
      if (key === 'select') {
        togglePlayPause();
      } else if (key === 'left') {
        seekBy(-15);
      } else if (key === 'right') {
        seekBy(15);
      } else if (key === 'up' || key === 'down' || key === 'menu') {
        resetOsdTimer();
      }
    } else if (
      key === 'up' ||
      key === 'down' ||
      key === 'left' ||
      key === 'right' ||
      key === 'select'
    ) {
      resetOsdTimer();
    }
  });

  const activeSubtitleText = useMemo(
    () => getActiveSubtitleText(subCues, currentTime + subOffsetSec),
    [subCues, currentTime, subOffsetSec],
  );

  const subFontSize =
    settings.subtitleSize === 'small'
      ? fs(28)
      : settings.subtitleSize === 'large'
      ? fs(44)
      : fs(36);

  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <View style={styles.root}>
      <KeplerVideoSurfaceView
        scalingmode="fit"
        style={StyleSheet.absoluteFill}
        onSurfaceViewCreated={onSurfaceViewCreated}
        onSurfaceViewDestroyed={onSurfaceViewDestroyed}
      />

      {buffering && !errorMsg ? (
        <View style={styles.centerOverlay}>
          <ActivityIndicator size="large" color={COLORS.accent} />
          <Text style={styles.bufferingText}>{loadingStatus}</Text>
        </View>
      ) : null}

      {errorMsg ? (
        <View style={styles.errorOverlay}>
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>{tr('player.errorTitle')}</Text>
            <Text style={styles.errorDesc}>{errorMsg}</Text>
            <TVFocusGuideView autoFocus style={styles.errorActions}>
              {nextAlternativeStream ? (
                <FocusableButton
                  label={tr('player.tryNextStream')}
                  variant="primary"
                  pill
                  hasTVPreferredFocus
                  onPress={() => {
                    matroskaBlockSizeRef.current = undefined;
                    setPlaybackMode('direct');
                    setRetryConfig(null);
                    setActiveStream(nextAlternativeStream);
                  }}
                />
              ) : null}
              <FocusableButton
                label={tr('player.retry')}
                variant={nextAlternativeStream ? 'secondary' : 'primary'}
                pill
                hasTVPreferredFocus={!nextAlternativeStream}
                onPress={() => {
                  matroskaBlockSizeRef.current = undefined;
                  setPlaybackMode('direct');
                  setRetryConfig(null);
                  setRetryNonce((n) => n + 1);
                }}
              />
              <FocusableButton
                label={tr('player.backToStreams')}
                variant="ghost"
                pill
                onPress={handleExit}
              />
            </TVFocusGuideView>
          </View>
        </View>
      ) : null}

      {activeSubtitleText ? (
        <View
          style={[
            styles.subOverlay,
            showOsd ? styles.subOverlayRaised : undefined,
          ]}>
          <View style={styles.subBg}>
            <Text style={[styles.subText, {fontSize: subFontSize}]}>
              {activeSubtitleText}
            </Text>
          </View>
        </View>
      ) : null}

      {showOsd && activeModal === 'none' && !errorMsg ? (
        <View style={styles.osdContainer}>
          <View style={styles.osdTop}>
            <GradientScrim direction="top" color="#08070D" maxOpacity={0.9} />
            <View style={styles.osdTopContent}>
              <View style={styles.osdTitleCol}>
                <Text style={styles.osdTitle} numberOfLines={1}>
                  {meta.name}
                  {episode
                    ? ` · ${tr('cw.seasonEpisodeTag', {
                        season: episode.season,
                        episode: episode.episode,
                      })}`
                    : ''}
                </Text>
                <Text style={styles.osdStream} numberOfLines={1}>
                  {activeStream.addonName} · {activeStream.title}
                </Text>
              </View>
              {activeStream.resolution ? (
                <View style={styles.osdBadge}>
                  <Text style={styles.osdBadgeText}>
                    {activeStream.resolution}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          <View style={styles.osdBottom}>
            <GradientScrim
              direction="bottom"
              color="#08070D"
              maxOpacity={0.95}
            />
            <View style={styles.osdBottomContent}>
              <View style={styles.timeRow}>
                <Text style={styles.timeText}>{formatTime(currentTime)}</Text>
                <View style={styles.progressTrack}>
                  <View
                    style={[styles.progressFill, {width: `${progressPct}%`}]}
                  />
                </View>
                <Text style={styles.timeText}>{formatTime(duration)}</Text>
              </View>

              <TVFocusGuideView autoFocus style={styles.controlsRow}>
                <FocusableButton
                  label="-30s"
                  variant="ghost"
                  compact
                  pill
                  onPress={() => seekBy(-30)}
                />
                <FocusableButton
                  label="-10s"
                  variant="ghost"
                  compact
                  pill
                  onPress={() => seekBy(-10)}
                />
                <FocusableButton
                  label={paused ? tr('player.resume') : tr('player.pause')}
                  variant="primary"
                  pill
                  hasTVPreferredFocus
                  onPress={togglePlayPause}
                />
                <FocusableButton
                  label="+10s"
                  variant="ghost"
                  compact
                  pill
                  onPress={() => seekBy(10)}
                />
                <FocusableButton
                  label="+30s"
                  variant="ghost"
                  compact
                  pill
                  onPress={() => seekBy(30)}
                />
                <FocusableButton
                  label={tr('player.audioBtn', {count: audioTracks.length})}
                  variant="secondary"
                  compact
                  pill
                  onPress={() => {
                    refreshAudioTracks();
                    setActiveModal('audio');
                  }}
                />
                <FocusableButton
                  label={tr('player.subsBtn', {count: subtitles.length})}
                  variant="secondary"
                  compact
                  pill
                  onPress={() => setActiveModal('subs')}
                />
                {streams.length > 1 ? (
                  <FocusableButton
                    label={tr('player.streamsBtn', {count: streams.length})}
                    variant="secondary"
                    compact
                    pill
                    onPress={() => setActiveModal('streams')}
                  />
                ) : null}
                <FocusableButton
                  label={tr('player.exit')}
                  variant="danger"
                  compact
                  pill
                  onPress={handleExit}
                />
              </TVFocusGuideView>
            </View>
          </View>
        </View>
      ) : null}

      {activeModal === 'audio' ? (
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {tr('player.audioModalTitle')}
              </Text>
              <FocusableButton
                label={tr('player.close')}
                variant="ghost"
                compact
                pill
                hasTVPreferredFocus={audioTracks.length === 0}
                onPress={() => {
                  setActiveModal('none');
                  resetOsdTimer();
                }}
              />
            </View>

            {audioTracks.length === 0 ? (
              <Text style={styles.modalEmpty}>{tr('player.audioEmpty')}</Text>
            ) : (
              <FlatList
                data={audioTracks}
                keyExtractor={(item) => item.id}
                initialNumToRender={8}
                maxToRenderPerBatch={8}
                windowSize={5}
                updateCellsBatchingPeriod={50}
                removeClippedSubviews={false}
                renderItem={({item, index}) => {
                  const isFocused = focusedModalId === item.id;
                  return (
                    <Pressable
                      role="button"
                      aria-label={item.label}
                      accessibilityHint={tr('player.selectAudioHint')}
                      hasTVPreferredFocus={index === 0}
                      onPress={() => selectAudioTrack(item)}
                      onFocus={() => setFocusedModalId(item.id)}
                      onBlur={() =>
                        setFocusedModalId((cur) =>
                          cur === item.id ? null : cur,
                        )
                      }
                      style={[
                        styles.modalItem,
                        item.enabled && styles.modalItemActive,
                        isFocused && styles.modalItemFocused,
                      ]}>
                      <Text style={styles.modalItemTitle}>
                        {item.enabled ? '✓ ' : ''}
                        {item.label}
                      </Text>
                      <Text style={styles.modalItemSub}>
                        {item.language ? item.language.toUpperCase() : 'AUTO'}
                      </Text>
                    </Pressable>
                  );
                }}
              />
            )}
          </View>
        </View>
      ) : null}

      {activeModal === 'subs' ? (
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {tr('player.subsModalTitle')}
              </Text>
              <TVFocusGuideView autoFocus style={styles.subHeaderActions}>
                <FocusableButton
                  label={`Sync -0.5s (${subOffsetSec.toFixed(1)}s)`}
                  variant="ghost"
                  compact
                  pill
                  onPress={() => setSubOffsetSec((v) => v - 0.5)}
                />
                <FocusableButton
                  label="Sync +0.5s"
                  variant="ghost"
                  compact
                  pill
                  onPress={() => setSubOffsetSec((v) => v + 0.5)}
                />
                <FocusableButton
                  label={tr('player.disableSubs')}
                  variant="danger"
                  compact
                  pill
                  onPress={() => {
                    loadSubtitleTrack(null);
                    setActiveModal('none');
                    resetOsdTimer();
                  }}
                />
                <FocusableButton
                  label={tr('player.close')}
                  variant="secondary"
                  compact
                  pill
                  hasTVPreferredFocus={subtitles.length === 0}
                  onPress={() => {
                    setActiveModal('none');
                    resetOsdTimer();
                  }}
                />
              </TVFocusGuideView>
            </View>

            {subsLoading ? (
              <View style={styles.modalLoading}>
                <ActivityIndicator size="large" color={COLORS.accent} />
                <Text style={styles.modalEmpty}>
                  {tr('player.searchingSubs')}
                </Text>
              </View>
            ) : subtitles.length === 0 ? (
              <Text style={styles.modalEmpty}>{tr('player.subsEmpty')}</Text>
            ) : (
              <FlatList
                data={subtitles}
                keyExtractor={(item) => `${item.id}-${item.url}`}
                initialNumToRender={8}
                maxToRenderPerBatch={8}
                windowSize={5}
                updateCellsBatchingPeriod={50}
                removeClippedSubviews={false}
                renderItem={({item, index}) => {
                  const active = selectedSubId === item.id;
                  const isFocused = focusedModalId === item.url;
                  const langName = getLanguageName(item.lang, language);
                  return (
                    <Pressable
                      role="button"
                      aria-label={`${langName} ${item.label}`}
                      accessibilityHint={tr('player.loadSubHint')}
                      hasTVPreferredFocus={index === 0}
                      onPress={() => {
                        loadSubtitleTrack(item);
                        setActiveModal('none');
                        resetOsdTimer();
                      }}
                      onFocus={() => setFocusedModalId(item.url)}
                      onBlur={() =>
                        setFocusedModalId((cur) =>
                          cur === item.url ? null : cur,
                        )
                      }
                      style={[
                        styles.modalItem,
                        active && styles.modalItemActive,
                        isFocused && styles.modalItemFocused,
                      ]}>
                      <View style={styles.modalItemTextCol}>
                        <Text style={styles.modalItemTitle} numberOfLines={1}>
                          {active ? '✓ ' : ''}
                          {langName} · {item.label}
                        </Text>
                        <Text style={styles.modalItemSub}>
                          {item.addonName}
                        </Text>
                      </View>
                    </Pressable>
                  );
                }}
              />
            )}
          </View>
        </View>
      ) : null}

      {activeModal === 'streams' ? (
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {tr('player.streamsModalTitle')}
              </Text>
              <FocusableButton
                label={tr('player.close')}
                variant="secondary"
                compact
                pill
                onPress={() => {
                  setActiveModal('none');
                  resetOsdTimer();
                }}
              />
            </View>
            <FlatList
              data={streams}
              keyExtractor={(item) => item.id}
              initialNumToRender={8}
              maxToRenderPerBatch={8}
              windowSize={5}
              updateCellsBatchingPeriod={50}
              removeClippedSubviews={false}
              renderItem={({item, index}) => {
                const active = item.id === activeStream.id;
                const isFocused = focusedModalId === item.id;
                return (
                  <Pressable
                    role="button"
                    aria-label={`${item.addonName} ${item.title}`}
                    accessibilityHint={tr('player.switchStreamHint')}
                    hasTVPreferredFocus={active || index === 0}
                    onPress={() => {
                      matroskaBlockSizeRef.current = undefined;
                      setPlaybackMode('direct');
                      setRetryConfig(null);
                      setActiveStream(item);
                      setActiveModal('none');
                      resetOsdTimer();
                    }}
                    onFocus={() => setFocusedModalId(item.id)}
                    onBlur={() =>
                      setFocusedModalId((cur) =>
                        cur === item.id ? null : cur,
                      )
                    }
                    style={[
                      styles.modalItem,
                      active && styles.modalItemActive,
                      isFocused && styles.modalItemFocused,
                    ]}>
                    <View style={styles.modalItemTextCol}>
                      <Text style={styles.modalItemTitle} numberOfLines={1}>
                        {active ? '✓ ' : ''}
                        {item.resolution ? `[${item.resolution}] ` : ''}
                        {item.title}
                      </Text>
                      <Text style={styles.modalItemSub}>
                        {item.addonName}
                        {item.sizeLabel ? ` · ${item.sizeLabel}` : ''}
                      </Text>
                    </View>
                  </Pressable>
                );
              }}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  centerOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(8, 7, 13, 0.48)',
  },
  bufferingText: {
    color: COLORS.text,
    fontSize: fs(23),
    fontWeight: '600',
    marginTop: s(16),
  },
  errorOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(8, 7, 13, 0.9)',
    paddingHorizontal: s(120),
  },
  errorCard: {
    width: '100%',
    maxWidth: s(920),
    backgroundColor: COLORS.surface,
    borderRadius: s(22),
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    padding: s(40),
    alignItems: 'center',
  },
  errorTitle: {
    color: COLORS.danger,
    fontSize: fs(34),
    fontWeight: '800',
    marginBottom: s(12),
  },
  errorDesc: {
    color: COLORS.textSecondary,
    fontSize: fs(21),
    textAlign: 'center',
    lineHeight: fs(30),
  },
  errorActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(14),
    marginTop: s(28),
    justifyContent: 'center',
  },
  subOverlay: {
    position: 'absolute',
    left: s(100),
    right: s(100),
    bottom: s(56),
    alignItems: 'center',
  },
  subOverlayRaised: {
    bottom: s(230),
  },
  subBg: {
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    paddingHorizontal: s(22),
    paddingVertical: s(10),
    borderRadius: s(10),
  },
  subText: {
    color: '#FFFFFF',
    fontWeight: '700',
    textAlign: 'center',
    textShadowColor: '#000000',
    textShadowOffset: {width: 1, height: 1},
    textShadowRadius: 4,
  },
  osdContainer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
  },
  osdTop: {
    paddingHorizontal: s(56),
    paddingTop: s(34),
    paddingBottom: s(44),
  },
  osdTopContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: s(20),
  },
  osdTitleCol: {
    flex: 1,
  },
  osdTitle: {
    color: COLORS.text,
    fontSize: fs(34),
    fontWeight: '800',
  },
  osdStream: {
    color: COLORS.textSecondary,
    fontSize: fs(18),
    marginTop: s(4),
  },
  osdBadge: {
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accent,
    borderRadius: s(8),
    paddingHorizontal: s(14),
    paddingVertical: s(6),
  },
  osdBadgeText: {
    color: COLORS.text,
    fontSize: fs(17),
    fontWeight: '800',
  },
  osdBottom: {
    paddingHorizontal: s(56),
    paddingTop: s(56),
    paddingBottom: s(34),
  },
  osdBottomContent: {
    gap: s(18),
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(18),
  },
  timeText: {
    color: COLORS.text,
    fontSize: fs(19),
    fontWeight: '700',
    minWidth: s(82),
    textAlign: 'center',
  },
  progressTrack: {
    flex: 1,
    height: s(8),
    borderRadius: s(4),
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.accent,
  },
  controlsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: s(12),
    alignItems: 'center',
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(8, 7, 13, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: s(60),
  },
  modalCard: {
    width: '82%',
    maxHeight: '82%',
    backgroundColor: COLORS.surface,
    borderRadius: s(22),
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    padding: s(32),
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: s(20),
    gap: s(16),
    flexWrap: 'wrap',
  },
  modalTitle: {
    color: COLORS.text,
    fontSize: fs(28),
    fontWeight: '800',
  },
  subHeaderActions: {
    flexDirection: 'row',
    gap: s(10),
    flexWrap: 'wrap',
  },
  modalLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: s(14),
    paddingVertical: s(28),
  },
  modalEmpty: {
    color: COLORS.textSecondary,
    fontSize: fs(20),
    paddingVertical: s(20),
  },
  modalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.bg,
    borderRadius: s(12),
    borderWidth: s(2.5),
    borderColor: COLORS.border,
    paddingHorizontal: s(22),
    paddingVertical: s(15),
    marginBottom: s(10),
  },
  modalItemActive: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accentSoft,
  },
  modalItemFocused: {
    borderColor: COLORS.focusBorder,
    backgroundColor: COLORS.surfaceFocused,
  },
  modalItemTextCol: {
    flex: 1,
  },
  modalItemTitle: {
    color: COLORS.text,
    fontSize: fs(20),
    fontWeight: '700',
  },
  modalItemSub: {
    color: COLORS.textSecondary,
    fontSize: fs(16),
    marginTop: s(2),
  },
});
