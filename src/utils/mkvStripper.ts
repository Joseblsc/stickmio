import {AbortSignalLike} from '../api/stremioApi';

export const EBML_ID_HEADER = 0x1a45dfa3;
export const EBML_ID_SEGMENT = 0x18538067;
export const EBML_ID_SEEK_HEAD = 0x114d9b74;
export const EBML_ID_INFO = 0x1549a966;
export const EBML_ID_TRACKS = 0x1654ae6b;
export const EBML_ID_CHAPTERS = 0x1043a770;
export const EBML_ID_CLUSTER = 0x1f43b675;
export const EBML_ID_CUES = 0x1c53bb6b;
export const EBML_ID_ATTACHMENTS = 0x1941a469;
export const EBML_ID_TAGS = 0x1254c367;
export const EBML_ID_VOID = 0xec;
export const EBML_ID_CRC32 = 0xbf;

const EBML_ID_SEEK = 0x4dbb;
const EBML_ID_SEEK_ID = 0x53ab;
const EBML_ID_SEEK_POSITION = 0x53ac;
const EBML_ID_TIMESTAMP_SCALE = 0x2ad7b1;
const EBML_ID_DURATION = 0x4489;
const EBML_ID_TRACK_ENTRY = 0xae;
const EBML_ID_TRACK_TYPE = 0x83;
const EBML_ID_CODEC_ID = 0x86;
const EBML_ID_CUE_POINT = 0xbb;
const EBML_ID_CUE_TIME = 0xb3;
const EBML_ID_CUE_TRACK_POSITIONS = 0xb7;
const EBML_ID_CUE_CLUSTER_POSITION = 0xf1;

const WINDOW_SIZE = 64 * 1024;
const MAX_SEEKHEAD_BYTES = 256 * 1024;
const MAX_INFO_TRACKS_BYTES = 4 * 1024 * 1024;
const MAX_CUES_BYTES = 2 * 1024 * 1024;
const MAX_HEADER_ELEMENTS = 128;

// 12-byte Segment header with unknown size (0x01FFFFFFFFFFFFFF)
const UNKNOWN_SEGMENT_HEADER = new Uint8Array([
  0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
]);
const VINT_BIT_MASKS = [0x80, 0x40, 0x20, 0x10, 0x08, 0x04, 0x02, 0x01];

function hasBitMask(byte: number, mask: number): boolean {
  return Math.floor(byte / mask) % 2 === 1;
}

export interface MatroskaLargeBlockMatch {
  matched: boolean;
  blockSizeBytes?: number;
}

export interface EbmlElementHeader {
  id: number;
  dataSize: number;
  headerLength: number;
  unknownSize: boolean;
}

export interface MkvCuePoint {
  timeSec: number;
  byteOffset: number;
}

export interface ByteRangeResult {
  data: Uint8Array;
  totalSize: number | null;
  finalUrl: string;
}

export type ByteRangeFetcher = (
  url: string,
  start: number,
  endInclusive: number,
  headers?: Record<string, string>,
  signal?: AbortSignalLike,
) => Promise<ByteRangeResult>;

export interface PreparedMkvStream {
  finalUrl: string;
  fileSize: number;
  segmentDataStart: number;
  firstClusterOffset: number;
  initSegment: Uint8Array;
  durationSec: number | null;
  timestampScale: number;
  mimeCandidates: string[];
  cuePoints: MkvCuePoint[];
  skippedBytes: number;
  maxSkippedBlockSize: number;
}

export function parseMatroskaLargeBlockError(
  message?: string,
): MatroskaLargeBlockMatch {
  if (!message) {
    return {matched: false};
  }
  const hasCheck = /gst_matroska_demux_check_read_size/i.test(message);
  const sizeMatch = message.match(/reading large block of size\s+(\d+)/i);
  if (!hasCheck && !sizeMatch) {
    return {matched: false};
  }
  const parsed = sizeMatch ? Number(sizeMatch[1]) : NaN;
  return {
    matched: true,
    blockSizeBytes: Number.isFinite(parsed) && parsed > 0 ? parsed : undefined,
  };
}

