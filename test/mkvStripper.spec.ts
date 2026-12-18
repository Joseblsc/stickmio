import {
  buildMatroskaMimeCandidates,
  ByteRangeFetcher,
  EBML_ID_ATTACHMENTS,
  EBML_ID_CLUSTER,
  EBML_ID_CUES,
  EBML_ID_HEADER,
  EBML_ID_INFO,
  EBML_ID_SEEK_HEAD,
  EBML_ID_SEGMENT,
  EBML_ID_TRACKS,
  findCueForTime,
  formatMatroskaLargeBlockError,
  inspectAndPrepareMkvStream,
  parseMatroskaLargeBlockError,
  readEbmlElementHeader,
  readEbmlId,
  readEbmlSize,
} from '../src/utils/mkvStripper';

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

function encodeUintBE(value: number, byteLen: number): Uint8Array {
  const out = new Uint8Array(byteLen);
  let v = value;
  for (let i = byteLen - 1; i >= 0; i--) {
    out[i] = v % 256;
    v = Math.floor(v / 256);
  }
  return out;
}

function encodeEbmlId(id: number): Uint8Array {
  if (id <= 0xff) {
    return encodeUintBE(id, 1);
  }
  if (id <= 0xffff) {
    return encodeUintBE(id, 2);
  }
  if (id <= 0xffffff) {
    return encodeUintBE(id, 3);
  }
  return encodeUintBE(id, 4);
}

const VINT_BIT_MASKS = [0x80, 0x40, 0x20, 0x10, 0x08, 0x04, 0x02, 0x01];

function encodeEbmlSize(size: number, fixedLen?: number): Uint8Array {
  let len = fixedLen || 1;
  if (!fixedLen) {
    while (len < 8 && size >= Math.pow(2, 7 * len) - 1) {
      len += 1;
    }
  }
  const out = encodeUintBE(size, len);
  const mask = VINT_BIT_MASKS[len - 1];
  if (Math.floor(out[0] / mask) % 2 === 0) {
    out[0] += mask;
  }
  return out;
}

function makeElement(
  id: number,
  payload: Uint8Array,
  sizeLen?: number,
): Uint8Array {
  return concatBytes([
    encodeEbmlId(id),
    encodeEbmlSize(payload.length, sizeLen),
    payload,
  ]);
}

function makeFloat64Element(id: number, value: number): Uint8Array {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, value, false);
  return makeElement(id, new Uint8Array(buf));
}

function makeUintElement(id: number, value: number, len = 4): Uint8Array {
  return makeElement(id, encodeUintBE(value, len));
}

function makeAsciiElement(id: number, text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    bytes[i] = text.charCodeAt(i);
  }
  return makeElement(id, bytes);
}

function buildSampleInfo(timestampScale = 1_000_000, durationMs = 5_400_000): Uint8Array {
  return makeElement(
    EBML_ID_INFO,
    concatBytes([
      makeUintElement(0x2ad7b1, timestampScale, 4),
      makeFloat64Element(0x4489, durationMs),
    ]),
  );
}

function buildSampleTracks(videoCodecId: string, audioCodecId?: string): Uint8Array {
  const videoEntry = makeElement(
    0xae,
    concatBytes([
      makeUintElement(0x83, 1, 1),
      makeAsciiElement(0x86, videoCodecId),
    ]),
  );
  const entries = [videoEntry];
  if (audioCodecId) {
    entries.push(
      makeElement(
        0xae,
        concatBytes([
          makeUintElement(0x83, 2, 1),
          makeAsciiElement(0x86, audioCodecId),
        ]),
      ),
    );
  }
  return makeElement(EBML_ID_TRACKS, concatBytes(entries));
}

function buildSeekHead(
  entries: Array<{id: number; segmentRelativeOffset: number}>,
): Uint8Array {
  const children = entries.map((e) =>
    makeElement(
      0x4dbb,
      concatBytes([
        makeElement(0x53ab, encodeEbmlId(e.id)),
        makeUintElement(0x53ac, e.segmentRelativeOffset, 8),
      ]),
    ),
  );
  return makeElement(EBML_ID_SEEK_HEAD, concatBytes(children));
}

