#!/usr/bin/env node
/**
 * Regresi otomatis CodeEditor (Tim Console Polish, ronde 5).
 *
 * Desain baru: LIVE HIGHLIGHT — textarea TRANSPARAN ditumpuk di atas
 * lapisan highlight (<div> + highlightLine, pola yang sama dengan
 * CodeBlock). Yang terlihat pengguna SELALU teks berwarna: highlight
 * ikut berubah tiap keystroke, tanpa toggle Highlight/Edit lagi.
 * (Desain lama ronde 4: textarea polos yang terlihat + pratinjau
 * highlight terpisah lewat toggle — dari sudut pandang pengguna itu
 * tetap "kotak polos" saat mengetik, makanya diubah.)
 *
 * Pengaman terhadap crash ronde 4 ("Failed to execute 'removeChild'"):
 * highlightLine memberi SEMUA anak key ber-prefix tipe (t…/s…), tiap
 * baris di-memo (HighlightLineView), scroll handler HANYA menulis
 * style.transform (tidak pernah setState), translate="no"/notranslate.
 *
 * Menjalankan Vite dev server (port acak, BUKAN :3000) + Chrome headless
 * via CDP, lalu mengetik nyata per-keystroke (Input.dispatchKeyEvent) di
 * emulasi mobile 390x844 dan desktop 1440x900, Enter sampai 10+ baris.
 *
 * Skenario probe (mobile): mengetik "select" huruf demi huruf (jalur
 * "1 huruf" yang dilaporkan user) + bentuk tabrakan key lama "  SELECT"
 * lalu hapus/tambah 2 spasi di awal baris — bentuk yang dulu membuat
 * rekonsiliasi React kehilangan node di dalam lapisan highlight
 * (removeChild). Dicek sesudah SETIAP huruf: nilai benar, highlight
 * hidup (span berwarna ada), dan TIDAK ADA kartu ErrorBoundary.
 *
 * Assert per skenario utama:
 *  - nilai textarea == teks yang diketik (keystroke benar-benar masuk)
 *  - 10+ baris, scrollTop > 0 (konten meluber, editor harus scroll)
 *  - scrollTop <= scrollHeight - clientHeight (terbatas, tidak lari)
 *  - scrollLeft <= scrollWidth - clientWidth (idem, horizontal)
 *  - textarea TRANSPARAN sesuai desain (color alpha 0) — yang terlihat
 *    adalah lapisan highlight di bawahnya, bukan teks textarea
 *  - lapisan highlight berisi span highlight BERWARNA (keyword SQL
 *    violet, string emerald, angka amber) — bukan teks polos
 *  - baris pertama highlight sejajar textarea (selisih rect atas <= 1.5px)
 *  - transform lapisan highlight == (-scrollLeft, -scrollTop)
 *  - transform gutter == -scrollTop, gutter sejajar textarea (<=1px)
 *  - caret terlihat, TIDAK ADA tombol toggle Highlight/Edit lagi
 *  - burst 20x event scroll sintetis tidak mengubah nilai / memicu crash
 *    (handler scroll tidak boleh setState)
 *  - tanpa kartu ErrorBoundary dan tanpa exception halaman / console error
 *  - font 16px di mobile (ambang auto-zoom iOS), 12px di desktop
 *
 * Pakai: npm run test:code-editor
 * Keluar: 0 = semua lolos, 1 = ada yang gagal.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');

const ROOT = path.resolve(__dirname, '..'); // dashboard/
const HARNESS_PATH = '/tests/harness.html';

// 12 baris: 11x Enter. Baris terakhir sengaja sangat panjang (300 karakter)
// supaya scrollLeft > 0 di viewport 390px MAUPUN 1440px (uji sinkron
// horizontal di kedua ukuran).
const LONG_LINE = '-- komentar panjang untuk uji scroll horizontal: ' + 'a'.repeat(300);
const LINES = [
  'SELECT id, name',
  'FROM users',
  'WHERE active = true',
  "AND role = 'admin'",
  'ORDER BY created_at DESC',
  'LIMIT 100;',
  'SELECT COUNT(*) FROM orders;',
  "INSERT INTO t VALUES (1, 'x');",
  'UPDATE t SET a = 2 WHERE id = 1;',
  'DELETE FROM t WHERE id = 9;',
  'SELECT * FROM t;',
  LONG_LINE,
];
const EXPECTED_TEXT = LINES.join('\n');

const sleepMs = (ms) => sleep(ms);

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

async function waitFor(fn, { timeout = 30000, interval = 200, label = 'condition' } = {}) {
  const deadline = Date.now() + timeout;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // coba lagi sampai timeout
    }
    if (Date.now() > deadline) throw new Error(`timeout menunggu ${label}`);
    await sleepMs(interval);
  }
}

// --- Klien CDP minimal (WebSocket global Node 22+) -------------------------
class CDP {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Map();
    ws.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(`CDP ${msg.error.message}`));
        else resolve(msg.result ?? {});
      } else if (msg.method) {
        const fns = this.listeners.get(msg.method) ?? [];
        for (const fn of fns) fn(msg.params ?? {});
      }
    };
  }

  static async connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = () => reject(new Error('gagal membuka WebSocket CDP'));
    });
    return new CDP(ws);
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.nextId;
      // Jangan pernah gantung selamanya: kalau Chrome tidak menjawab,
      // gagal dengan jelas supaya skrip keluar, bukan diam.
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`timeout CDP ${method} (30 dtk tanpa jawaban)`));
        }
      }, 30000);
      this.pending.set(id, {
        resolve: (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  waitForEvent(method, timeout = 15000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout menunggu event ${method}`)), timeout);
      const fn = (params) => {
        clearTimeout(timer);
        const arr = this.listeners.get(method) ?? [];
        this.listeners.set(method, arr.filter((f) => f !== fn));
        resolve(params);
      };
      this.on(method, fn);
    });
  }

  async evaluate(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error(`evaluate gagal: ${JSON.stringify(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)}`);
    }
    return r.result.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // abaikan
    }
  }
}

// --- Ketik nyata per-keystroke --------------------------------------------
const CODE_MAP = {
  ' ': ['Space', 32],
  ',': ['Comma', 188],
  '.': ['Period', 190],
  ';': ['Semicolon', 186],
  '=': ['Equal', 187],
  '-': ['Minus', 189],
  _: ['Minus', 189],
  "'": ['Quote', 222],
  '(': ['Digit9', 57],
  ')': ['Digit0', 48],
  '*': ['Digit8', 56],
  '/': ['Slash', 191],
  ':': ['Semicolon', 186],
};

function keyInfo(ch) {
  if (/[a-z]/.test(ch)) return ['Key' + ch.toUpperCase(), ch.toUpperCase().charCodeAt(0)];
  if (/[A-Z]/.test(ch)) return ['Key' + ch, ch.charCodeAt(0)];
  if (/[0-9]/.test(ch)) return ['Digit' + ch, ch.charCodeAt(0)];
  return CODE_MAP[ch] ?? [undefined, undefined];
}

async function typeText(cdp, text) {
  for (const ch of text) {
    const [code, vk] = keyInfo(ch);
    const down = { type: 'keyDown', key: ch, text: ch };
    const up = { type: 'keyUp', key: ch };
    if (code) {
      down.code = code;
      up.code = code;
    }
    if (vk) {
      down.windowsVirtualKeyCode = vk;
      up.windowsVirtualKeyCode = vk;
    }
    await cdp.send('Input.dispatchKeyEvent', down);
    await cdp.send('Input.dispatchKeyEvent', up);
  }
}

async function pressEnter(cdp) {
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
    text: '\r',
  });
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
  });
}

async function pressDelete(cdp) {
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Delete',
    code: 'Delete',
    windowsVirtualKeyCode: 46,
  });
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Delete',
    code: 'Delete',
    windowsVirtualKeyCode: 46,
  });
}

async function pressHome(cdp) {
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Home',
    code: 'Home',
    windowsVirtualKeyCode: 36,
  });
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Home',
    code: 'Home',
    windowsVirtualKeyCode: 36,
  });
}

async function typeScript(cdp) {
  for (let i = 0; i < LINES.length; i++) {
    await typeText(cdp, LINES[i]);
    if (i < LINES.length - 1) await pressEnter(cdp);
  }
}

// --- Pengukuran di halaman ---------------------------------------------------
// Struktur CodeEditor ronde 5 (lihat src/components/ui.tsx):
//   root[data-code-editor] > header + div.flex
//   div.flex > gutter[aria-hidden] + div.relative (area kode)
//   div.relative > div[aria-hidden] (lapisan highlight, pointer-events-none)
//                   > div (transform, ref highlightRef)
//                   > div (baris-baris highlight, span berwarna)
//                 + textarea#regression-editor (transparan, di atas)
const MEASURE_FN = `(() => {
  const ta = document.querySelector('#regression-editor');
  if (!ta) return { error: 'textarea #regression-editor tidak ditemukan' };
  const root = ta.closest('[data-code-editor]');
  if (!root) return { error: 'root [data-code-editor] tidak ditemukan' };
  const codeArea = ta.parentElement; // div.relative penampung highlight + textarea
  const hlWrap = codeArea.querySelector('[aria-hidden]'); // lapisan highlight
  if (!hlWrap) return { error: 'lapisan highlight tidak ditemukan' };
  const hlInner = hlWrap.firstElementChild; // div ber-transform
  const hlLines = hlInner ? hlInner.firstElementChild : null;
  if (!hlLines) return { error: 'div baris highlight tidak ditemukan' };
  const spans = hlLines.querySelectorAll('span');
  let coloredSpans = 0;
  spans.forEach((s) => {
    if (/text-(violet|emerald|amber|sky|orange)-300/.test(s.className)) coloredSpans++;
  });
  const row = codeArea.parentElement; // flex row: gutter + area kode
  const gutterCol = row.children[0];
  const gutterInner = gutterCol.firstElementChild;
  const firstGutterLine = gutterInner.querySelector('div');
  const lastGutterLine = gutterInner.querySelector('div:last-child');
  const firstHlLine = hlLines.querySelector('div');
  const taRect = ta.getBoundingClientRect();
  const padTop = parseFloat(getComputedStyle(ta).paddingTop);
  const expectedTop = taRect.top + padTop - ta.scrollTop;
  const gutterTop = firstGutterLine.getBoundingClientRect().top;
  const hlTop = firstHlLine.getBoundingClientRect().top;
  const taCS = getComputedStyle(ta);
  const hlM = /translate\\((-?[\\d.]+)px,\\s*(-?[\\d.]+)px\\)/.exec(hlInner.style.transform || '');
  const gutterM = /translateY\\((-?[\\d.]+)px\\)/.exec(gutterInner.style.transform || '');
  const toggleBtn = [...root.querySelectorAll('button')].find(
    (b) => b.textContent === 'Highlight' || b.textContent === 'Edit',
  );
  return {
    value: ta.value,
    lineCount: ta.value.split('\\n').length,
    scrollTop: ta.scrollTop,
    scrollLeft: ta.scrollLeft,
    scrollHeight: ta.scrollHeight,
    clientHeight: ta.clientHeight,
    scrollWidth: ta.scrollWidth,
    clientWidth: ta.clientWidth,
    scrollTopBoundOk: ta.scrollTop <= ta.scrollHeight - ta.clientHeight + 1,
    scrollLeftBoundOk: ta.scrollLeft <= ta.scrollWidth - ta.clientWidth + 1,
    taColor: taCS.color,
    taFontSize: taCS.fontSize,
    caretColor: taCS.caretColor,
    spanCount: spans.length,
    coloredSpanCount: coloredSpans,
    hlText: hlLines.innerText.slice(0, 60),
    hlAlignDiff: Math.abs(hlTop - expectedTop),
    hlTransformX: hlM ? parseFloat(hlM[1]) : null,
    hlTransformY: hlM ? parseFloat(hlM[2]) : null,
    gutterAlignDiff: Math.abs(gutterTop - expectedTop),
    gutterTransformY: gutterM ? parseFloat(gutterM[1]) : null,
    toggleAbsent: !toggleBtn,
    gutterWidth: gutterCol.getBoundingClientRect().width,
    lastGutterLineVisible:
      lastGutterLine.getBoundingClientRect().right <= gutterCol.getBoundingClientRect().right + 1,
    errorBoundary: document.body.innerText.includes('Terjadi kesalahan'),
  };
})()`;

function colorAlpha(color) {
  if (!color) return 0;
  const c = color.trim().toLowerCase();
  if (c === 'transparent') return 0;
  // rgb()/rgba(): alpha adalah komponen ke-4 bila ada.
  let m = /rgba?\(([^)]+)\)/.exec(c);
  if (m) {
    const parts = m[1].split(',').map((s) => parseFloat(s.trim()));
    return parts.length === 4 ? parts[3] : 1;
  }
  // Tailwind v4 mengeluarkan oklch()/oklab(): alpha ditulis setelah '/'
  // bila ada; tanpa '/' warnanya opaque.
  m = /(?:oklch|oklab|color)\(([^)]+)\)/.exec(c);
  if (m) {
    const slash = m[1].split('/');
    if (slash.length > 1) {
      const a = parseFloat(slash[1].trim());
      return Number.isNaN(a) ? 1 : a;
    }
    return 1;
  }
  return 1; // format lain yang dikenal tanpa alpha = opaque
}

function checkScenario(name, measured, exceptions, expectedFontSize) {
  const checks = [];
  const ok = (label, pass, detail = '') => checks.push({ label, pass, detail });
  if (measured.error) {
    ok('editor ditemukan', false, measured.error);
    return checks;
  }
  ok('nilai textarea == teks yang diketik', measured.value === EXPECTED_TEXT,
    `dapat ${JSON.stringify(measured.value.slice(0, 60))}…`);
  ok('10+ baris', measured.lineCount >= 11, `${measured.lineCount} baris`);
  ok('scroll vertikal terjadi (scrollTop > 0)', measured.scrollTop > 0, `scrollTop=${measured.scrollTop}`);
  ok('scroll horizontal terjadi (scrollLeft > 0)', measured.scrollLeft > 0, `scrollLeft=${measured.scrollLeft}`);
  ok('scrollTop terbatas', measured.scrollTopBoundOk,
    `scrollTop=${measured.scrollTop} scrollHeight=${measured.scrollHeight} clientHeight=${measured.clientHeight}`);
  ok('scrollLeft terbatas', measured.scrollLeftBoundOk,
    `scrollLeft=${measured.scrollLeft} scrollWidth=${measured.scrollWidth} clientWidth=${measured.clientWidth}`);
  // Desain ronde 5: textarea SENGAJA transparan — yang terlihat adalah
  // lapisan highlight di bawahnya. Transparan di sini = benar, bukan bug.
  ok('textarea transparan sesuai desain live-highlight (alpha 0)', colorAlpha(measured.taColor) === 0,
    `color=${measured.taColor}`);
  ok('lapisan highlight berisi span', measured.spanCount > 0, `${measured.spanCount} span`);
  ok('highlight BERWARNA (keyword/string/angka berwarna, bukan polos)',
    measured.coloredSpanCount > 0, `${measured.coloredSpanCount} span berwarna`);
  ok('teks highlight == teks yang diketik', measured.hlText === EXPECTED_TEXT.slice(0, 60),
    `dapat ${JSON.stringify(measured.hlText)}`);
  ok('highlight sejajar textarea (<=1.5px)', measured.hlAlignDiff <= 1.5, `selisih=${measured.hlAlignDiff.toFixed(2)}px`);
  ok('transform highlight X == -scrollLeft', measured.hlTransformX === -measured.scrollLeft,
    `hlX=${measured.hlTransformX} scrollLeft=${measured.scrollLeft}`);
  ok('transform highlight Y == -scrollTop', measured.hlTransformY === -measured.scrollTop,
    `hlY=${measured.hlTransformY} scrollTop=${measured.scrollTop}`);
  ok('caret terlihat', colorAlpha(measured.caretColor) > 0, `caretColor=${measured.caretColor}`);
  ok('gutter sejajar textarea (<=1px)', measured.gutterAlignDiff <= 1, `selisih=${measured.gutterAlignDiff.toFixed(2)}px`);
  ok('transform gutter == -scrollTop', measured.gutterTransformY === -measured.scrollTop,
    `gutterY=${measured.gutterTransformY} scrollTop=${measured.scrollTop}`);
  ok('tidak ada lagi tombol toggle Highlight/Edit', measured.toggleAbsent === true);
  ok(`font ${expectedFontSize} (textarea)`,
    measured.taFontSize === expectedFontSize,
    `textarea=${measured.taFontSize}`);
  ok('nomor baris terakhir utuh di gutter', measured.lastGutterLineVisible === true,
    `lebar gutter=${measured.gutterWidth.toFixed(1)}px`);
  ok('tanpa kartu ErrorBoundary', measured.errorBoundary === false);
  ok('tanpa exception halaman', exceptions.length === 0, exceptions.slice(0, 3).join(' | '));
  return checks;
}

async function runScenario(cdp, { name, width, height, mobile, fontSize }) {
  console.log(`\n== Skenario ${name} (${width}x${height}${mobile ? ' mobile' : ''}) ==`);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: mobile ? 2 : 1,
    mobile,
  });
  const exceptions = [];
  const onException = (p) => {
    exceptions.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? 'exception');
  };
  const onLog = (p) => {
    if (p.entry?.level === 'error') {
      // Abaikan 404 favicon: harness tidak menyediakan favicon, itu bukan
      // error editor. Exception JS tetap ditangkap.
      const where = `${p.entry.url ?? ''} ${p.entry.text ?? ''}`;
      if (/favicon/i.test(where)) return;
      exceptions.push(`console.error: ${p.entry.text}`);
    }
  };
  cdp.on('Runtime.exceptionThrown', onException);
  cdp.on('Log.entryAdded', onLog);

  const harnessUrl = cdp.harnessUrl;
  const loadPromise = cdp.waitForEvent('Page.loadEventFired', 20000);
  await cdp.send('Page.navigate', { url: harnessUrl });
  await loadPromise;
  await waitFor(
    async () => (await cdp.evaluate(`!!document.querySelector('#regression-editor')`)) === true,
    { timeout: 15000, label: 'editor muncul' },
  );
  await cdp.evaluate(`document.querySelector('#regression-editor').focus()`);
  await typeScript(cdp);
  await sleepMs(500); // beri waktu scroll handler + React settle
  const measured = await cdp.evaluate(MEASURE_FN);
  const checks = checkScenario(name, measured, exceptions, fontSize);

  // Burst 20x event scroll sintetis (meniru keyboard virtual yang memicu
  // banyak event scroll sambil mengetik): handler scroll TIDAK BOLEH
  // setState, jadi burst ini tidak boleh mengubah nilai / memicu crash.
  await cdp.evaluate(`(() => { const ta = document.querySelector('#regression-editor'); for (let i = 0; i < 20; i++) ta.dispatchEvent(new Event('scroll')); return true; })()`);
  await sleepMs(200);
  const afterBurst = await cdp.evaluate(`(() => { const ta = document.querySelector('#regression-editor'); const root = ta.closest('[data-code-editor]'); const spans = root.querySelectorAll('[aria-hidden] span'); let colored = 0; spans.forEach((s) => { if (/text-(violet|emerald|amber|sky|orange)-300/.test(s.className)) colored++; }); return { value: ta.value, eb: document.body.innerText.includes('Terjadi kesalahan'), colored }; })()`);
  checks.push({ label: 'burst 20x scroll tidak mengubah nilai', pass: afterBurst.value === EXPECTED_TEXT, detail: '' });
  checks.push({ label: 'burst 20x scroll tanpa ErrorBoundary', pass: afterBurst.eb === false, detail: '' });
  checks.push({ label: 'burst 20x scroll: highlight berwarna tetap ada', pass: afterBurst.colored > 0, detail: `${afterBurst.colored} span berwarna` });

  let passed = 0;
  for (const c of checks) {
    console.log(`  ${c.pass ? 'PASS' : 'FAIL'}  ${c.label}${c.detail ? ` — ${c.detail}` : ''}`);
    if (c.pass) passed++;
  }
  console.log(`  -> ${passed}/${checks.length} lolos`);
  return checks.every((c) => c.pass);
}

// Skenario probe tabrakan key (mobile saja — HP user yang crash).
// Mengetik "select" huruf demi huruf (jalur "1 huruf" yang dilaporkan
// user), lalu bentuk "  SELECT" (teks polos di indeks 0 + span highlight
// key=0 — tabrakan yang dulu membuat React kehilangan node di lapisan
// highlight), hapus 2 spasi awal (Home + Delete), tambah lagi 2 spasi
// awal. Dicek sesudah SETIAP langkah: nilai benar, highlight hidup
// (span berwarna ada), tanpa kartu ErrorBoundary, tanpa exception.
async function runProbeScenario(cdp, { name, width, height, mobile }) {
  console.log(`\n== Skenario ${name} (${width}x${height}${mobile ? ' mobile' : ''}) ==`);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: mobile ? 2 : 1,
    mobile,
  });
  const exceptions = [];
  const onException = (p) => {
    exceptions.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? 'exception');
  };
  const onLog = (p) => {
    if (p.entry?.level === 'error') {
      const where = `${p.entry.url ?? ''} ${p.entry.text ?? ''}`;
      if (/favicon/i.test(where)) return;
      exceptions.push(`console.error: ${p.entry.text}`);
    }
  };
  cdp.on('Runtime.exceptionThrown', onException);
  cdp.on('Log.entryAdded', onLog);

  const loadPromise = cdp.waitForEvent('Page.loadEventFired', 20000);
  await cdp.send('Page.navigate', { url: cdp.harnessUrl });
  await loadPromise;
  await waitFor(
    async () => (await cdp.evaluate(`!!document.querySelector('#regression-editor')`)) === true,
    { timeout: 15000, label: 'editor muncul' },
  );
  await cdp.evaluate(`document.querySelector('#regression-editor').focus()`);
  const checks = [];
  const ok = (label, pass, detail = '') => checks.push({ label, pass, detail });
  const PROBE_FN = `(() => { const ta = document.querySelector('#regression-editor'); if (!ta) return { error: 'tidak ada textarea' }; const root = ta.closest('[data-code-editor]'); const spans = root.querySelectorAll('[aria-hidden] span'); let colored = 0; spans.forEach((s) => { if (/text-(violet|emerald|amber|sky|orange)-300/.test(s.className)) colored++; }); return { value: ta.value, taColor: getComputedStyle(ta).color, spanCount: spans.length, colored, eb: document.body.innerText.includes('Terjadi kesalahan') }; })()`;
  const probe = async (label, expectedValue, expectColored) => {
    const m = await cdp.evaluate(PROBE_FN);
    if (m.error) {
      ok(`${label}: editor ada`, false, m.error);
      return;
    }
    ok(`${label}: nilai benar`, m.value === expectedValue, `dapat ${JSON.stringify(m.value)}`);
    ok(`${label}: textarea tetap transparan (desain live-highlight)`, colorAlpha(m.taColor) === 0, `color=${m.taColor}`);
    ok(`${label}: lapisan highlight me-render span`, m.spanCount > 0, `${m.spanCount} span`);
    // 's'..'selec' belum membentuk keyword utuh — span berwarna baru
    // wajib ada sesudah kata "select" lengkap (dan langkah berikutnya).
    if (expectColored) {
      ok(`${label}: highlight berwarna hidup`, m.colored > 0, `${m.colored} span berwarna`);
    }
    ok(`${label}: tanpa ErrorBoundary`, m.eb === false);
  };

  let typed = '';
  for (const ch of 'select') {
    await typeText(cdp, ch);
    typed += ch;
    await sleepMs(60);
    await probe(`ketik "${typed}"`, typed, typed === 'select');
  }
  await pressEnter(cdp);
  await typeText(cdp, '  SELECT');
  await sleepMs(100);
  await probe('baris "  SELECT"', 'select\n  SELECT', true);
  await pressHome(cdp);
  await pressDelete(cdp);
  await pressDelete(cdp);
  await sleepMs(100);
  await probe('hapus 2 spasi awal ("SELECT")', 'select\nSELECT', true);
  await pressHome(cdp);
  await typeText(cdp, '  ');
  await sleepMs(100);
  await probe('tambah 2 spasi awal ("  SELECT")', 'select\n  SELECT', true);
  ok('tanpa exception halaman', exceptions.length === 0, exceptions.slice(0, 3).join(' | '));

  let passed = 0;
  for (const c of checks) {
    console.log(`  ${c.pass ? 'PASS' : 'FAIL'}  ${c.label}${c.detail ? ` — ${c.detail}` : ''}`);
    if (c.pass) passed++;
  }
  console.log(`  -> ${passed}/${checks.length} lolos`);
  return checks.every((c) => c.pass);
}

function resolveChrome() {
  // Chrome adalah paket sistem (/usr) dan HILANG saat VM restart/rebuild —
  // cari di semua lokasi yang dikenal, gagal dengan pesan jelas bila tidak ada.
  // CATATAN: /opt/meta-chromium/chrome SENGAJA tidak ada di daftar —
  // itu browser Muse yang dikelola (kebijakan WebGL Hatch) dan menolak
  // start headless ("Hatch WebGL domain policy is required").
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/opt/google/chrome/chrome',
  ].filter(Boolean);
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {
      // lanjut ke kandidat berikut
    }
  }
  throw new Error(
    'Chrome/Chromium tidak ditemukan. Instal google-chrome-stable dulu ' +
      '(mis. sudo dpkg -i google-chrome-stable_current_amd64.deb dari dl.google.com) ' +
      'atau set env CHROME_PATH.',
  );
}

async function main() {
  const chromePath = resolveChrome();
  const vitePort = await freePort();
  if (vitePort === 3000) throw new Error('port acak jatuh di 3000, batal demi keamanan');
  const vite = spawn('npx', ['vite', '--host', '127.0.0.1', '--port', String(vitePort), '--strictPort', '--bypass-lock'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true, // grup proses sendiri: kill grup mematikan vite + cucunya
  });
  vite.on('error', (err) => {
    console.error(`gagal menjalankan Vite: ${err.message}`);
  });
  let viteOutput = '';
  vite.stdout.on('data', (d) => {
    viteOutput += d;
  });
  vite.stderr.on('data', (d) => {
    viteOutput += d;
  });

  const chromeProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'code-editor-regression-'));
  const chrome = spawn(
    chromePath,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--remote-debugging-port=0',
      `--user-data-dir=${chromeProfile}`,
      '--window-size=390,844',
      'about:blank',
    ],
    { stdio: 'ignore', detached: true }, // grup proses sendiri: kill grup mematikan Chrome + anak-anaknya
  );
  chrome.on('error', (err) => {
    console.error(`gagal menjalankan Chrome (${chromePath}): ${err.message}`);
  });

  let cdp = null;
  try {
    const harnessUrl = `http://127.0.0.1:${vitePort}${HARNESS_PATH}`;
    await waitFor(
      async () => {
        const res = await fetch(harnessUrl);
        return res.ok;
      },
      { timeout: 30000, label: `Vite dev server di :${vitePort}` },
    );
    console.log(`Vite dev server siap di :${vitePort} (bukan :3000)`);

    const devToolsPort = await waitFor(
      () => {
        const f = path.join(chromeProfile, 'DevToolsActivePort');
        if (!fs.existsSync(f)) return null;
        return parseInt(fs.readFileSync(f, 'utf8').split('\n')[0], 10);
      },
      { timeout: 20000, label: 'Chrome DevToolsActivePort' },
    );
    const targets = await (await fetch(`http://127.0.0.1:${devToolsPort}/json/list`)).json();
    const page = targets.find((t) => t.type === 'page');
    if (!page) throw new Error('target page Chrome tidak ditemukan');
    cdp = await CDP.connect(page.webSocketDebuggerUrl);
    cdp.harnessUrl = harnessUrl;
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');

    const probeOk = await runProbeScenario(cdp, {
      name: 'probe-tabrakan-key',
      width: 390,
      height: 844,
      mobile: true,
    });
    const mobileOk = await runScenario(cdp, {
      name: 'mobile',
      width: 390,
      height: 844,
      mobile: true,
      fontSize: '16px',
    });
    const desktopOk = await runScenario(cdp, {
      name: 'desktop',
      width: 1440,
      height: 900,
      mobile: false,
      fontSize: '12px',
    });
    const allOk = probeOk && mobileOk && desktopOk;

    console.log(`\n${allOk ? 'SEMUA SKENARIO LOLOS' : 'ADA SKENARIO GAGAL'}`);
    process.exitCode = allOk ? 0 : 1;
  } catch (err) {
    console.error(`\nERROR: ${err.message}`);
    if (viteOutput) console.error(`--- output Vite ---\n${viteOutput.slice(-2000)}`);
    process.exitCode = 1;
  } finally {
    if (cdp) cdp.close();
    // Matikan SELURUH grup proses (anak + cucu ikut mati); kill anak saja
    // meninggalkan vite/chrome yatim yang menahan pipe stdio sehingga
    // proses node ini tidak pernah keluar.
    for (const child of [chrome, vite]) {
      try {
        if (child.pid) process.kill(-child.pid, 'SIGKILL');
      } catch {
        try {
          child.kill('SIGKILL');
        } catch {
          // sudah mati
        }
      }
    }
    fs.rmSync(chromeProfile, { recursive: true, force: true });
  }
  // Keluar eksplisit: jangan andalkan event loop kosong (pipe/process
  // anak yang nyangkut tidak boleh menahan skrip tes).
  process.exit(process.exitCode ?? 0);
}

main();