export function formatMatroskaLargeBlockError(
  blockSizeBytes?: number,
  fallbackReason?: string,
): string {
  const sizeText =
    typeof blockSizeBytes === 'number' &&
    Number.isFinite(blockSizeBytes) &&
    blockSizeBytes > 0
      ? ` (${(blockSizeBytes / (1024 * 1024)).toFixed(1)} MB)`
      : '';
  const base =
    `Este archivo MKV contiene un bloque interno demasiado grande${sizeText} ` +
    '(normalmente fuentes o adjuntos incrustados) que supera el límite de 15 MB del demuxer Matroska de Vega OS.';
  if (fallbackReason) {
    return `${base} La recuperación automática no pudo reproducirlo (${fallbackReason}). Prueba otro stream.`;
  }
  return `${base} Prueba otro stream.`;
}

export function readEbmlId(
  buf: Uint8Array,
  offset: number,
): {id: number; length: number} | null {
  if (offset < 0 || offset >= buf.length) {
    return null;
  }
  const first = buf[offset];
  if (first === 0) {
    return null;
  }
  let length = 0;
  for (let i = 0; i < 4; i++) {
    if (hasBitMask(first, VINT_BIT_MASKS[i])) {
      length = i + 1;
      break;
    }
  }
  if (length === 0 || offset + length > buf.length) {
    return null;
  }
  let id = 0;
  for (let i = 0; i < length; i++) {
    id = id * 256 + buf[offset + i];
  }
  return {id, length};
}

export function readEbmlSize(
  buf: Uint8Array,
  offset: number,
): {size: number; length: number; unknown: boolean} | null {
  if (offset < 0 || offset >= buf.length) {
    return null;
  }
  const first = buf[offset];
  if (first === 0) {
    return null;
  }
  let length = 0;
  let mask = 0;
  for (let i = 0; i < 8; i++) {
    const bit = VINT_BIT_MASKS[i];
    if (hasBitMask(first, bit)) {
      length = i + 1;
      mask = bit;
      break;
    }
  }
  if (length === 0 || offset + length > buf.length) {
    return null;
  }
  const firstMasked = first % mask;
  let size = firstMasked;
  let unknown = firstMasked === mask - 1;
  for (let i = 1; i < length; i++) {
    const b = buf[offset + i];
    if (b !== 0xff) {
      unknown = false;
    }
    size = size * 256 + b;
  }
  return {size, length, unknown};
}

export function readEbmlElementHeader(
  buf: Uint8Array,
  offset: number,
): EbmlElementHeader | null {
  const idRes = readEbmlId(buf, offset);
  if (!idRes) {
    return null;
  }
  const sizeRes = readEbmlSize(buf, offset + idRes.length);
  if (!sizeRes) {
    return null;
  }
  return {
    id: idRes.id,
    dataSize: sizeRes.size,
    headerLength: idRes.length + sizeRes.length,
    unknownSize: sizeRes.unknown,
  };
}

function readUnsignedInt(buf: Uint8Array, offset: number, length: number): number {
  let val = 0;
  const end = Math.min(buf.length, offset + length);
  for (let i = offset; i < end; i++) {
    val = val * 256 + buf[i];
  }
  return val;
}

function readFloat(buf: Uint8Array, offset: number, length: number): number {
  if (offset + length > buf.length) {
    return NaN;
  }
  const view = new DataView(buf.buffer, buf.byteOffset + offset, length);
  if (length === 4) {
    return view.getFloat32(0, false);
  }
  if (length === 8) {
    return view.getFloat64(0, false);
  }
  return NaN;
}

function readAscii(buf: Uint8Array, offset: number, length: number): string {
  const end = Math.min(buf.length, offset + length);
  let out = '';
  for (let i = offset; i < end; i++) {
    const code = buf[i];
    if (code === 0) {
      break;
    }
    out += String.fromCharCode(code);
  }
  return out;
}