function buildCues(
  points: Array<{timeTicks: number; clusterSegmentOffset: number}>,
): Uint8Array {
  const children = points.map((p) =>
    makeElement(
      0xbb,
      concatBytes([
        makeUintElement(0xb3, p.timeTicks, 4),
        makeElement(0xb7, makeUintElement(0xf1, p.clusterSegmentOffset, 8)),
      ]),
    ),
  );
  return makeElement(EBML_ID_CUES, concatBytes(children));
}

function makeSparseFetcher(
  totalSize: number,
  regions: Array<{offset: number; bytes: Uint8Array}>,
): {
  fetcher: ByteRangeFetcher;
  requests: Array<{start: number; end: number}>;
  totalFetchedBytes: () => number;
} {
  const requests: Array<{start: number; end: number}> = [];
  const fetcher: ByteRangeFetcher = async (
    url,
    start,
    endInclusive,
  ) => {
    const clampedEnd = Math.min(totalSize - 1, endInclusive);
    requests.push({start, end: clampedEnd});
    const len = Math.max(0, clampedEnd - start + 1);
    const out = new Uint8Array(len);
    for (const region of regions) {
      const rStart = region.offset;
      const rEnd = region.offset + region.bytes.length;
      const ovStart = Math.max(start, rStart);
      const ovEnd = Math.min(start + len, rEnd);
      if (ovEnd > ovStart) {
        out.set(
          region.bytes.subarray(ovStart - rStart, ovEnd - rStart),
          ovStart - start,
        );
      }
    }
    return {
      data: out,
      totalSize,
      finalUrl: url.includes('?resolved=1') ? url : `${url}?resolved=1`,
    };
  };
  const totalFetchedBytes = () =>
    requests.reduce((sum, r) => sum + (r.end - r.start + 1), 0);
  return {fetcher, requests, totalFetchedBytes};
}

function listTopLevelSegmentElementIds(initSegment: Uint8Array): number[] {
  const ebmlHdr = readEbmlElementHeader(initSegment, 0);
  if (!ebmlHdr) {
    return [];
  }
  const segPos = ebmlHdr.headerLength + ebmlHdr.dataSize;
  const segHdr = readEbmlElementHeader(initSegment, segPos);
  if (!segHdr) {
    return [];
  }
  const ids: number[] = [];
  let pos = segPos + segHdr.headerLength;
  while (pos < initSegment.length) {
    const hdr = readEbmlElementHeader(initSegment, pos);
    if (!hdr) {
      break;
    }
    ids.push(hdr.id);
    pos += hdr.headerLength + hdr.dataSize;
  }
  return ids;
}

