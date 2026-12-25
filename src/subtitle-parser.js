'use strict';

function parseTimeToSec(ts) {
  const clean = String(ts || '').trim().replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return Number(clean) || 0;
}

/**
 * Parse SRT or WebVTT subtitle content into [{ start, end, text }].
 */
function parseSubtitles(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const blocks = text.split(/\n{2,}/);
  const segments = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    if (lines[0].startsWith('WEBVTT') || lines[0].startsWith('NOTE')) continue;

    let timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx === -1) continue;

    const timeLine = lines[timeIdx];
    const m = timeLine.match(/([\d:.,]+)\s*-->\s*([\d:.,]+)/);
    if (!m) continue;

    const start = parseTimeToSec(m[1]);
    const end = parseTimeToSec(m[2]);
    const body = lines
      .slice(timeIdx + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '') // Strip HTML/VTT cue tags
      .replace(/\s+/g, ' ')
      .trim();

    if (body) {
      segments.push({ start, end, text: body });
    }
  }
  return segments;
}

/**
 * Align timed transcript segments [{ start, end, text }] to extracted slides
 * based on midpoint overlap so each slide receives the teacher's exact explanation.
 */
function alignTranscriptToSlides(slides, segments) {
  if (!Array.isArray(slides) || !slides.length || !Array.isArray(segments) || !segments.length) {
    return slides;
  }

  const buckets = slides.map(() => []);
  for (const seg of segments) {
    const mid = (seg.start + seg.end) / 2;
    let targetIdx = slides.findIndex((s) => mid >= s.startSec && mid < s.endSec);
    if (targetIdx === -1) {
      targetIdx = mid < slides[0].startSec ? 0 : slides.length - 1;
    }
    buckets[targetIdx].push(seg.text);
  }

  for (let i = 0; i < slides.length; i++) {
    const joined = buckets[i].join(' ').trim();
    if (joined) {
      slides[i].transcript = joined;
    }
  }
  return slides;
}

module.exports = {
  parseSubtitles,
  alignTranscriptToSlides,
  parseTimeToSec,
};