function iterateEbmlChildren(
  buf: Uint8Array,
  start: number,
  end: number,
  visitor: (id: number, dataStart: number, dataEnd: number) => void,
): void {
  let pos = start;
  const limit = Math.min(end, buf.length);
  while (pos < limit) {
    const hdr = readEbmlElementHeader(buf, pos);
    if (!hdr || hdr.unknownSize) {
      break;
    }
    const dataStart = pos + hdr.headerLength;
    const dataEnd = dataStart + hdr.dataSize;
    if (dataEnd > limit) {
      break;
    }
    visitor(hdr.id, dataStart, dataEnd);
    pos = dataEnd;
  }
}

export function parseMkvInfoDuration(infoElement: Uint8Array): {
  timestampScale: number;
  durationSec: number | null;
} {
  let timestampScale = 1_000_000;
  let rawDuration: number | null = null;
  const hdr = readEbmlElementHeader(infoElement, 0);
  if (!hdr || hdr.id !== EBML_ID_INFO) {
    return {timestampScale, durationSec: null};
  }
  const end = Math.min(infoElement.length, hdr.headerLength + hdr.dataSize);
  iterateEbmlChildren(infoElement, hdr.headerLength, end, (id, dStart, dEnd) => {
    const len = dEnd - dStart;
    if (id === EBML_ID_TIMESTAMP_SCALE && len > 0 && len <= 8) {
      const scale = readUnsignedInt(infoElement, dStart, len);
      if (scale > 0) {
        timestampScale = scale;
      }
    } else if (id === EBML_ID_DURATION && (len === 4 || len === 8)) {
      const dur = readFloat(infoElement, dStart, len);
      if (Number.isFinite(dur) && dur > 0) {
        rawDuration = dur;
      }
    }
  });
  const durationSec =
    rawDuration !== null ? (rawDuration * timestampScale) / 1e9 : null;
  return {
    timestampScale,
    durationSec:
      durationSec !== null && Number.isFinite(durationSec) && durationSec > 0
        ? durationSec
        : null,
  };
}

export function parseMkvSeekHead(
  seekHeadElement: Uint8Array,
  segmentDataStart: number,
): {cuesOffset?: number; infoOffset?: number; tracksOffset?: number} {
  const result: {cuesOffset?: number; infoOffset?: number; tracksOffset?: number} =
    {};
  const hdr = readEbmlElementHeader(seekHeadElement, 0);
  if (!hdr || hdr.id !== EBML_ID_SEEK_HEAD) {
    return result;
  }
  const end = Math.min(seekHeadElement.length, hdr.headerLength + hdr.dataSize);
  iterateEbmlChildren(seekHeadElement, hdr.headerLength, end, (id, sStart, sEnd) => {
    if (id !== EBML_ID_SEEK) {
      return;
    }
    let seekId: number | null = null;
    let seekPos: number | null = null;
    iterateEbmlChildren(seekHeadElement, sStart, sEnd, (cid, cStart, cEnd) => {
      const len = cEnd - cStart;
      if (cid === EBML_ID_SEEK_ID && len > 0 && len <= 4) {
        seekId = readUnsignedInt(seekHeadElement, cStart, len);
      } else if (cid === EBML_ID_SEEK_POSITION && len > 0 && len <= 8) {
        seekPos = readUnsignedInt(seekHeadElement, cStart, len);
      }
    });
    if (seekId === null || seekPos === null) {
      return;
    }
    const absOffset = segmentDataStart + seekPos;
    if (seekId === EBML_ID_CUES && result.cuesOffset === undefined) {
      result.cuesOffset = absOffset;
    } else if (seekId === EBML_ID_INFO && result.infoOffset === undefined) {
      result.infoOffset = absOffset;
    } else if (seekId === EBML_ID_TRACKS && result.tracksOffset === undefined) {
      result.tracksOffset = absOffset;
    }
  });
  return result;
}

