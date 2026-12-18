import {SubtitleCue} from '../types/stremio';

function parseTimestamp(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':');
  if (parts.length === 3) {
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    const s = Number(parts[2]);
    if (Number.isFinite(h) && Number.isFinite(m) && Number.isFinite(s)) {
      return h * 3600 + m * 60 + s;
    }
  } else if (parts.length === 2) {
    const m = Number(parts[0]);
    const s = Number(parts[1]);
    if (Number.isFinite(m) && Number.isFinite(s)) {
      return m * 60 + s;
    }
  }
  return null;
}

function cleanCueText(raw: string): string {
  return raw
    .replace(/\{\\[^}]+\}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .trim();
}

/** Parses both SRT and WebVTT external subtitle files into timed cues. */
export function parseSubtitles(rawText: string): SubtitleCue[] {
  const normalized = rawText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const blocks = normalized.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.length > 0);

    if (lines.length === 0) {
      continue;
    }
    const header = lines[0].trim();
    if (
      header.startsWith('WEBVTT') ||
      header.startsWith('NOTE') ||
      header.startsWith('STYLE') ||
      header.startsWith('REGION')
    ) {
      continue;
    }

    const timingIndex = lines.findIndex((l) => l.includes('-->'));
    if (timingIndex === -1) {
      continue;
    }

    const timingLine = lines[timingIndex];
    const arrowParts = timingLine.split('-->');
    if (arrowParts.length < 2) {
      continue;
    }

    const start = parseTimestamp(arrowParts[0]);
    const endRaw = arrowParts[1].trim().split(/\s+/)[0];
    const end = parseTimestamp(endRaw);

    if (start === null || end === null || end <= start) {
      continue;
    }

    const textLines = lines
      .slice(timingIndex + 1)
      .map(cleanCueText)
      .filter((l) => l.length > 0);

    if (textLines.length === 0) {
      continue;
    }

    cues.push({
      start,
      end,
      text: textLines.join('\n'),
    });
  }

  cues.sort((a, b) => a.start - b.start);
  return cues;
}

export function getActiveSubtitleText(
  cues: SubtitleCue[],
  timeSec: number,
): string | null {
  if (cues.length === 0 || !Number.isFinite(timeSec)) {
    return null;
  }

  const active: string[] = [];
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    if (cue.start > timeSec) {
      break;
    }
    if (timeSec >= cue.start && timeSec <= cue.end) {
      active.push(cue.text);
    }
  }

  return active.length > 0 ? active.join('\n') : null;
}
