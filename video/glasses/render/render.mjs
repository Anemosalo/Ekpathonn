#!/usr/bin/env node
// Renders the Act 2 scene to 1080p60 PNG frames with headless Google Chrome, then encodes them to H.264 MP4
// with encode.swift (AVFoundation). No npm packages and no ffmpeg needed.
//
//   node video/glasses/render/render.mjs serve            # just serve the scene at http://localhost:8765/
//   node video/glasses/render/render.mjs [from] [to]      # render frames from..to (default 0..1199), then encode
//   PAGE=explode.html node .../render.mjs                 # the 10 s exploded loop (600 frames) → explode/*.mp4
//   PAGE=explode.html SCALE=2 node .../render.mjs states assembled,exploded   # named 4K stills → explode/frames/
//
// Env: FRAMES_DIR (default: $TMPDIR/compass-glasses-frames), CHROME (path to Chrome), PORT (default 8765),
//      MODES=clean for stills without captions, SCALE=2 for 4K stills (e.g. SCALE=2 MODES=clean ... stills 1035)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sceneDir = path.resolve(here, '../scene');
const outDir = path.resolve(here, '..');
const framesDir = process.env.FRAMES_DIR || path.join(os.tmpdir(), 'compass-glasses-frames');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = +(process.env.PORT || 8765);
const args = process.argv.slice(2);
const serveOnly = args[0] === 'serve';
const PAGE = process.env.PAGE || 'index.html';
const CFG = {
  'index.html': { last: 1199, sub: '', outputs: [['clean', 'glasses_20s_clean.mp4', '40000000'], ['preview', 'glasses_20s_preview.mp4', '26000000']] },
  'iphone.html': { last: 239, sub: '', outputs: [['clean', 'iphone_bridge_clean.mp4', '40000000']] },
  'explode.html': { last: 599, sub: 'explode', outputs: [['clean', 'explode_loop_10s_clean.mp4', '40000000'], ['labels', 'explode_loop_10s_labels.mp4', '30000000']] },
}[PAGE];
const states = args[0] === 'states' ? args[1] : null;   // explode page: named stills, e.g. "states assembled,exploded"
const stills = args[0] === 'stills' ? args[1] : null;   // e.g. "stills 0,180,600" → only those frames, no encode
const from = serveOnly || stills || states ? 0 : +(args[0] ?? 0), to = serveOnly || stills || states ? 0 : +(args[1] ?? CFG.last);

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
let done;
const finished = new Promise(r => (done = r));

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (req.method === 'POST') {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      if (url.pathname === '/frame') {
        const mode = url.searchParams.get('mode'), n = +url.searchParams.get('n');
        const dir = path.join(framesDir, mode); fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `f${String(n).padStart(5, '0')}.png`), body);
      } else if (url.pathname === '/log') {
        console.log('[page]', body.toString());
      } else if (url.pathname === '/report') {
        fs.writeFileSync(path.join(outDir, 'iphone_bridge.json'), body);
      } else if (url.pathname === '/captions') {
        fs.writeFileSync(path.join(outDir, 'captions.json'), body);
      } else if (url.pathname === '/done') {
        done();
      }
      res.end('ok');
    });
    return;
  }
  const file = path.join(sceneDir, url.pathname === '/' ? 'index.html' : path.normalize(url.pathname));
  if (!file.startsWith(sceneDir) || !fs.existsSync(file)) { res.statusCode = 404; return res.end('not found'); }
  res.setHeader('Content-Type', MIME[path.extname(file)] || 'application/octet-stream');
  res.setHeader('Cache-Control', 'no-store');
  fs.createReadStream(file).pipe(res);
});
server.listen(PORT, () => console.log(`serving ${sceneDir} at http://localhost:${PORT}/`));
if (serveOnly) process.on('SIGINT', () => process.exit(0));
else await render();

async function render() {
  fs.rmSync(framesDir, { recursive: true, force: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'compass-chrome-'));
  const chrome = spawn(CHROME, [
    '--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    '--window-size=1920,1080', '--hide-scrollbars', '--mute-audio',
    '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    `http://localhost:${PORT}/${PAGE}?capture=1&from=${from}&to=${to}` + (states ? `&stills=${states}` : '') + (stills ? `&list=${stills}&modes=${process.env.MODES || 'preview'}` : '') + (process.env.SCALE ? `&scale=${process.env.SCALE}` : ''),
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  chrome.stderr.on('data', d => { const s = d.toString(); if (/error/i.test(s) && !/DevTools|GCM|Fontations|registration/i.test(s)) process.stderr.write('[chrome] ' + s); });
  const t0 = Date.now();
  await finished;
  const exited = new Promise(r => chrome.on('exit', r));
  chrome.kill('SIGTERM');
  await exited;
  console.log(`frames ${from}..${to} rendered in ${((Date.now() - t0) / 1000).toFixed(0)} s → ${framesDir}`);
  server.close();
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });

  if (states) {
    const dir = path.join(outDir, CFG.sub, 'frames'); fs.mkdirSync(dir, { recursive: true });
    for (const n of states.split(',')) fs.copyFileSync(path.join(framesDir, n, 'f00000.png'), path.join(dir, `${n}.png`));
    console.log(`stills → ${dir}`); return;
  }
  if (stills || from !== 0 || to !== CFG.last) return;     // partial renders are for checking stills only
  const bin = path.join(os.tmpdir(), 'compass-encode');
  execFileSync('swiftc', ['-O', path.join(here, 'encode.swift'), '-o', bin], { stdio: 'inherit' });
  // VideoToolbox bitrates chosen so each file stays well under GitHub's 50 MB warning (clean ≈ 35 MB, preview ≈ 35 MB)
  fs.mkdirSync(path.join(outDir, CFG.sub), { recursive: true });
  for (const [mode, name, bitrate] of CFG.outputs) {
    execFileSync(bin, [path.join(framesDir, mode), path.join(outDir, CFG.sub, name), bitrate, '60'], { stdio: 'inherit' });
  }
}
