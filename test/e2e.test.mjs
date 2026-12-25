import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { runFfmpeg } = require('../src/ffmpeg');
const { extractSlides } = require('../src/slide-detector');
const { parseSubtitles, alignTranscriptToSlides } = require('../src/subtitle-parser');
const { buildPptxBuffer } = require('../src/pptx-builder');
const { buildPdfBuffer } = require('../src/pdf-builder');
const { buildMarkdownHandout, buildHtmlHandout } = require('../src/handout-builder');
const BrowserExporters = require('../web/public/browser-exporters.js');
const BrowserSlideEngine = require('../web/public/slide-engine.js');

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lecture2ppt-test-'));

async function synthesizeOnlineCourseVideo(outPath) {
  // 16s 1280x720 video:
  //   0..4s:  Slide 1 (dark navy header + big white block)
  //   4..7s:  Slide 2a (white slide + title bar + bullet 1 box)
  //   7..11s: Slide 2b (same white slide + bullet 1 + bullet 2 box -> incremental build!)
  //   11..16s: Slide 3 (green header + chart blocks)
  const filter = [
    "color=c=#0f172a:s=1280x720:d=4,drawbox=x=120:y=180:w=1040:h=120:c=#38bdf8:t=fill,drawbox=x=240:y=380:w=800:h=60:c=#e2e8f0:t=fill[s1]",
    "color=c=#f8fafc:s=1280x720:d=3,drawbox=x=0:y=0:w=1280:h=100:c=#1e293b:t=fill,drawbox=x=100:y=170:w=900:h=70:c=#0284c7:t=fill[s2a]",
    "color=c=#f8fafc:s=1280x720:d=4,drawbox=x=0:y=0:w=1280:h=100:c=#1e293b:t=fill,drawbox=x=100:y=170:w=900:h=70:c=#0284c7:t=fill,drawbox=x=100:y=290:w=860:h=70:c=#0f172a:t=fill,drawbox=x=100:y=410:w=780:h=70:c=#334155:t=fill[s2b]",
    "color=c=#ecfdf5:s=1280x720:d=5,drawbox=x=0:y=0:w=1280:h=110:c=#059669:t=fill,drawbox=x=140:y=220:w=300:h=360:c=#10b981:t=fill,drawbox=x=520:y=300:w=300:h=280:c=#0ea5e9:t=fill,drawbox=x=900:y=180:w=240:h=400:c=#6366f1:t=fill[s3]",
    "[s1][s2a][s2b][s3]concat=n=4:v=1:a=0,format=yuv420p[v]",
  ].join(';');

  await runFfmpeg([
    '-y', '-v', 'error',
    '-filter_complex', filter,
    '-map', '[v]',
    '-r', '10',
    '-c:v', 'libx264', '-preset', 'ultrafast',
    outPath,
  ]);
}

async function synthesizeClassroomVideo(outPath) {
  // 12s 1280x720 classroom video: dark room background, projector screen at x=192,y=72,w=896,h=540
  //   0..6s:  Projector Slide 1 (white screen + blue title + 2 boxes)
  //   6..12s: Projector Slide 2 (warm yellow screen + purple chart blocks)
  const filter = [
    "color=c=#18181b:s=1280x720:d=6,drawbox=x=192:y=72:w=896:h=540:c=#ffffff:t=fill,drawbox=x=230:y=110:w=820:h=70:c=#2563eb:t=fill,drawbox=x=230:y=230:w=700:h=60:c=#334155:t=fill[c1]",
    "color=c=#18181b:s=1280x720:d=6,drawbox=x=192:y=72:w=896:h=540:c=#fef9c3:t=fill,drawbox=x=230:y=110:w=820:h=80:c=#7c3aed:t=fill,drawbox=x=260:y=260:w=320:h=260:c=#ea580c:t=fill,drawbox=x=640:y=260:w=360:h=260:c=#0d9488:t=fill[c2]",
    "[c1][c2]concat=n=2:v=1:a=0,format=yuv420p[v]",
  ].join(';');

  await runFfmpeg([
    '-y', '-v', 'error',
    '-filter_complex', filter,
    '-map', '[v]',
    '-r', '10',
    '-c:v', 'libx264', '-preset', 'ultrafast',
    outPath,
  ]);
}

const SAMPLE_SRT = `1
00:00:00,500 --> 00:00:03,500
Welcome to Lecture 1 on Linear Algebra and Matrix Transformations.

2
00:00:05,000 --> 00:00:10,200
On this slide we derive eigenvalues step by step: first bullet defines Av equals lambda v, second bullet shows det(A - lambda I) = 0.

3
00:00:11,500 --> 00:00:15,500
Finally look at the three geometric scaling examples shown in the bar chart.
`;

