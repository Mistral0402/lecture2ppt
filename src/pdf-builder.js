'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { runFfmpeg } = require('./ffmpeg');

/**
 * Convert a slide PNG to high-quality baseline JPEG via FFmpeg so it can be
 * embedded directly as a standard /DCTDecode Image XObject in PDF 1.4.
 */
async function pngToJpegBuffer(pngPath) {
  const tmpJpg = path.join(os.tmpdir(), `l2p_${crypto.randomBytes(6).toString('hex')}.jpg`);
  try {
    await runFfmpeg(['-y', '-v', 'error', '-i', pngPath, '-q:v', '2', '-pix_fmt', 'yuvj420p', tmpJpg]);
    return fs.readFileSync(tmpJpg);
  } finally {
    fs.rmSync(tmpJpg, { force: true });
  }
}

function parseJpegSize(buf) {
  let i = 2;
  while (i < buf.length - 8) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    const len = buf.readUInt16BE(i + 2);
    i += 2 + len;
  }
  return { width: 1280, height: 720 };
}

/**
 * Pure-JS PDF 1.4 multi-page slide deck generator (zero dependencies).
 */
async function buildPdfBuffer(slides) {
  const activeSlides = slides.filter((s) => s.selected !== false);
  if (activeSlides.length === 0) {
    throw new Error('No slides selected for PDF export.');
  }

  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length; // 1-indexed object number
  };

  const catalogId = addObj(null); // 1
  const pagesId = addObj(null);   // 2
  const pageIds = [];

  for (const s of activeSlides) {
    const jpgBuf = await pngToJpegBuffer(s.filePath);
    const { width, height } = parseJpegSize(jpgBuf);

    // Scale page to standard landscape width 842pt (A4 landscape) preserving exact slide aspect ratio
    const pageW = 842;
    const pageH = Math.max(100, Math.round((height / width) * pageW));

    const imgHeader = Buffer.from(
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpgBuf.length} >>\nstream\n`,
      'ascii'
    );
    const imgFooter = Buffer.from('\nendstream', 'ascii');
    const imgObjId = addObj(Buffer.concat([imgHeader, jpgBuf, imgFooter]));

    const contentStream = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
    const contentBuf = Buffer.from(contentStream, 'ascii');
    const contentObjId = addObj(
      Buffer.concat([
        Buffer.from(`<< /Length ${contentBuf.length} >>\nstream\n`, 'ascii'),
        contentBuf,
        Buffer.from('endstream', 'ascii'),
      ])
    );

    const pageObjId = addObj(
      Buffer.from(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>`,
        'ascii'
      )
    );
    pageIds.push(pageObjId);
  }

  objects[catalogId - 1] = Buffer.from(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`, 'ascii');
  objects[pagesId - 1] = Buffer.from(
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`,
    'ascii'
  );

  const chunks = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary')];
  const offsets = [0];
  let byteOffset = chunks[0].length;

  for (let i = 0; i < objects.length; i++) {
    offsets.push(byteOffset);
    const head = Buffer.from(`${i + 1} 0 obj\n`, 'ascii');
    const body = objects[i];
    const tail = Buffer.from('\nendobj\n', 'ascii');
    chunks.push(head, body, tail);
    byteOffset += head.length + body.length + tail.length;
  }

  const xrefStart = byteOffset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  chunks.push(Buffer.from(xref, 'ascii'));

  return Buffer.concat(chunks);
}

module.exports = { buildPdfBuffer };