export function parseMkvCues(
  cuesElement: Uint8Array,
  segmentDataStart: number,
  timestampScale: number,
): MkvCuePoint[] {
  const hdr = readEbmlElementHeader(cuesElement, 0);
  if (!hdr || hdr.id !== EBML_ID_CUES) {
    return [];
  }
  const end = Math.min(cuesElement.length, hdr.headerLength + hdr.dataSize);
  const rawPoints: MkvCuePoint[] = [];

  iterateEbmlChildren(cuesElement, hdr.headerLength, end, (id, pStart, pEnd) => {
    if (id !== EBML_ID_CUE_POINT) {
      return;
    }
    let cueTime: number | null = null;
    let clusterPos: number | null = null;
    iterateEbmlChildren(cuesElement, pStart, pEnd, (cid, cStart, cEnd) => {
      const len = cEnd - cStart;
      if (cid === EBML_ID_CUE_TIME && len > 0 && len <= 8) {
        cueTime = readUnsignedInt(cuesElement, cStart, len);
      } else if (cid === EBML_ID_CUE_TRACK_POSITIONS && clusterPos === null) {
        iterateEbmlChildren(cuesElement, cStart, cEnd, (tid, tStart, tEnd) => {
          const tLen = tEnd - tStart;
          if (
            tid === EBML_ID_CUE_CLUSTER_POSITION &&
            tLen > 0 &&
            tLen <= 8 &&
            clusterPos === null
          ) {
            clusterPos = readUnsignedInt(cuesElement, tStart, tLen);
          }
        });
      }
    });
    if (cueTime !== null && clusterPos !== null) {
      const timeSec = (cueTime * timestampScale) / 1e9;
      if (Number.isFinite(timeSec) && timeSec >= 0) {
        rawPoints.push({
          timeSec,
          byteOffset: segmentDataStart + clusterPos,
        });
      }
    }
  });

  rawPoints.sort((a, b) => a.timeSec - b.timeSec);

  const seenOffsets = new Set<number>();
  const deduped: MkvCuePoint[] = [];
  for (const pt of rawPoints) {
    if (!seenOffsets.has(pt.byteOffset)) {
      seenOffsets.add(pt.byteOffset);
      deduped.push(pt);
    }
  }
  return deduped;
}