try {
  console.log('1. Synthesizing online course & classroom test videos...');
  const onlineVideo = path.join(tmpRoot, 'online_course.mp4');
  const classroomVideo = path.join(tmpRoot, 'classroom.mp4');
  await synthesizeOnlineCourseVideo(onlineVideo);
  await synthesizeClassroomVideo(classroomVideo);

  console.log('2. Testing Online Course extraction + incremental animation merging...');
  const onlineOut = path.join(tmpRoot, 'out_online');
  const onlineRes = await extractSlides({
    videoPath: onlineVideo,
    outputDir: onlineOut,
    mode: 'online',
    mergeAnimations: true,
  });
  console.log(`   Detected ${onlineRes.slides.length} slides (merged animation counts: ${onlineRes.slides.map((s) => s.mergedAnimations).join(', ')})`);
  assert.equal(onlineRes.slides.length, 3, `Expected 3 merged slides, got ${onlineRes.slides.length}`);
  assert.ok(onlineRes.slides[1].mergedAnimations >= 2, 'Expected Slide 2 to merge incremental bullet build');

  console.log('3. Testing SRT subtitle parsing & time-alignment...');
  const segs = parseSubtitles(SAMPLE_SRT);
  assert.equal(segs.length, 3);
  alignTranscriptToSlides(onlineRes.slides, segs);
  assert.ok(onlineRes.slides[0].transcript.includes('Linear Algebra'));
  assert.ok(onlineRes.slides[1].transcript.includes('eigenvalues'));
  assert.ok(onlineRes.slides[2].transcript.includes('bar chart'));

  console.log('4. Testing PPTX, PDF, Markdown & HTML handout builders...');
  const pptxBuf = buildPptxBuffer(onlineRes.slides, { title: 'Linear Algebra Lecture 1' });
  assert.equal(pptxBuf.subarray(0, 2).toString('ascii'), 'PK', 'PPTX must be a valid ZIP archive');
  assert.ok(pptxBuf.length > 5000, 'PPTX buffer too small');
  // Verify OOXML structure & speaker notes present in ZIP central directory
  const pptxLatin = pptxBuf.toString('latin1');
  assert.ok(pptxLatin.includes('ppt/presentation.xml'));
  assert.ok(pptxLatin.includes('ppt/slides/slide3.xml'));
  assert.ok(pptxLatin.includes('ppt/notesSlides/notesSlide2.xml'));

  const pdfBuf = await buildPdfBuffer(onlineRes.slides);
  assert.equal(pdfBuf.subarray(0, 8).toString('ascii'), '%PDF-1.4');
  assert.ok(pdfBuf.toString('latin1').includes('%%EOF'));

  const jobData = { title: 'Linear Algebra Lecture 1', mode: 'online', videoInfo: onlineRes.videoInfo, slides: onlineRes.slides, overallSummary: 'Summary test' };
  const md = buildMarkdownHandout(jobData);
  assert.ok(md.includes('eigenvalues') && md.includes('slide_001'));
  const html = buildHtmlHandout(jobData);
  assert.ok(html.includes('data:image/png;base64,') && html.includes('Linear Algebra Lecture 1'));

  console.log('5. Testing Classroom mode with projector ROI crop...');
  const classOut = path.join(tmpRoot, 'out_classroom');
  const classRes = await extractSlides({
    videoPath: classroomVideo,
    outputDir: classOut,
    mode: 'classroom',
    roi: { x: 0.15, y: 0.1, w: 0.7, h: 0.75 },
  });
  console.log(`   Classroom detected ${classRes.slides.length} cropped slides (${classRes.slides[0].width}x${classRes.slides[0].height})`);
  assert.equal(classRes.slides.length, 2, `Expected 2 classroom slides, got ${classRes.slides.length}`);
  assert.ok(classRes.slides[0].width < 1000 && classRes.slides[0].height < 600, 'Expected cropped projector dimensions');

  console.log('5b. Testing pure-browser GitHub Pages exporters & slide engine...');
  const tinyJpg = path.join(tmpRoot, 'slide1.jpg');
  await runFfmpeg(['-y', '-v', 'error', '-i', onlineRes.slides[0].filePath, '-q:v', '3', tinyJpg]);
  const bSlides = onlineRes.slides.map((s) => ({
    ...s,
    pngBytes: new Uint8Array(fs.readFileSync(s.filePath)),
    jpgBytes: new Uint8Array(fs.readFileSync(tinyJpg)),
    pngDataUrl: 'data:image/png;base64,' + fs.readFileSync(s.filePath).toString('base64'),
  }));
  const bPptx = BrowserExporters.buildPptxBytes(bSlides, 'Browser Mode Test');
  assert.equal(Buffer.from(bPptx.subarray(0, 2)).toString('ascii'), 'PK');
  assert.ok(Buffer.from(bPptx).toString('latin1').includes('ppt/notesSlides/notesSlide2.xml'));
  const bPdf = BrowserExporters.buildPdfBytes(bSlides);
  assert.equal(Buffer.from(bPdf.subarray(0, 8)).toString('ascii'), '%PDF-1.4');
  const bZip = BrowserExporters.buildStudyPackZipBytes({ title: 'Browser Pack', slides: bSlides, overallSummary: 'OK' });
  assert.equal(Buffer.from(bZip.subarray(0, 2)).toString('ascii'), 'PK');
  assert.ok(BrowserSlideEngine.frameDiffScore(new Uint8Array(160 * 90).fill(10), new Uint8Array(160 * 90).fill(220), false) > 0.8);

  // Test coarse-to-fine binary jump algorithm (simulates a 60s video with 3 slides at 0s, 22s, 45s)
  const fA = new Uint8Array(160 * 90).fill(20);
  const fB = new Uint8Array(160 * 90).fill(140);
  const fC = new Uint8Array(160 * 90).fill(245);
  const jumpRes = await BrowserSlideEngine.extractSlidesBinaryJump({
    duration: 60,
    coarseStepSec: 8,
    seekAndCapture: async (sec) => ({
      width: 1280,
      height: 720,
      gray: sec < 22 ? fA : (sec < 45 ? fB : fC),
      pngDataUrl: 'data:image/png;base64,',
      jpgDataUrl: 'data:image/jpeg;base64,',
    }),
  });
  assert.equal(jumpRes.slides.length, 3, `Binary jump expected 3 slides, got ${jumpRes.slides.length}`);
  assert.ok(jumpRes.seekCount <= 20, `Binary jump should need <= 20 seeks for 60s video, used ${jumpRes.seekCount}`);
  console.log(`   Browser PPTX (${bPptx.length}B), PDF (${bPdf.length}B), ZIP (${bZip.length}B), BinaryJump (${jumpRes.seekCount} seeks for 60s) OK`);

  console.log('6. Testing Local Web Studio API end-to-end...');
  const PORT = 18787;
  const BASE = `http://127.0.0.1:${PORT}`;
  const srv = spawn(process.execPath, [path.resolve('web/server.js')], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    let healthy = false;
    for (let i = 0; i < 30; i++) {
      try {
        const hr = await fetch(`${BASE}/api/health`);
        if (hr.ok) {
          const hj = await hr.json();
          if (hj.ok && hj.ffmpegAvailable) { healthy = true; break; }
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.ok(healthy, 'Web server failed health check');

    const probeRes = await fetch(`${BASE}/api/probe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ videoPath: classroomVideo }),
    });
    const probeJson = await probeRes.json();
    assert.equal(probeRes.status, 200);
    assert.ok(probeJson.previewDataUrl.startsWith('data:image/jpeg;base64,'));

    const jobRes = await fetch(`${BASE}/api/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        videoPath: onlineVideo,
        title: 'Web API Test Lecture',
        mode: 'online',
        subtitleText: SAMPLE_SRT,
      }),
    });
    const { jobId } = await jobRes.json();
    assert.ok(jobId);

    let finalJob = null;
    for (let i = 0; i < 60; i++) {
      const jr = await fetch(`${BASE}/api/jobs/${jobId}`);
      finalJob = await jr.json();
      if (finalJob.status === 'completed' || finalJob.status === 'failed') break;
      await new Promise((r) => setTimeout(r, 250));
    }
    assert.equal(finalJob.status, 'completed', `Job failed: ${finalJob.error}`);
    assert.equal(finalJob.slides.length, 3);

    for (const fmt of ['pptx', 'pdf', 'html', 'md', 'zip']) {
      const er = await fetch(`${BASE}/api/jobs/${jobId}/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: fmt, slides: finalJob.slides }),
      });
      const eb = Buffer.from(await er.arrayBuffer());
      assert.equal(er.status, 200, `Export ${fmt} returned ${er.status}`);
      assert.ok(eb.length > 500, `Export ${fmt} output too small`);
      console.log(`   Export ${fmt.padEnd(4)} OK (${eb.length} bytes)`);
    }
  } finally {
    srv.kill();
  }

  console.log('\nALL_LECTURE2PPT_E2E_TESTS_PASSED=TRUE');
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}
