/**
 * Pure-browser zero-dependency exporters for Lecture2PPT:
 *   - ZIP writer (CRC32 + Store, UTF-8 filenames)
 *   - OOXML PowerPoint (.pptx) builder with embedded PNGs & real Speaker Notes
 *   - PDF 1.4 multi-page slide deck builder (/DCTDecode JPEGs)
 *   - Markdown & printable self-contained HTML handout builders
 *   - SRT / WebVTT subtitle parser & timestamp aligner
 */
(function (global) {
  'use strict';

  const encoder = new TextEncoder();

  // --- CRC32 & ZIP ---
  const CRC_TABLE = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TABLE[n] = c >>> 0;
  }

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function concatBytes(arrays) {
    let total = 0;
    for (let i = 0; i < arrays.length; i++) total += arrays[i].length;
    const out = new Uint8Array(total);
    let off = 0;
    for (let i = 0; i < arrays.length; i++) {
      out.set(arrays[i], off);
      off += arrays[i].length;
    }
    return out;
  }

  function toBytes(data) {
    if (data instanceof Uint8Array) return data;
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    return encoder.encode(String(data || ''));
  }

  function dataUrlToBytes(dataUrl) {
    const idx = String(dataUrl || '').indexOf(',');
    const b64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }

  function createZipBytes(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = encoder.encode(entry.name.replace(/\\/g, '/'));
      const payload = toBytes(entry.data);
      const crc = crc32(payload);

      const lfh = new Uint8Array(30);
      const lv = new DataView(lfh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8
      lv.setUint16(8, 0, true);      // Store (fast & universal)
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x5421, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, payload.length, true);
      lv.setUint32(22, payload.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      localParts.push(lfh, nameBytes, payload);

      const cdh = new Uint8Array(46);
      const cv = new DataView(cdh.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5421, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, payload.length, true);
      cv.setUint32(24, payload.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      centralParts.push(cdh, nameBytes);

      offset += lfh.length + nameBytes.length + payload.length;
    }

    const central = concatBytes(centralParts);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, central.length, true);
    ev.setUint32(16, offset, true);

    return concatBytes([...localParts, central, eocd]);
  }

  // --- Helpers ---
  function xmlEscape(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatTimestamp(seconds) {
    const s = Math.max(0, Math.floor(seconds || 0));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
  }

  // --- SRT / WebVTT Parser & Aligner ---
  function parseTimeToSec(ts) {
    const clean = String(ts || '').trim().replace(',', '.');
    const parts = clean.split(':').map(Number);
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return Number(clean) || 0;
  }

  function parseSubtitles(rawText) {
    const text = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
    const blocks = text.split(/\n{2,}/);
    const segments = [];
    for (const block of blocks) {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      if (!lines.length || lines[0].startsWith('WEBVTT') || lines[0].startsWith('NOTE')) continue;
      const timeIdx = lines.findIndex((l) => l.includes('-->'));
      if (timeIdx === -1) continue;
      const m = lines[timeIdx].match(/([\d:.,]+)\s*-->\s*([\d:.,]+)/);
      if (!m) continue;
      const body = lines.slice(timeIdx + 1).join(' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      if (body) segments.push({ start: parseTimeToSec(m[1]), end: parseTimeToSec(m[2]), text: body });
    }
    return segments;
  }

  function alignTranscriptToSlides(slides, segments) {
    if (!slides.length || !segments.length) return slides;
    const buckets = slides.map(() => []);
    for (const seg of segments) {
      const mid = (seg.start + seg.end) / 2;
      let idx = slides.findIndex((s) => mid >= s.startSec && mid < s.endSec);
      if (idx === -1) idx = mid < slides[0].startSec ? 0 : slides.length - 1;
      buckets[idx].push(seg.text);
    }
    for (let i = 0; i < slides.length; i++) {
      const joined = buckets[i].join(' ').trim();
      if (joined) slides[i].transcript = joined;
    }
    return slides;
  }

  // --- OOXML PPTX Builder ---
  function buildNotesParagraphs(text) {
    return String(text || '').split(/\r?\n/)
      .map((line) => `<a:p><a:r><a:rPr lang="zh-CN" dirty="0"/><a:t>${xmlEscape(line)}</a:t></a:r></a:p>`)
      .join('');
  }

  function buildPptxBytes(slides, title) {
    const active = slides.filter((s) => s.selected !== false);
    if (!active.length) throw new Error('请至少勾选一页 PPT 再导出。');

    const SLIDE_W = 12192000;
    const SLIDE_H = 6858000;
    const entries = [];
    const overrides = [
      `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>`,
      `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>`,
      `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>`,
      `<Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/>`,
      `<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>`,
    ];
    const presRels = [
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>`,
      `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="notesMasters/notesMaster1.xml"/>`,
      `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>`,
    ];
    const sldIds = [];

    for (let i = 0; i < active.length; i++) {
      const s = active[i];
      const num = i + 1;
      const relId = `rId${num + 3}`;
      const pngBytes = s.pngBytes || dataUrlToBytes(s.pngDataUrl);
      entries.push({ name: `ppt/media/image${num}.png`, data: pngBytes });

      const imgW = s.width || 1280;
      const imgH = s.height || 720;
      const scale = Math.min(SLIDE_W / imgW, SLIDE_H / imgH);
      const drawW = Math.round(imgW * scale);
      const drawH = Math.round(imgH * scale);
      const offX = Math.round((SLIDE_W - drawW) / 2);
      const offY = Math.round((SLIDE_H - drawH) / 2);

      entries.push({
        name: `ppt/slides/slide${num}.xml`,
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="000000"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      <p:pic>
        <p:nvPicPr><p:cNvPr id="2" name="Slide ${num}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
        <p:spPr><a:xfrm><a:off x="${offX}" y="${offY}"/><a:ext cx="${drawW}" cy="${drawH}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
      </p:pic>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`,
      });

      entries.push({
        name: `ppt/slides/_rels/slide${num}.xml.rels`,
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image${num}.png"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${num}.xml"/>
</Relationships>`,
      });

      const noteParts = [`[第 ${num} 页 | ${s.timeRange || s.timestamp}]${s.aiTitle ? ' ' + s.aiTitle : ''}`];
      if (s.aiSummary) noteParts.push(`【要点整理】\n${s.aiSummary}`);
      if (s.transcript) noteParts.push(`【老师讲解】\n${s.transcript}`);
      if (s.ocrText) noteParts.push(`【课件文字】\n${s.ocrText}`);

      entries.push({
        name: `ppt/notesSlides/notesSlide${num}.xml`,
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree>
    <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
    <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    <p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>
    <p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${buildNotesParagraphs(noteParts.join('\n\n'))}</p:txBody></p:sp>
  </p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:notes>`,
      });

      entries.push({
        name: `ppt/notesSlides/_rels/notesSlide${num}.xml.rels`,
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesMaster" Target="../notesMasters/notesMaster1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${num}.xml"/>
</Relationships>`,
      });

      overrides.push(
        `<Override PartName="/ppt/slides/slide${num}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
        `<Override PartName="/ppt/notesSlides/notesSlide${num}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`
      );
      presRels.push(`<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${num}.xml"/>`);
      sldIds.push(`<p:sldId id="${256 + i}" r:id="${relId}"/>`);
    }

    entries.push(
      {
        name: '[Content_Types].xml',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  ${overrides.join('\n  ')}
</Types>`,
      },
      {
        name: '_rels/.rels',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`,
      },
      {
        name: 'ppt/presentation.xml',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst>
  <p:sldIdLst>${sldIds.join('')}</p:sldIdLst>
  <p:sldSz cx="${SLIDE_W}" cy="${SLIDE_H}" type="screen16x9"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`,
      },
      {
        name: 'ppt/_rels/presentation.xml.rels',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${presRels.join('\n  ')}
</Relationships>`,
      },
      {
        name: 'ppt/slideMasters/slideMaster1.xml',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`,
      },
      {
        name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`,
      },
      {
        name: 'ppt/slideLayouts/slideLayout1.xml',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`,
      },
      {
        name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`,
      },
      {
        name: 'ppt/notesMasters/notesMaster1.xml',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:notesMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
</p:notesMaster>`,
      },
      {
        name: 'ppt/notesMasters/_rels/notesMaster1.xml.rels',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`,
      },
      {
        name: 'ppt/theme/theme1.xml',
        data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${xmlEscape(title || 'Lecture2PPT')}">
  <a:themeElements>
    <a:clrScheme name="Lecture2PPT">
      <a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="1E293B"/></a:dk2><a:lt2><a:srgbClr val="F8FAFC"/></a:lt2>
      <a:accent1><a:srgbClr val="0EA5E9"/></a:accent1><a:accent2><a:srgbClr val="10B981"/></a:accent2>
      <a:accent3><a:srgbClr val="8B5CF6"/></a:accent3><a:accent4><a:srgbClr val="F59E0B"/></a:accent4>
      <a:accent5><a:srgbClr val="EC4899"/></a:accent5><a:accent6><a:srgbClr val="6366F1"/></a:accent6>
      <a:hlink><a:srgbClr val="0284C7"/></a:hlink><a:folHlink><a:srgbClr val="7C3AED"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Default">
      <a:majorFont><a:latin typeface="Calibri"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="Calibri"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="Default">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`,
      }
    );

    return createZipBytes(entries);
  }

  // --- PDF 1.4 Builder ---
  function buildPdfBytes(slides) {
    const active = slides.filter((s) => s.selected !== false);
    if (!active.length) throw new Error('请至少勾选一页 PPT 再导出。');

    const objects = [];
    const addObj = (bytes) => {
      objects.push(bytes);
      return objects.length;
    };

    const catalogId = addObj(null);
    const pagesId = addObj(null);
    const pageIds = [];

    for (const s of active) {
      const jpgBytes = s.jpgBytes || dataUrlToBytes(s.jpgDataUrl);
      const width = s.width || 1280;
      const height = s.height || 720;
      const pageW = 842;
      const pageH = Math.max(100, Math.round((height / width) * pageW));

      const imgObjId = addObj(concatBytes([
        encoder.encode(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpgBytes.length} >>\nstream\n`),
        jpgBytes,
        encoder.encode('\nendstream'),
      ]));

      const streamBytes = encoder.encode(`q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`);
      const contentObjId = addObj(concatBytes([
        encoder.encode(`<< /Length ${streamBytes.length} >>\nstream\n`),
        streamBytes,
        encoder.encode('endstream'),
      ]));

      const pageObjId = addObj(
        encoder.encode(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>`)
      );
      pageIds.push(pageObjId);
    }

    objects[catalogId - 1] = encoder.encode(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
    objects[pagesId - 1] = encoder.encode(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`);

    const header = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]);
    const chunks = [header];
    const offsets = [0];
    let byteOffset = header.length;

    for (let i = 0; i < objects.length; i++) {
      offsets.push(byteOffset);
      const head = encoder.encode(`${i + 1} 0 obj\n`);
      const tail = encoder.encode('\nendobj\n');
      chunks.push(head, objects[i], tail);
      byteOffset += head.length + objects[i].length + tail.length;
    }

    const xrefStart = byteOffset;
    let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i++) {
      xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    xref += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
    chunks.push(encoder.encode(xref));

    return concatBytes(chunks);
  }

  // --- Markdown & HTML Handouts ---
  function buildMarkdownHandout(job) {
    const active = (job.slides || []).filter((s) => s.selected !== false);
    const title = job.title || '课程讲义与 PPT 整理';
    const lines = [`# ${title}`, '', `> 共 **${active.length}** 页精选 PPT（Generated by Lecture2PPT）`, ''];

    if (job.overallSummary) {
      lines.push('## 课程总览与重点复习', '', job.overallSummary.trim(), '');
    }

    lines.push('## 目录', '');
    active.forEach((s, i) => {
      const n = i + 1;
      lines.push(`- [${s.aiTitle ? `第 ${n} 页：${s.aiTitle}` : `第 ${n} 页（${s.timestamp}）`}](#slide-${n}) — \`${s.timeRange || s.timestamp}\``);
    });
    lines.push('', '---', '');

    active.forEach((s, i) => {
      const n = i + 1;
      lines.push(`<a id="slide-${n}"></a>`);
      lines.push(`## ${s.aiTitle ? `第 ${n} 页：${s.aiTitle}` : `第 ${n} 页`} \`${s.timeRange || s.timestamp}\``, '');
      lines.push(`![Slide ${n}](./slides/${s.fileName})`, '');
      if (s.aiSummary) lines.push('### 讲义要点整理', '', s.aiSummary.trim(), '');
      if (s.ocrText) lines.push('### 课件 / 板书文字', '', s.ocrText.trim(), '');
      if (s.transcript) lines.push('### 老师口述讲解', '', s.transcript.trim(), '');
      lines.push('---', '');
    });
    return lines.join('\n');
  }

  function buildHtmlHandout(job) {
    const active = (job.slides || []).filter((s) => s.selected !== false);
    const title = job.title || '课程讲义与 PPT 整理';

    const toc = active.map((s, i) => {
      const n = i + 1;
      return `<li><a href="#slide-${n}">${s.aiTitle ? `${n}. ${escapeHtml(s.aiTitle)}` : `第 ${n} 页 (${escapeHtml(s.timestamp)})`}</a></li>`;
    }).join('\n');

    const body = active.map((s, i) => {
      const n = i + 1;
      const imgSrc = s.pngDataUrl || s.jpgDataUrl || '';
      const blocks = [];
      if (s.aiSummary) blocks.push(`<div class="note-box ai"><h4>讲义要点整理</h4><div class="pre">${escapeHtml(s.aiSummary)}</div></div>`);
      if (s.ocrText) blocks.push(`<div class="note-box ocr"><h4>课件 / 板书文字</h4><div class="pre">${escapeHtml(s.ocrText)}</div></div>`);
      if (s.transcript) blocks.push(`<div class="note-box"><h4>老师口述讲解</h4><div class="pre">${escapeHtml(s.transcript)}</div></div>`);
      if (!blocks.length) blocks.push('<p class="empty">（本页暂无文字讲义）</p>');
      return `<article class="slide" id="slide-${n}"><div class="head"><h2>${s.aiTitle ? `第 ${n} 页：${escapeHtml(s.aiTitle)}` : `第 ${n} 页`}</h2><span class="ts">${escapeHtml(s.timeRange || s.timestamp)}</span></div><img src="${imgSrc}" alt="Slide ${n}" />${blocks.join('')}</article>`;
    }).join('\n');

    const summary = job.overallSummary
      ? `<section class="summary"><h2>课程总览与重点复习</h2><div class="pre">${escapeHtml(job.overallSummary)}</div></section>`
      : '';

    return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${escapeHtml(title)}</title>
<style>
  *{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;background:#f8fafc;color:#0f172a;line-height:1.65}
  .layout{display:grid;grid-template-columns:250px 1fr;max-width:1200px;margin:0 auto;gap:24px;padding:24px 18px}
  aside{position:sticky;top:20px;align-self:start;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px;max-height:calc(100vh - 40px);overflow-y:auto}
  aside h3{margin:0 0 10px;font-size:13px;color:#64748b}aside ul{list-style:none;padding:0;margin:0}aside li{margin:5px 0;font-size:13px}
  aside a{color:#0f172a;text-decoration:none;display:block;padding:4px 8px;border-radius:6px}aside a:hover{background:#e0f2fe;color:#0284c7}
  .print-btn{float:right;background:#0284c7;color:#fff;border:none;border-radius:8px;padding:8px 14px;cursor:pointer;font-weight:600}
  .summary,.slide{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px;margin-bottom:20px}
  .head{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}.head h2{margin:0;font-size:18px}
  .ts{font-size:12px;background:#e0f2fe;color:#0369a1;padding:3px 10px;border-radius:999px;font-weight:600}
  .slide img{width:100%;border-radius:8px;border:1px solid #e2e8f0;display:block;margin-bottom:12px}
  .note-box{border-left:4px solid #0284c7;background:#f8fafc;padding:10px 14px;border-radius:0 8px 8px 0;margin-top:8px}
  .note-box.ai{border-left-color:#10b981;background:#f0fdf4}.note-box.ocr{border-left-color:#8b5cf6;background:#f5f3ff}
  .note-box h4{margin:0 0 5px;font-size:13px;color:#475569}.pre{white-space:pre-wrap;font-size:14px}.empty{color:#94a3b8;font-size:13px;margin:0}
  @media(max-width:860px){.layout{grid-template-columns:1fr}aside{position:static;max-height:none}}
  @media print{aside,.print-btn{display:none!important}.layout{display:block;padding:0}.slide{break-inside:avoid;border:none;border-bottom:1px solid #cbd5e1;border-radius:0}}
</style></head><body><div class="layout"><aside><h3>讲义目录 (${active.length} 页)</h3><ul>${toc}</ul></aside>
<main><button class="print-btn" onclick="window.print()">打印 / 另存为 PDF</button><h1>${escapeHtml(title)}</h1><p style="color:#64748b;font-size:13px">共 ${active.length} 页 PPT · Generated by Lecture2PPT</p>${summary}${body}</main></div></body></html>`;
  }

  function buildStudyPackZipBytes(job) {
    const active = (job.slides || []).filter((s) => s.selected !== false);
    const safeTitle = String(job.title || 'lecture').replace(/[<>:"/\\|?*]/g, '_').slice(0, 60) || 'lecture';
    const entries = [
      { name: `${safeTitle}.pptx`, data: buildPptxBytes(active, job.title) },
      { name: `${safeTitle}.pdf`, data: buildPdfBytes(active) },
      { name: 'handout.md', data: buildMarkdownHandout(job) },
      { name: 'handout.html', data: buildHtmlHandout(job) },
      ...active.map((s) => ({
        name: `slides/${s.fileName}`,
        data: s.pngBytes || dataUrlToBytes(s.pngDataUrl),
      })),
    ];
    return createZipBytes(entries);
  }

  const api = {
    createZipBytes,
    buildPptxBytes,
    buildPdfBytes,
    buildMarkdownHandout,
    buildHtmlHandout,
    buildStudyPackZipBytes,
    parseSubtitles,
    alignTranscriptToSlides,
    formatTimestamp,
    dataUrlToBytes,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.LectureExporters = api;
})(typeof window !== 'undefined' ? window : globalThis);