describe('mkvStripper', () => {
  it('parses GStreamer Matroska large-block error from Fire TV screenshot', () => {
    const screenshotMsg =
      'error msg[ Could not demultiplex stream. ] debug info[ ../gst-plugins-good-1.20.1/gst/matroska/matroska-demux.c(5579): gst_matroska_demux_check_read_size (): /GstPipeline:av-player/GstBin:mediasourcebin/GstMatroskaDemux:demuxer-url: reading large block of size 45230845 not supported; file might be corrupt. ]';
    const match = parseMatroskaLargeBlockError(screenshotMsg);
    expect(match).toEqual({matched: true, blockSizeBytes: 45230845});

    expect(
      parseMatroskaLargeBlockError('reading large block of size 16777216 not supported'),
    ).toEqual({matched: true, blockSizeBytes: 16777216});

    expect(parseMatroskaLargeBlockError('gst_matroska_demux_check_read_size')).toEqual({
      matched: true,
      blockSizeBytes: undefined,
    });

    expect(parseMatroskaLargeBlockError('HTTP 404 Not Found')).toEqual({
      matched: false,
    });
    expect(parseMatroskaLargeBlockError(undefined)).toEqual({matched: false});
  });

  it('formats localized Matroska large-block errors in en, es, and fr', () => {
    const esMsg = formatMatroskaLargeBlockError(
      45230845,
      'HTTP 200 sin Range',
      'es',
    );
    expect(esMsg).toContain('43.1 MB');
    expect(esMsg).toContain('15 MB');
    expect(esMsg).toContain('HTTP 200 sin Range');

    const enBasic = formatMatroskaLargeBlockError(undefined, undefined, 'en');
    expect(enBasic).toContain('15 MB');
    expect(enBasic).toContain('Try another stream.');

    const frBasic = formatMatroskaLargeBlockError(45230845, undefined, 'fr');
    expect(frBasic).toContain('43.1 MB');
    expect(frBasic).toContain('15 Mo');
    expect(frBasic).toContain('Essayez un autre flux.');
  });

  it('reads EBML IDs and 1-8 byte VINT sizes including >4 GB and unknown sentinel', () => {
    expect(readEbmlId(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]), 0)).toEqual({
      id: EBML_ID_HEADER,
      length: 4,
    });
    expect(readEbmlId(new Uint8Array([0xec, 0x84]), 0)).toEqual({
      id: 0xec,
      length: 1,
    });
    expect(readEbmlId(new Uint8Array([0x00]), 0)).toBeNull();

    expect(readEbmlSize(new Uint8Array([0x85]), 0)).toEqual({
      size: 5,
      length: 1,
      unknown: false,
    });
    expect(readEbmlSize(new Uint8Array([0x40, 0x80]), 0)).toEqual({
      size: 128,
      length: 2,
      unknown: false,
    });
    // Unknown 8-byte sentinel: 0x01FFFFFFFFFFFFFF
    const unknownRes = readEbmlSize(
      new Uint8Array([0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]),
      0,
    );
    expect(unknownRes?.unknown).toBe(true);
    expect(unknownRes?.length).toBe(8);
    // 5 GB (> 32-bit) exact 53-bit size: 5 * 1024^3 = 5368709120 = 0x140000000
    const fiveGbEncoded = encodeEbmlSize(5 * 1024 * 1024 * 1024, 8);
    expect(readEbmlSize(fiveGbEncoded, 0)).toEqual({
      size: 5 * 1024 * 1024 * 1024,
      length: 8,
      unknown: false,
    });
  });

  it('builds prioritized Matroska MIME candidates from Tracks', () => {
    const hevcEac3 = buildSampleTracks('V_MPEGH/ISO/HEVC', 'A_EAC3');
    expect(buildMatroskaMimeCandidates(hevcEac3)).toEqual([
      'video/x-matroska; codecs="hev1, ec-3"',
      'video/x-matroska; codecs="hev1"',
      'video/x-matroska',
    ]);

    const h264Dts = buildSampleTracks('V_MPEG4/ISO/AVC', 'A_DTS');
    expect(buildMatroskaMimeCandidates(h264Dts)).toEqual([
      'video/x-matroska; codecs="avc1"',
      'video/x-matroska',
    ]);
  });

  it('skips 45 MB Attachments without downloading payload and strips SeekHead/Attachments', async () => {
    const ATTACHMENT_PAYLOAD_SIZE = 45230845;
    const ebmlHeader = makeElement(
      EBML_ID_HEADER,
      new Uint8Array([0x42, 0x86, 0x81, 0x01]),
    );
    const segmentHeaderLen = 12;
    const segmentDataStart = ebmlHeader.length + segmentHeaderLen;

    const info = buildSampleInfo(1_000_000, 5_400_000);
    const tracks = buildSampleTracks('V_MPEGH/ISO/HEVC', 'A_EAC3');

    // Placeholder SeekHead to measure exact encoded size first.
    const dummySeekHead = buildSeekHead([{id: EBML_ID_CUES, segmentRelativeOffset: 0}]);
    const attachmentsHeader = concatBytes([
      encodeEbmlId(EBML_ID_ATTACHMENTS),
      encodeEbmlSize(ATTACHMENT_PAYLOAD_SIZE, 8),
    ]);
    const attachmentsTotalLen = attachmentsHeader.length + ATTACHMENT_PAYLOAD_SIZE;

    const clusterRelOffset =
      dummySeekHead.length + info.length + tracks.length + attachmentsTotalLen;
    const cluster = makeElement(EBML_ID_CLUSTER, new Uint8Array(64));
    const cuesRelOffset = clusterRelOffset + cluster.length;
    const cues = buildCues([
      {timeTicks: 0, clusterSegmentOffset: clusterRelOffset},
      {timeTicks: 60000, clusterSegmentOffset: clusterRelOffset + 1024},
    ]);

    const seekHead = buildSeekHead([
      {id: EBML_ID_CUES, segmentRelativeOffset: cuesRelOffset},
    ]);
    expect(seekHead.length).toBe(dummySeekHead.length);

    const totalSize = segmentDataStart + cuesRelOffset + cues.length;
    const segmentHeader = concatBytes([
      encodeEbmlId(EBML_ID_SEGMENT),
      encodeEbmlSize(totalSize - segmentDataStart, 8),
    ]);
    expect(segmentHeader.length).toBe(segmentHeaderLen);

    const attachmentsOffset =
      segmentDataStart + seekHead.length + info.length + tracks.length;
    const firstClusterOffset = segmentDataStart + clusterRelOffset;
    const cuesOffset = segmentDataStart + cuesRelOffset;

    const {fetcher, requests, totalFetchedBytes} = makeSparseFetcher(totalSize, [
      {offset: 0, bytes: ebmlHeader},
      {offset: ebmlHeader.length, bytes: segmentHeader},
      {offset: segmentDataStart, bytes: seekHead},
      {offset: segmentDataStart + seekHead.length, bytes: info},
      {offset: segmentDataStart + seekHead.length + info.length, bytes: tracks},
      {offset: attachmentsOffset, bytes: attachmentsHeader},
      {offset: firstClusterOffset, bytes: cluster},
      {offset: cuesOffset, bytes: cues},
    ]);

    const prepared = await inspectAndPrepareMkvStream(
      'https://21-4.download.real-debrid.com/d/TEST/movie.mkv',
      {fetcher},
    );

    expect(prepared.finalUrl).toBe(
      'https://21-4.download.real-debrid.com/d/TEST/movie.mkv?resolved=1',
    );
    expect(prepared.fileSize).toBe(totalSize);
    expect(prepared.firstClusterOffset).toBe(firstClusterOffset);
    expect(prepared.durationSec).toBeCloseTo(5400, 3);
    expect(prepared.maxSkippedBlockSize).toBe(ATTACHMENT_PAYLOAD_SIZE);
    expect(prepared.mimeCandidates).toEqual([
      'video/x-matroska; codecs="hev1, ec-3"',
      'video/x-matroska; codecs="hev1"',
      'video/x-matroska',
    ]);
    expect(prepared.cuePoints).toEqual([
      {timeSec: 0, byteOffset: firstClusterOffset},
      {timeSec: 60, byteOffset: firstClusterOffset + 1024},
    ]);

    // Verify Init Segment contains EBML + Segment(unknown) + Info + Tracks only.
    expect(listTopLevelSegmentElementIds(prepared.initSegment)).toEqual([
      EBML_ID_INFO,
      EBML_ID_TRACKS,
    ]);
    const parsedInitSegHdr = readEbmlElementHeader(
      prepared.initSegment,
      ebmlHeader.length,
    );
    expect(parsedInitSegHdr?.unknownSize).toBe(true);

    // Verify the 45 MB Attachments payload was NOT downloaded!
    expect(totalFetchedBytes()).toBeLessThan(256 * 1024);
    const attPayloadStart = attachmentsOffset + attachmentsHeader.length;
    for (const req of requests) {
      expect(
        req.end < attPayloadStart + 65536 || req.start >= firstClusterOffset,
      ).toBe(true);
    }
  });

  it('recovers Info and Tracks placed after Clusters via SeekHead even with leading Attachments', async () => {
    const ATTACHMENT_PAYLOAD_SIZE = 20 * 1024 * 1024;
    const ebmlHeader = makeElement(
      EBML_ID_HEADER,
      new Uint8Array([0x42, 0x86, 0x81, 0x01]),
    );
    const segmentHeaderLen = 12;
    const segmentDataStart = ebmlHeader.length + segmentHeaderLen;

    const info = buildSampleInfo(1_000_000, 1_800_000);
    const tracks = buildSampleTracks('V_MPEG4/ISO/AVC', 'A_AAC');
    const attachmentsHeader = concatBytes([
      encodeEbmlId(EBML_ID_ATTACHMENTS),
      encodeEbmlSize(ATTACHMENT_PAYLOAD_SIZE, 8),
    ]);
    const attachmentsTotalLen = attachmentsHeader.length + ATTACHMENT_PAYLOAD_SIZE;

    const dummySeekHead = buildSeekHead([
      {id: EBML_ID_INFO, segmentRelativeOffset: 0},
      {id: EBML_ID_TRACKS, segmentRelativeOffset: 0},
    ]);
    const cluster = makeElement(EBML_ID_CLUSTER, new Uint8Array(128));

    const attachmentsRelOffset = dummySeekHead.length;
    const clusterRelOffset = attachmentsRelOffset + attachmentsTotalLen;
    const infoRelOffset = clusterRelOffset + cluster.length;
    const tracksRelOffset = infoRelOffset + info.length;
    const totalSize = segmentDataStart + tracksRelOffset + tracks.length;

    const seekHead = buildSeekHead([
      {id: EBML_ID_INFO, segmentRelativeOffset: infoRelOffset},
      {id: EBML_ID_TRACKS, segmentRelativeOffset: tracksRelOffset},
    ]);
    expect(seekHead.length).toBe(dummySeekHead.length);

    const segmentHeader = concatBytes([
      encodeEbmlId(EBML_ID_SEGMENT),
      encodeEbmlSize(totalSize - segmentDataStart, 8),
    ]);

    const {fetcher, totalFetchedBytes} = makeSparseFetcher(totalSize, [
      {offset: 0, bytes: ebmlHeader},
      {offset: ebmlHeader.length, bytes: segmentHeader},
      {offset: segmentDataStart, bytes: seekHead},
      {offset: segmentDataStart + attachmentsRelOffset, bytes: attachmentsHeader},
      {offset: segmentDataStart + clusterRelOffset, bytes: cluster},
      {offset: segmentDataStart + infoRelOffset, bytes: info},
      {offset: segmentDataStart + tracksRelOffset, bytes: tracks},
    ]);

    const prepared = await inspectAndPrepareMkvStream(
      'https://cdn.example.com/backloaded.mkv',
      {fetcher},
    );

    expect(prepared.durationSec).toBeCloseTo(1800, 3);
    expect(prepared.firstClusterOffset).toBe(segmentDataStart + clusterRelOffset);
    expect(listTopLevelSegmentElementIds(prepared.initSegment)).toEqual([
      EBML_ID_INFO,
      EBML_ID_TRACKS,
    ]);
    expect(prepared.mimeCandidates[0]).toBe(
      'video/x-matroska; codecs="avc1, mp4a.40.2"',
    );
    expect(totalFetchedBytes()).toBeLessThan(256 * 1024);
  });

  it('finds cue points for seeking across boundary cases', () => {
    expect(findCueForTime([], 30)).toBeNull();
    const cues = [
      {timeSec: 5, byteOffset: 1000},
      {timeSec: 15, byteOffset: 5000},
      {timeSec: 30, byteOffset: 12000},
    ];
    expect(findCueForTime(cues, 0)).toEqual({timeSec: 5, byteOffset: 1000});
    expect(findCueForTime(cues, 15)).toEqual({timeSec: 15, byteOffset: 5000});
    expect(findCueForTime(cues, 22)).toEqual({timeSec: 15, byteOffset: 5000});
    expect(findCueForTime(cues, 120)).toEqual({timeSec: 30, byteOffset: 12000});
  });
});
