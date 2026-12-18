import {
  MediaSource,
  SourceBuffer,
  VideoPlayer,
} from '@amazon-devices/react-native-w3cmedia';
import {
  EBML_ID_CLUSTER,
  fetchByteRangeXhr,
  findCueForTime,
  inspectAndPrepareMkvStream,
  MkvCuePoint,
  PreparedMkvStream,
  readEbmlElementHeader,
} from './mkvStripper';

const CHUNK_SIZE = 1024 * 1024;
const TARGET_BUFFER_AHEAD_SEC = 20;
const EVICT_BEHIND_SEC = 30;
const EVICT_TRIGGER_BEHIND_SEC = 45;
const PUMP_IDLE_POLL_MS = 400;

export interface MkvMseController {
  seekTo: (targetSec: number) => boolean;
  dispose: () => void;
}

function toExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength &&
    bytes.buffer instanceof ArrayBuffer
  ) {
    return bytes.buffer;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

function isTimeBuffered(sb: SourceBuffer, timeSec: number): boolean {
  try {
    const ranges = sb.buffered;
    for (let i = 0; i < ranges.length; i++) {
      if (timeSec >= ranges.start(i) && timeSec <= ranges.end(i)) {
        return true;
      }
    }
  } catch {
    // Ignore buffered range errors.
  }
  return false;
}

function getBufferedAheadSec(sb: SourceBuffer, currentTime: number): number {
  try {
    const ranges = sb.buffered;
    for (let i = 0; i < ranges.length; i++) {
      const start = ranges.start(i);
      const end = ranges.end(i);
      if (currentTime >= start - 0.5 && currentTime <= end + 0.5) {
        return Math.max(0, end - currentTime);
      }
    }
  } catch {
    // Ignore buffered range errors.
  }
  return 0;
}

function getBufferedSpan(
  sb: SourceBuffer,
): {start: number; end: number} | null {
  try {
    const ranges = sb.buffered;
    if (ranges.length === 0) {
      return null;
    }
    return {
      start: ranges.start(0),
      end: ranges.end(ranges.length - 1),
    };
  } catch {
    return null;
  }
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') {
    return false;
  }
  const name = (err as {name?: string}).name || '';
  const message = (err as {message?: string}).message || '';
  return (
    name === 'QuotaExceededError' ||
    message.toLowerCase().includes('quota')
  );
}