export function findCueForTime(
  cuePoints: MkvCuePoint[],
  targetSec: number,
): MkvCuePoint | null {
  if (cuePoints.length === 0) {
    return null;
  }
  if (targetSec <= cuePoints[0].timeSec) {
    return cuePoints[0];
  }
  let lo = 0;
  let hi = cuePoints.length - 1;
  let best = cuePoints[0];
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const item = cuePoints[mid];
    if (item.timeSec <= targetSec) {
      best = item;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

function mapVideoCodecId(codecId: string): string | null {
  const upper = codecId.toUpperCase();
  if (upper === 'V_MPEG4/ISO/AVC') {
    return 'avc1';
  }
  if (upper === 'V_MPEGH/ISO/HEVC') {
    return 'hev1';
  }
  if (upper === 'V_VP9') {
    return 'vp09';
  }
  if (upper === 'V_VP8') {
    return 'vp8';
  }
  if (upper === 'V_AV1') {
    return 'av01';
  }
  if (upper === 'V_MPEG2') {
    return 'mpeg2video';
  }
  if (upper === 'V_MPEG1') {
    return 'mpeg1video';
  }
  return null;
}

function mapAudioCodecId(codecId: string): string | null {
  const upper = codecId.toUpperCase();
  if (upper.startsWith('A_AAC')) {
    return 'mp4a.40.2';
  }
  if (upper === 'A_AC3') {
    return 'ac-3';
  }
  if (upper === 'A_EAC3') {
    return 'ec-3';
  }
  if (upper === 'A_FLAC') {
    return 'flac';
  }
  if (upper === 'A_MPEG/L3') {
    return 'mp3';
  }
  if (upper === 'A_MPEG/L2') {
    return 'mp2';
  }
  return null;
}

export function buildMatroskaMimeCandidates(tracksElement: Uint8Array): string[] {
  const hdr = readEbmlElementHeader(tracksElement, 0);
  let videoCodec: string | null = null;
  let audioCodec: string | null = null;

  if (hdr && hdr.id === EBML_ID_TRACKS) {
    const end = Math.min(tracksElement.length, hdr.headerLength + hdr.dataSize);
    iterateEbmlChildren(tracksElement, hdr.headerLength, end, (id, tStart, tEnd) => {
      if (id !== EBML_ID_TRACK_ENTRY) {
        return;
      }
      let trackType = 0;
      let codecId = '';
      iterateEbmlChildren(tracksElement, tStart, tEnd, (cid, cStart, cEnd) => {
        const len = cEnd - cStart;
        if (cid === EBML_ID_TRACK_TYPE && len > 0 && len <= 4) {
          trackType = readUnsignedInt(tracksElement, cStart, len);
        } else if (cid === EBML_ID_CODEC_ID && len > 0) {
          codecId = readAscii(tracksElement, cStart, len);
        }
      });
      if (trackType === 1 && !videoCodec && codecId) {
        videoCodec = mapVideoCodecId(codecId);
      } else if (trackType === 2 && !audioCodec && codecId) {
        audioCodec = mapAudioCodecId(codecId);
      }
    });
  }

  const candidates: string[] = [];
  const pushUnique = (mime: string) => {
    if (!candidates.includes(mime)) {
      candidates.push(mime);
    }
  };
  if (videoCodec && audioCodec) {
    pushUnique(`video/x-matroska; codecs="${videoCodec}, ${audioCodec}"`);
  }
  if (videoCodec) {
    pushUnique(`video/x-matroska; codecs="${videoCodec}"`);
  }
  pushUnique('video/x-matroska');
  return candidates;
}

export function buildCleanMkvInitSegment(
  ebmlHeaderBytes: Uint8Array,
  infoBytes: Uint8Array,
  tracksBytes: Uint8Array,
): Uint8Array {
  const totalLen =
    ebmlHeaderBytes.length +
    UNKNOWN_SEGMENT_HEADER.length +
    infoBytes.length +
    tracksBytes.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  out.set(ebmlHeaderBytes, pos);
  pos += ebmlHeaderBytes.length;
  out.set(UNKNOWN_SEGMENT_HEADER, pos);
  pos += UNKNOWN_SEGMENT_HEADER.length;
  out.set(infoBytes, pos);
  pos += infoBytes.length;
  out.set(tracksBytes, pos);
  return out;
}

interface RangeWindowReader {
  readBytes: (offset: number, length: number) => Promise<Uint8Array>;
  getFileSize: () => number | null;
  getFinalUrl: () => string;
}

function createRangeWindowReader(
  initialUrl: string,
  fetcher: ByteRangeFetcher,
  headers?: Record<string, string>,
  signal?: AbortSignalLike,
): RangeWindowReader {
  let activeUrl = initialUrl;
  let totalSize: number | null = null;
  let windowStart = -1;
  let windowBytes = new Uint8Array(0);

  const fetchSpan = async (
    start: number,
    minLen: number,
  ): Promise<Uint8Array> => {
    const requestLen = Math.max(WINDOW_SIZE, minLen);
    let endInclusive = start + requestLen - 1;
    if (totalSize !== null && totalSize > 0) {
      endInclusive = Math.min(endInclusive, totalSize - 1);
    }
    if (endInclusive < start) {
      return new Uint8Array(0);
    }
    const res = await fetcher(activeUrl, start, endInclusive, headers, signal);
    if (res.finalUrl) {
      activeUrl = res.finalUrl;
    }
    if (res.totalSize !== null && res.totalSize > 0) {
      totalSize = res.totalSize;
    }
    return res.data;
  };

  return {
    readBytes: async (offset: number, length: number): Promise<Uint8Array> => {
      if (length <= 0) {
        return new Uint8Array(0);
      }
      if (
        windowStart >= 0 &&
        offset >= windowStart &&
        offset + length <= windowStart + windowBytes.length
      ) {
        const relStart = offset - windowStart;
        return windowBytes.subarray(relStart, relStart + length);
      }
      const data = await fetchSpan(offset, length);
      windowStart = offset;
      windowBytes = data;
      const available = Math.min(length, data.length);
      return data.subarray(0, available);
    },
    getFileSize: () => totalSize,
    getFinalUrl: () => activeUrl,
  };
}

async function readFullElement(
  reader: RangeWindowReader,
  offset: number,
  maxBytes: number,
  expectedId?: number,
): Promise<{header: EbmlElementHeader; bytes: Uint8Array} | null> {
  const probe = await reader.readBytes(offset, 16);
  const hdr = readEbmlElementHeader(probe, 0);
  if (!hdr) {
    return null;
  }
  if (expectedId !== undefined && hdr.id !== expectedId) {
    return null;
  }
  if (hdr.unknownSize || hdr.dataSize > maxBytes) {
    return null;
  }
  const totalBytes = hdr.headerLength + hdr.dataSize;
  const full = await reader.readBytes(offset, totalBytes);
  if (full.length < totalBytes) {
    return null;
  }
  return {header: hdr, bytes: new Uint8Array(full)};
}

export async function inspectAndPrepareMkvStream(
  url: string,
  options: {
    headers?: Record<string, string>;
    fetcher: ByteRangeFetcher;
    signal?: AbortSignalLike;
    onStatus?: (status: string) => void;
  },
): Promise<PreparedMkvStream> {
  const reader = createRangeWindowReader(
    url,
    options.fetcher,
    options.headers,
    options.signal,
  );

  options.onStatus?.('Analizando cabecera MKV...');

  const headBytes = await reader.readBytes(0, 64);
  const ebmlHdr = readEbmlElementHeader(headBytes, 0);
  if (!ebmlHdr || ebmlHdr.id !== EBML_ID_HEADER || ebmlHdr.unknownSize) {
    throw new Error('El stream no tiene una cabecera EBML/MKV válida.');
  }
  if (ebmlHdr.dataSize > 64 * 1024) {
    throw new Error('Cabecera EBML demasiado grande.');
  }
  const ebmlTotal = ebmlHdr.headerLength + ebmlHdr.dataSize;
  const ebmlHeaderBytes = new Uint8Array(await reader.readBytes(0, ebmlTotal));
  if (ebmlHeaderBytes.length < ebmlTotal) {
    throw new Error('No se pudo leer la cabecera EBML completa.');
  }

  const segProbe = await reader.readBytes(ebmlTotal, 16);
  const segHdr = readEbmlElementHeader(segProbe, 0);
  if (!segHdr || segHdr.id !== EBML_ID_SEGMENT) {
    throw new Error('No se encontró el segmento Matroska principal.');
  }
  const segmentDataStart = ebmlTotal + segHdr.headerLength;

  let cursor = segmentDataStart;
  let infoBytes: Uint8Array | null = null;
  let tracksBytes: Uint8Array | null = null;
  let cuesOffset: number | undefined;
  let infoOffsetFromSeek: number | undefined;
  let tracksOffsetFromSeek: number | undefined;
  let firstClusterOffset: number | null = null;
  let skippedBytes = 0;
  let maxSkippedBlockSize = 0;

  const knownFileSize = () => reader.getFileSize();

  for (let iter = 0; iter < MAX_HEADER_ELEMENTS; iter++) {
    const fileSize = knownFileSize();
    if (fileSize !== null && cursor >= fileSize) {
      break;
    }
    const probe = await reader.readBytes(cursor, 16);
    if (probe.length < 2) {
      break;
    }
    const hdr = readEbmlElementHeader(probe, 0);
    if (!hdr) {
      break;
    }

    if (hdr.id === EBML_ID_CLUSTER) {
      firstClusterOffset = cursor;
      break;
    }

    if (hdr.unknownSize) {
      throw new Error(
        `Elemento Matroska 0x${hdr.id.toString(16)} con tamaño desconocido antes de los clusters.`,
      );
    }

    const totalLen = hdr.headerLength + hdr.dataSize;

    if (hdr.id === EBML_ID_INFO) {
      if (hdr.dataSize > MAX_INFO_TRACKS_BYTES) {
        throw new Error('Elemento Info Matroska demasiado grande.');
      }
      const bytes = await reader.readBytes(cursor, totalLen);
      infoBytes = new Uint8Array(bytes);
    } else if (hdr.id === EBML_ID_TRACKS) {
      if (hdr.dataSize > MAX_INFO_TRACKS_BYTES) {
        throw new Error('Elemento Tracks Matroska demasiado grande.');
      }
      const bytes = await reader.readBytes(cursor, totalLen);
      tracksBytes = new Uint8Array(bytes);
    } else if (hdr.id === EBML_ID_SEEK_HEAD) {
      if (hdr.dataSize <= MAX_SEEKHEAD_BYTES) {
        const bytes = await reader.readBytes(cursor, totalLen);
        const seekInfo = parseMkvSeekHead(bytes, segmentDataStart);
        if (seekInfo.cuesOffset !== undefined) {
          cuesOffset = seekInfo.cuesOffset;
        }
        if (seekInfo.infoOffset !== undefined) {
          infoOffsetFromSeek = seekInfo.infoOffset;
        }
        if (seekInfo.tracksOffset !== undefined) {
          tracksOffsetFromSeek = seekInfo.tracksOffset;
        }
      }
      skippedBytes += hdr.dataSize;
    } else {
      if (hdr.id === EBML_ID_CUES && cuesOffset === undefined) {
        cuesOffset = cursor;
      }
      skippedBytes += hdr.dataSize;
      if (hdr.dataSize > maxSkippedBlockSize) {
        maxSkippedBlockSize = hdr.dataSize;
      }
      if (hdr.dataSize > 1024 * 1024) {
        const mb = (hdr.dataSize / (1024 * 1024)).toFixed(1);
        options.onStatus?.(`Omitiendo bloque adjunto (${mb} MB)...`);
      }
    }

    cursor += totalLen;
  }

  if (!infoBytes && infoOffsetFromSeek !== undefined) {
    const infoRes = await readFullElement(
      reader,
      infoOffsetFromSeek,
      MAX_INFO_TRACKS_BYTES,
      EBML_ID_INFO,
    );
    if (infoRes) {
      infoBytes = infoRes.bytes;
    }
  }
  if (!tracksBytes && tracksOffsetFromSeek !== undefined) {
    const tracksRes = await readFullElement(
      reader,
      tracksOffsetFromSeek,
      MAX_INFO_TRACKS_BYTES,
      EBML_ID_TRACKS,
    );
    if (tracksRes) {
      tracksBytes = tracksRes.bytes;
    }
  }

  if (!infoBytes || !tracksBytes) {
    throw new Error('No se encontraron las pistas de vídeo/audio en el MKV.');
  }
  if (firstClusterOffset === null) {
    throw new Error('No se encontraron segmentos de vídeo (Clusters) en el MKV.');
  }

  const fileSize = knownFileSize();
  if (fileSize === null || fileSize <= firstClusterOffset) {
    throw new Error('El servidor no informó el tamaño total del archivo.');
  }

  const {timestampScale, durationSec} = parseMkvInfoDuration(infoBytes);
  const mimeCandidates = buildMatroskaMimeCandidates(tracksBytes);
  const initSegment = buildCleanMkvInitSegment(
    ebmlHeaderBytes,
    infoBytes,
    tracksBytes,
  );

  let cuePoints: MkvCuePoint[] = [];
  if (cuesOffset !== undefined) {
    try {
      const cuesRes = await readFullElement(
        reader,
        cuesOffset,
        MAX_CUES_BYTES,
        EBML_ID_CUES,
      );
      if (cuesRes) {
        cuePoints = parseMkvCues(
          cuesRes.bytes,
          segmentDataStart,
          timestampScale,
        );
      }
    } catch {
      cuePoints = [];
    }
  }

  return {
    finalUrl: reader.getFinalUrl(),
    fileSize,
    segmentDataStart,
    firstClusterOffset,
    initSegment,
    durationSec,
    timestampScale,
    mimeCandidates,
    cuePoints,
    skippedBytes,
    maxSkippedBlockSize,
  };
}

interface XhrLike {
  responseType: string;
  status: number;
  readyState: number;
  response: unknown;
  responseURL?: string;
  onreadystatechange: (() => void) | null;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  onabort: (() => void) | null;
  open: (method: string, url: string, async: boolean) => void;
  setRequestHeader: (name: string, value: string) => void;
  getResponseHeader: (name: string) => string | null;
  send: () => void;
  abort: () => void;
}

function parseContentRangeTotal(header: string | null): number | null {
  if (!header) {
    return null;
  }
  const match = header.match(/bytes\s+\d+-\d+\/(\d+)/i);
  if (!match) {
    return null;
  }
  const total = Number(match[1]);
  return Number.isFinite(total) && total > 0 ? total : null;
}

export const fetchByteRangeXhr: ByteRangeFetcher = (
  url,
  start,
  endInclusive,
  headers,
  signal,
) => {
  return new Promise<ByteRangeResult>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Operación cancelada.'));
      return;
    }

    const XhrCtor =
      typeof XMLHttpRequest !== 'undefined'
        ? (XMLHttpRequest as unknown as new () => XhrLike)
        : undefined;
    if (!XhrCtor) {
      reject(new Error('XMLHttpRequest no está disponible en este entorno.'));
      return;
    }

    const xhr = new XhrCtor();
    let settled = false;
    let abortedByNonPartial = false;

    const cleanup = () => {
      if (signal) {
        signal.removeEventListener('abort', onExternalAbort);
      }
      xhr.onreadystatechange = null;
      xhr.onload = null;
      xhr.onerror = null;
      xhr.onabort = null;
    };

    const fail = (err: Error) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      reject(err);
    };

    const onExternalAbort = () => {
      try {
        xhr.abort();
      } catch {
        // Ignore abort errors.
      }
      fail(new Error('Operación cancelada.'));
    };

    if (signal) {
      signal.addEventListener('abort', onExternalAbort);
    }

    xhr.open('GET', url, true);
    xhr.responseType = 'arraybuffer';
    xhr.setRequestHeader('Range', `bytes=${start}-${endInclusive}`);
    if (headers) {
      for (const key of Object.keys(headers)) {
        if (key.toLowerCase() !== 'range') {
          xhr.setRequestHeader(key, headers[key]);
        }
      }
    }

    xhr.onreadystatechange = () => {
      // Abort immediately at HEADERS_RECEIVED if server ignored Range and returned 200 OK.
      if (xhr.readyState === 2 && xhr.status !== 206) {
        abortedByNonPartial = true;
        const statusCode = xhr.status;
        try {
          xhr.abort();
        } catch {
          // Ignore.
        }
        fail(
          new Error(
            statusCode === 200
              ? 'El servidor no soporta peticiones HTTP Range (devolvió 200).'
              : `El servidor respondió HTTP ${statusCode} al leer rango.`,
          ),
        );
      }
    };

    xhr.onload = () => {
      if (settled) {
        return;
      }
      if (xhr.status !== 206) {
        fail(new Error(`El servidor respondió HTTP ${xhr.status} al leer rango.`));
        return;
      }
      const resp = xhr.response;
      if (!(resp instanceof ArrayBuffer)) {
        fail(new Error('La respuesta del rango no devolvió datos binarios.'));
        return;
      }
      settled = true;
      cleanup();
      const totalSize = parseContentRangeTotal(
        xhr.getResponseHeader('Content-Range'),
      );
      resolve({
        data: new Uint8Array(resp),
        totalSize,
        finalUrl: xhr.responseURL || url,
      });
    };

    xhr.onerror = () => {
      fail(new Error('Error de red al descargar rango de vídeo.'));
    };

    xhr.onabort = () => {
      if (!abortedByNonPartial) {
        fail(new Error('Operación cancelada.'));
      }
    };

    xhr.send();
  });
};