export async function attachStrippedMkvMse(params: {
  player: VideoPlayer;
  url: string;
  headers?: Record<string, string>;
  startOffsetSec?: number;
  onStatus?: (status: string) => void;
  onError: (reason: string) => void;
}): Promise<MkvMseController> {
  const {player, url, headers, startOffsetSec = 0, onStatus, onError} = params;

  const masterAbort = new AbortController();
  let disposed = false;
  let activeFetchAbort: AbortController | null = null;
  let sleepTimer: ReturnType<typeof setTimeout> | null = null;
  let sleepResolver: (() => void) | null = null;
  let seekEpoch = 0;
  let activeSourceBuffer: SourceBuffer | null = null;
  let activeMediaSource: MediaSource | null = null;
  let cuePoints: MkvCuePoint[] = [];
  let streamMeta: PreparedMkvStream | null = null;

  let cursor = 0;
  let remainingClusterBytes = 0;
  let pendingSeekTimeSec: number | null = null;
  let eofSignalled = false;

  const wakePump = () => {
    if (sleepTimer) {
      clearTimeout(sleepTimer);
      sleepTimer = null;
    }
    if (sleepResolver) {
      const resolve = sleepResolver;
      sleepResolver = null;
      resolve();
    }
  };

  const sleep = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      if (disposed) {
        resolve();
        return;
      }
      sleepResolver = resolve;
      sleepTimer = setTimeout(() => {
        sleepTimer = null;
        sleepResolver = null;
        resolve();
      }, ms);
    });

  const dispose = () => {
    if (disposed) {
      return;
    }
    disposed = true;
    seekEpoch += 1;
    try {
      masterAbort.abort();
    } catch {
      // Ignore abort errors.
    }
    try {
      activeFetchAbort?.abort();
    } catch {
      // Ignore abort errors.
    }
    activeFetchAbort = null;
    wakePump();
  };

  const waitForUpdateEnd = (sb: SourceBuffer): Promise<void> =>
    new Promise((resolve, reject) => {
      if (disposed) {
        reject(new Error('Reproducción cancelada.'));
        return;
      }
      if (!sb.updating) {
        resolve();
        return;
      }
      const onEnd = () => {
        cleanup();
        resolve();
      };
      const onErr = () => {
        cleanup();
        reject(new Error('Error escribiendo datos en el búfer MSE.'));
      };
      const cleanup = () => {
        sb.removeEventListener('updateend', onEnd);
        sb.removeEventListener('error', onErr);
        sb.removeEventListener('abort', onEnd);
      };
      sb.addEventListener('updateend', onEnd);
      sb.addEventListener('error', onErr);
      sb.addEventListener('abort', onEnd);
    });

  const removeRangeAndWait = async (
    sb: SourceBuffer,
    start: number,
    end: number,
  ): Promise<void> => {
    if (disposed || end <= start) {
      return;
    }
    await waitForUpdateEnd(sb);
    if (disposed) {
      return;
    }
    sb.remove(start, end);
    await waitForUpdateEnd(sb);
  };

  const appendAndWait = async (
    sb: SourceBuffer,
    bytes: Uint8Array,
  ): Promise<void> => {
    if (disposed || bytes.byteLength === 0) {
      return;
    }
    await waitForUpdateEnd(sb);
    if (disposed) {
      return;
    }
    const buf = toExactArrayBuffer(bytes);
    try {
      sb.appendBuffer(buf);
      await waitForUpdateEnd(sb);
    } catch (err) {
      if (!isQuotaError(err) || disposed) {
        throw err;
      }
      const ct = Number.isFinite(player.currentTime) ? player.currentTime : 0;
      const span = getBufferedSpan(sb);
      if (span && ct - span.start > 10) {
        await removeRangeAndWait(sb, span.start, Math.max(span.start + 1, ct - 10));
      } else if (span && span.end - span.start > 10) {
        await removeRangeAndWait(
          sb,
          span.start,
          span.start + (span.end - span.start) / 2,
        );
      } else {
        throw err;
      }
      if (disposed) {
        return;
      }
      await waitForUpdateEnd(sb);
      sb.appendBuffer(buf);
      await waitForUpdateEnd(sb);
    }
  };

  const waitForSourceOpen = (ms: MediaSource): Promise<void> =>
    new Promise((resolve, reject) => {
      let opened = false;
      const finish = () => {
        if (opened) {
          return;
        }
        opened = true;
        ms.removeEventListener('sourceopen', finish);
        resolve();
      };
      ms.addEventListener('sourceopen', finish);
      try {
        player.srcObject = ms;
      } catch (err) {
        ms.removeEventListener('sourceopen', finish);
        reject(
          err instanceof Error
            ? err
            : new Error('No se pudo vincular MediaSource al reproductor.'),
        );
        return;
      }
      if (ms.readyState === 'open') {
        finish();
      }
    });

  const maybeEvictBehind = async (sb: SourceBuffer): Promise<void> => {
    const ct = player.currentTime;
    if (!Number.isFinite(ct) || ct <= EVICT_TRIGGER_BEHIND_SEC) {
      return;
    }
    const span = getBufferedSpan(sb);
    if (!span) {
      return;
    }
    if (ct - span.start > EVICT_TRIGGER_BEHIND_SEC) {
      const targetEnd = Math.max(span.start, ct - EVICT_BEHIND_SEC);
      if (targetEnd > span.start + 1) {
        try {
          await removeRangeAndWait(sb, span.start, targetEnd);
        } catch {
          // Non-fatal eviction failure.
        }
      }
    }
  };

  const runPumpLoop = async (
    ms: MediaSource,
    sb: SourceBuffer,
    prepared: PreparedMkvStream,
  ): Promise<void> => {
    while (!disposed) {
      const localEpoch = seekEpoch;

      if (eofSignalled || cursor >= prepared.fileSize) {
        if (!eofSignalled && ms.readyState === 'open') {
          try {
            await waitForUpdateEnd(sb);
            if (!disposed && localEpoch === seekEpoch && ms.readyState === 'open') {
              ms.endOfStream();
              eofSignalled = true;
            }
          } catch {
            eofSignalled = true;
          }
        }
        await sleep(PUMP_IDLE_POLL_MS);
        continue;
      }

      const ct = Number.isFinite(player.currentTime) ? player.currentTime : 0;
      const ahead = getBufferedAheadSec(sb, ct);
      if (ahead >= TARGET_BUFFER_AHEAD_SEC && pendingSeekTimeSec === null) {
        await maybeEvictBehind(sb);
        await sleep(PUMP_IDLE_POLL_MS);
        continue;
      }

      await maybeEvictBehind(sb);
      if (disposed || localEpoch !== seekEpoch) {
        continue;
      }

      const requestStart = cursor;
      const requestBytes =
        remainingClusterBytes > 0
          ? Math.min(CHUNK_SIZE, remainingClusterBytes)
          : CHUNK_SIZE;
      const requestEnd = Math.min(
        prepared.fileSize - 1,
        requestStart + requestBytes - 1,
      );
      if (requestEnd < requestStart) {
        cursor = prepared.fileSize;
        continue;
      }

      const chunkAbort = new AbortController();
      activeFetchAbort = chunkAbort;
      const onMasterAbort = () => chunkAbort.abort();
      masterAbort.signal.addEventListener('abort', onMasterAbort);

      let chunk: Uint8Array;
      try {
        const res = await fetchByteRangeXhr(
          prepared.finalUrl,
          requestStart,
          requestEnd,
          headers,
          chunkAbort.signal,
        );
        chunk = res.data;
      } catch (err) {
        if (disposed || localEpoch !== seekEpoch) {
          continue;
        }
        throw err;
      } finally {
        masterAbort.signal.removeEventListener('abort', onMasterAbort);
        if (activeFetchAbort === chunkAbort) {
          activeFetchAbort = null;
        }
      }

      if (disposed || localEpoch !== seekEpoch) {
        continue;
      }
      if (chunk.byteLength === 0) {
        cursor = prepared.fileSize;
        continue;
      }

      if (remainingClusterBytes > 0) {
        const take = Math.min(chunk.byteLength, remainingClusterBytes);
        await appendAndWait(sb, chunk.subarray(0, take));
        if (disposed || localEpoch !== seekEpoch) {
          continue;
        }
        cursor += take;
        remainingClusterBytes -= take;
        if (pendingSeekTimeSec !== null) {
          try {
            player.currentTime = pendingSeekTimeSec;
          } catch {
            // Ignore seek before metadata ready.
          }
          pendingSeekTimeSec = null;
        }
        continue;
      }

      let pos = 0;
      while (pos < chunk.byteLength && !disposed && localEpoch === seekEpoch) {
        if (chunk.byteLength - pos < 12) {
          break;
        }
        const hdr = readEbmlElementHeader(chunk, pos);
        if (!hdr) {
          throw new Error('Estructura Matroska inválida al leer clusters.');
        }

        if (hdr.id === EBML_ID_CLUSTER) {
          if (hdr.unknownSize) {
            const rest = chunk.subarray(pos);
            await appendAndWait(sb, rest);
            if (disposed || localEpoch !== seekEpoch) {
              break;
            }
            pos += rest.byteLength;
            cursor += rest.byteLength;
            remainingClusterBytes = Math.max(0, prepared.fileSize - cursor);
          } else {
            const totalElSize = hdr.headerLength + hdr.dataSize;
            const avail = chunk.byteLength - pos;
            const take = Math.min(avail, totalElSize);
            await appendAndWait(sb, chunk.subarray(pos, pos + take));
            if (disposed || localEpoch !== seekEpoch) {
              break;
            }
            pos += take;
            cursor += take;
            remainingClusterBytes = totalElSize - take;
          }
          if (pendingSeekTimeSec !== null) {
            try {
              player.currentTime = pendingSeekTimeSec;
            } catch {
              // Ignore seek before metadata ready.
            }
            pendingSeekTimeSec = null;
          }
        } else {
          if (hdr.unknownSize) {
            cursor = prepared.fileSize;
            break;
          }
          const totalElSize = hdr.headerLength + hdr.dataSize;
          const remainingInChunk = chunk.byteLength - pos;
          cursor += totalElSize;
          if (totalElSize <= remainingInChunk) {
            pos += totalElSize;
          } else {
            // Jump past oversized non-cluster element (e.g. trailing Attachments/Tags) without downloading it.
            break;
          }
        }
      }
    }
  };

  try {
    const prepared = await inspectAndPrepareMkvStream(url, {
      headers,
      fetcher: fetchByteRangeXhr,
      signal: masterAbort.signal,
      onStatus,
    });
    if (disposed) {
      return {seekTo: () => false, dispose};
    }

    streamMeta = prepared;
    cuePoints = prepared.cuePoints;

    onStatus?.('Abriendo flujo MSE sin adjuntos...');
    const mediaSource = new MediaSource();
    activeMediaSource = mediaSource;
    await waitForSourceOpen(mediaSource);
    if (disposed) {
      return {seekTo: () => false, dispose};
    }

    let chosenSb: SourceBuffer | null = null;
    for (const mime of prepared.mimeCandidates) {
      try {
        if (!MediaSource.isTypeSupported(mime, true)) {
          continue;
        }
        chosenSb = mediaSource.addSourceBuffer(mime);
        break;
      } catch {
        chosenSb = null;
      }
    }

    if (!chosenSb) {
      throw new Error('Vega OS no soporta MSE Matroska para este códec.');
    }

    activeSourceBuffer = chosenSb;

    if (
      prepared.durationSec !== null &&
      Number.isFinite(prepared.durationSec) &&
      prepared.durationSec > 0
    ) {
      try {
        mediaSource.duration = prepared.durationSec;
      } catch {
        // Ignore duration assignment errors.
      }
    }

    await appendAndWait(chosenSb, prepared.initSegment);
    if (disposed) {
      return {seekTo: () => false, dispose};
    }

    if (startOffsetSec > 10) {
      const startCue = findCueForTime(cuePoints, startOffsetSec);
      if (startCue) {
        cursor = startCue.byteOffset;
        pendingSeekTimeSec = startCue.timeSec;
      } else {
        cursor = prepared.firstClusterOffset;
      }
    } else {
      cursor = prepared.firstClusterOffset;
    }

    runPumpLoop(mediaSource, chosenSb, prepared).catch((err) => {
      if (!disposed) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Error transmitiendo segmentos MKV.';
        dispose();
        onError(msg);
      }
    });
  } catch (err) {
    dispose();
    throw err;
  }

  const seekTo = (targetSec: number): boolean => {
    if (disposed || !activeSourceBuffer || !activeMediaSource || !streamMeta) {
      return false;
    }
    const clamped = Math.max(0, targetSec);
    if (isTimeBuffered(activeSourceBuffer, clamped)) {
      try {
        player.currentTime = clamped;
        return true;
      } catch {
        return false;
      }
    }

    const cue = findCueForTime(cuePoints, clamped);
    if (!cue) {
      return false;
    }

    seekEpoch += 1;
    try {
      activeFetchAbort?.abort();
    } catch {
      // Ignore abort errors.
    }
    activeFetchAbort = null;
    eofSignalled = false;
    cursor = cue.byteOffset;
    remainingClusterBytes = 0;
    pendingSeekTimeSec = cue.timeSec;

    const sb = activeSourceBuffer;
    const ms = activeMediaSource;

    Promise.resolve()
      .then(async () => {
        if (disposed) {
          return;
        }
        if (ms.readyState === 'open') {
          try {
            sb.abort();
          } catch {
            // Ignore abort errors.
          }
        }
        const span = getBufferedSpan(sb);
        if (span && span.end > span.start) {
          try {
            const maxEnd =
              Number.isFinite(ms.duration) && ms.duration > 0
                ? Math.min(span.end, ms.duration)
                : span.end;
            if (maxEnd > span.start) {
              await removeRangeAndWait(sb, span.start, maxEnd);
            }
          } catch {
            // Ignore clear errors.
          }
        }
        if (!disposed) {
          try {
            player.currentTime = cue.timeSec;
          } catch {
            // Will retry after next cluster append.
          }
          wakePump();
        }
      })
      .catch(() => {
        if (!disposed) {
          wakePump();
        }
      });

    return true;
  };

  return {seekTo, dispose};
}
