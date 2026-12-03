import { memo, useRef, useState, type ReactNode, type ButtonHTMLAttributes, type InputHTMLAttributes, type TextareaHTMLAttributes, type SelectHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent } from 'react';

// Small shared UI primitives — light content theme (code blocks stay dark).

export const btnPrimary =
  'inline-flex items-center justify-center gap-2 rounded-md bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50 disabled:cursor-not-allowed';
export const btnSecondary =
  'inline-flex items-center justify-center gap-2 rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 disabled:cursor-not-allowed';
export const btnDanger =
  'inline-flex items-center justify-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed';
export const btnGhost =
  'inline-flex items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-50';
export const btnGhostDark =
  'inline-flex items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium text-zinc-300 hover:bg-white/10 disabled:opacity-50';
export const inputCls =
  'w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder-zinc-400 outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-500';
export const inputClsDark =
  'w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-violet-500 focus:ring-1 focus:ring-violet-500';
export const labelCls = 'block text-xs font-medium uppercase tracking-wide text-zinc-500 mb-1';
export const labelClsDark = 'block text-xs font-medium uppercase tracking-wide text-zinc-400 mb-1';

// Login page stays dark: pass tone="dark" to use the dark input/card.
export type Tone = 'light' | 'dark';

export function Button(props: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'ghostDark' }) {
  const { variant = 'primary', className = '', ...rest } = props;
  const base =
    variant === 'primary'
      ? btnPrimary
      : variant === 'secondary'
        ? btnSecondary
        : variant === 'danger'
          ? btnDanger
          : variant === 'ghostDark'
            ? btnGhostDark
            : btnGhost;
  return <button type="button" className={`${base} ${className}`} {...rest} />;
}

export function Input(props: InputHTMLAttributes<HTMLInputElement> & { tone?: Tone }) {
  const { tone = 'light', ...rest } = props;
  return <input {...rest} className={`${tone === 'dark' ? inputClsDark : inputCls} ${props.className ?? ''}`} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement> & { tone?: Tone }) {
  const { tone = 'light', ...rest } = props;
  return <textarea {...rest} className={`${tone === 'dark' ? inputClsDark : inputCls} font-mono ${props.className ?? ''}`} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement> & { tone?: Tone }) {
  const { tone = 'light', ...rest } = props;
  return <select {...rest} className={`${tone === 'dark' ? inputClsDark : inputCls} ${props.className ?? ''}`} />;
}

export function Card({ children, className = '', tone = 'light' }: { children: ReactNode; className?: string; tone?: Tone }) {
  return tone === 'dark' ? (
    <div className={`rounded-xl border border-zinc-800 bg-zinc-900 p-5 ${className}`}>{children}</div>
  ) : (
    <div className={`rounded-xl border border-zinc-200 bg-white p-5 shadow-sm ${className}`}>{children}</div>
  );
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-zinc-500">
      <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-zinc-300 border-t-violet-600" />
      {label}
    </div>
  );
}

export function ErrorBox({ error }: { error: Error | string | null | undefined }) {
  if (!error) return null;
  const message = typeof error === 'string' ? error : error.message;
  return (
    <div className="rounded-md border border-red-200 bg-red-100 px-3 py-2 text-sm text-red-700">
      <span className="font-medium">Error: </span>
      <span className="font-mono break-all">{message}</span>
    </div>
  );
}

export function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={btnGhost}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* clipboard unavailable */
        }
      }}
    >
      {copied ? 'Copied' : label}
    </button>
  );
}

// --- Lightweight syntax highlighting (no new dependencies) -----------------
// Regex-based tokeniser: each language has one combined pattern; the first
// capture group that matched decides the token colour. Plain text between
// matches keeps the default code colour.

const SQL_KEYWORDS =
  'SELECT|FROM|WHERE|AND|OR|NOT|NULL|INSERT|INTO|VALUES|UPDATE|SET|DELETE|CREATE|TABLE|ALTER|ADD|COLUMN|DROP|INDEX|ON|AS|ORDER|BY|DESC|ASC|LIMIT|OFFSET|JOIN|LEFT|RIGHT|INNER|OUTER|GROUP|HAVING|DISTINCT|PRIMARY|KEY|REFERENCES|DEFAULT|CHECK|UNIQUE|BEGIN|COMMIT|TRANSACTION|WITH|CASE|WHEN|THEN|ELSE|END|LIKE|IN|IS|BETWEEN|EXISTS|UNION|ALL|RETURNING|GRANT|REVOKE|DECLARE|FUNCTION|LANGUAGE|RETURNS|RETURN|PERFORM|RAISE|LOOP|EXCEPTION|TRIGGER|VIEW|SEQUENCE|SCHEMA|EXTENSION|POLICY|ROLE|OWNER|IF|ELSIF';

interface HighlighterSpec {
  pattern: RegExp;
  classes: (string | null)[];
}

const HIGHLIGHTERS: Record<string, HighlighterSpec> = {
  sql: {
    pattern: new RegExp(
      `(--[^\\n]*)|('(?:[^']|'')*')|(\\b\\d+(?:\\.\\d+)?\\b)|(\\b(?:${SQL_KEYWORDS})\\b)`,
      'gi',
    ),
    classes: ['text-zinc-500 italic', 'text-emerald-300', 'text-amber-300', 'text-violet-300'],
  },
  json: {
    pattern: /("(?:[^"\\]|\\.)*")(?=\s*:)|("(?:[^"\\]|\\.)*")|(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|(\b(?:true|false|null)\b)/g,
    classes: ['text-sky-300', 'text-emerald-300', 'text-amber-300', 'text-orange-300'],
  },
  bash: {
    pattern: /(#[^\n]*)|("(?:[^"\\]|\\.)*"|'(?:[^']*)')|(https?:\/\/[^\s"'\\]+)|(<[^>\n]*>)|(--?[A-Za-z][\w-]*)|(\bcurl\b)/g,
    classes: [
      'text-zinc-500 italic',
      'text-emerald-300',
      'text-sky-300',
      'text-amber-300',
      'text-amber-300',
      'text-teal-300',
    ],
  },
  graphql: {
    pattern: /(#[^\n]*)|("(?:[^"\\]|\\.)*")|(-?\b\d+(?:\.\d+)?\b)|(\b(?:query|mutation|fragment|on|true|false|null)\b)|([_A-Za-z][\w]*(?=\s*\())/g,
    classes: ['text-zinc-500 italic', 'text-emerald-300', 'text-amber-300', 'text-violet-300', 'text-sky-300'],
  },
  javascript: {
    pattern: new RegExp(
      `(\\/\\/[^\\n]*)|("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'|` +
        '`(?:[^`\\\\]|\\\\.)*`' +
        `)|(\\b\\d+(?:\\.\\d+)?\\b)|(\\b(?:const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|new|typeof|instanceof|in|of|try|catch|finally|throw|class|extends|super|this|import|from|export|default|async|await|null|undefined|true|false|void|delete)\\b)|([_A-Za-z][\\w]*(?=\\s*\\())`,
      'g',
    ),
    classes: ['text-zinc-500 italic', 'text-emerald-300', 'text-amber-300', 'text-violet-300', 'text-sky-300'],
  },
  html: {
    pattern: /(<!--[^>]*-->)|(<\/?[A-Za-z][\w-]*)|("(?:[^"\\]|\\.)*"|'(?:[^']*)')|(\{\{[^}]*\}\})|([\w-]+)(?=\s*=)/g,
    classes: ['text-zinc-500 italic', 'text-sky-300', 'text-emerald-300', 'text-amber-300', 'text-violet-300'],
  },
};

function highlightLine(line: string, lang: string): ReactNode[] {
  const spec = HIGHLIGHTERS[lang];
  if (!spec || line === '') return [line];
  const nodes: ReactNode[] = [];
  let last = 0;
  let key = 0;
  spec.pattern.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = spec.pattern.exec(line)) !== null) {
    // SEMUA anak harus punya key unik yang tidak bertabrakan: segmen teks
    // polos DIBUNGKUS <span key={`t${key}`}> dan token highlight
    // <span key={`s${key}`}>.
    //
    // AKAR MASALAH crash "Failed to execute 'removeChild' on 'Node'"
    // (ErrorBoundary di HP user, 2026-12-02 23:14 WIB): sebelumnya segmen
    // teks polos dikembalikan sebagai string TANPA key, sementara span
    // highlight memakai key={0,1,2,...} yang dihitung ulang per baris.
    // Di rekonsiliasi array React 19, string tanpa key dicocokkan lewat
    // INDEX, span lewat KEY — begitu satu baris diawali teks polos lalu
    // token highlight (mis. "  SELECT": teks di indeks 0 + span key=0),
    // key 0 dan indeks 0 BERTABRAKAN di mapRemainingChildren: satu fiber
    // menimpa yang lain di map, React kehilangan jejak satu node DOM di
    // dalam <div> baris, dan commit berikutnya memanggil removeChild
    // pada node yang sudah bukan anak dari parent-nya → render throw →
    // seluruh aplikasi unmount (layar hitam) / ErrorBoundary. Pemicunya
    // tepat saat bentuk token satu baris berubah — mis. ketikan huruf
    // pertama yang mengubah "sel" (teks polos) menjadi "select"
    // (keyword), atau spasi di awal baris ditambah/dihapus — persis
    // gejala "sesudah 1 huruf teks jadi gelap" lalu crash. Dengan semua
    // anak ber-key string ber-prefix tipe, tabrakan itu mustahil.
    if (m.index > last) {
      nodes.push(<span key={`t${key}`}>{line.slice(last, m.index)}</span>);
    }
    key++;
    let cls: string | null = null;
    for (let g = 1; g < m.length; g++) {
      if (m[g] !== undefined) {
        cls = spec.classes[g - 1];
        break;
      }
    }
    nodes.push(
      <span key={`s${key}`} className={cls ?? undefined}>
        {m[0]}
      </span>,
    );
    key++;
    last = m.index + m[0].length;
    if (m[0].length === 0) spec.pattern.lastIndex++;
  }
  if (last < line.length) nodes.push(<span key={`t${key}`}>{line.slice(last)}</span>);
  return nodes;
}

const LANG_LABELS: Record<string, string> = {
  sql: 'SQL',
  json: 'JSON',
  bash: 'bash',
  graphql: 'GraphQL',
  javascript: 'JavaScript',
  html: 'HTML',
  text: 'text',
};

export function CodeBlock({
  code,
  lang = '',
  showLineNumbers = true,
  title,
}: {
  code: string;
  lang?: string;
  showLineNumbers?: boolean;
  title?: string;
}) {
  const [copied, setCopied] = useState(false);
  // Drop a single trailing newline so it does not render as an empty line.
  const lines = code.replace(/\n$/, '').split('\n');
  const label = title ?? LANG_LABELS[lang] ?? (lang || 'code');

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // Fallback for contexts without clipboard permission.
      const ta = document.createElement('textarea');
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        /* copy unavailable */
      }
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    // translate="no" + notranslate: jangan biarkan Chrome Translate
    // memutasi subtree <pre> highlight milik React — mutasi DOM eksternal
    // di dalam <pre> adalah pemicu crash "Failed to execute 'removeChild'
    // on 'Node'" yang terbukti di ronde 4 (REPRO S11D/S11C). Lihat juga
    // index.html (seluruh dashboard) — ini lapis pertahanan per-komponen.
    <div
      translate="no"
      className="notranslate overflow-hidden rounded-lg border border-zinc-800 bg-[#0a0a0c]"
    >
      <div className="flex items-center justify-between border-b border-zinc-800/80 bg-zinc-900/70 px-3 py-1.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">{label}</span>
        <button
          type="button"
          onClick={copy}
          className="rounded px-2 py-0.5 text-[11px] font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="max-h-[480px] overflow-auto">
        <div className="flex min-w-max py-3">
          {showLineNumbers && (
            <div aria-hidden="true" className="select-none pr-3 pl-3 text-right text-zinc-600">
              {lines.map((_, i) => (
                <div key={i} className="font-mono text-xs leading-6">
                  {i + 1}
                </div>
              ))}
            </div>
          )}
          <div className="min-w-0 flex-1 pr-4 font-mono text-xs leading-6 whitespace-pre text-zinc-200">
            {lines.map((line, i) => (
              <div key={i} className="whitespace-pre">
                {line === '' ? '\u00a0' : highlightLine(line, lang)}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function looksLikeJson(value: string): boolean {
  const v = value.trimStart();
  return v.startsWith('{') || v.startsWith('[');
}

// --- Code editor: highlight syntax LANGSUNG saat mengetik -----------------
// RONDE 5 (Tim Console Polish, 2026-12-04): editor lama menampilkan
// textarea POLOS saat mengetik — highlight baru muncul sesudah pengguna
// menekan tombol "Highlight" (mode pratinjau terpisah). Dari sudut pandang
// pengguna itu tetap "kotak polos": field kode harus berupa code block
// gelap DENGAN syntax highlighting, bukan kotak polos.
//
// DESAIN BARU (live highlight): SATU textarea transparan (teksnya
// transparent, caret tetap terlihat) ditumpuk DI ATAS lapisan highlight
// (<div> + highlightLine, pola yang sama dengan CodeBlock yang sudah
// terbukti aman di produksi). Yang terlihat pengguna SELALU teks
// berwarna — mengetik, paste, hapus, Tab, scroll: highlight ikut
// berubah tiap keystroke. Tidak ada lagi toggle Highlight/Edit.
//
// MENGAPA INI AMAN (pelajaran ronde 4, crash removeChild 2026-12-02):
//   1. Akar crash sudah diperbaiki: highlightLine kini memberi SEMUA anak
//      key ber-prefix tipe (t…/s…) — tidak ada lagi campuran string tanpa
//      key + span ber-key yang membuat rekonsiliasi React kehilangan node.
//      Tiap baris dibungkus komponen memo (HighlightLineView) supaya tiap
//      keystroke hanya me-render ulang baris yang teksnya berubah.
//   2. Scroll handler HANYA menulis style.transform pada lapisan
//      highlight + gutter (style saja, bukan struktur DOM) dan TIDAK
//      PERNAH memanggil setState — tidak ada yang bisa balapan dengan
//      render ketikan, termasuk burst scroll keyboard virtual.
//   3. translate="no" + notranslate di root + <html>: Chrome Translate
//      tidak boleh memutasi subtree highlight milik React.
//   4. Lapisan highlight aria-hidden + pointer-events-none: pembaca layar
//      dan semua event tetap lewat textarea (satu-satunya elemen
//      interaktif), jadi tidak ada perebutan fokus/scroll.
// Penyelarasan piksel: textarea dan lapisan highlight memakai METRIK
// IDENTIK — font, ukuran, line-height, padding, tabSize, white-space —
// sehingga tiap karakter highlight tepat berada di bawah karakter yang
// diketik. Gutter tetap di luar scroller (translateY saja, seperti
// sebelumnya) supaya nomor baris tidak ikut scroll horizontal.
// Tab tetap menyisipkan dua spasi, bukan pindah fokus.

const CODE_LINE_HEIGHT = 24; // leading-6 — 24px per baris, cocok untuk text 16px (mobile) maupun text-xs (desktop)

// 16px di viewport kecil (ambang auto-zoom iOS Safari) dan text-xs di sm+;
// leading tetap 6 (24px) supaya CODE_LINE_HEIGHT tetap cocok.
const CODE_FONT_CLS = 'font-mono text-[16px] leading-6 sm:text-xs sm:leading-6';

// Satu baris highlight, di-memo supaya tiap keystroke hanya me-render
// ulang baris yang teksnya berubah (bukan seluruh dokumen).
const HighlightLineView = memo(function HighlightLineView({ line, lang }: { line: string; lang: string }) {
  return <>{highlightLine(line, lang)}</>;
});

export function CodeEditor({
  id,
  value,
  onChange,
  lang = 'text',
  rows = 6,
  placeholder,
  className = '',
  disabled,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  lang?: string;
  rows?: number;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}) {
  const lines = value.split('\n');
  const label = LANG_LABELS[lang] ?? (lang || 'code');
  const height = rows * CODE_LINE_HEIGHT + 24; // + py-3 top/bottom padding
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const highlightRef = useRef<HTMLDivElement | null>(null);

  function handleTab(e: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    const ta = e.currentTarget;
    const start = ta.selectionStart ?? 0;
    const end = ta.selectionEnd ?? 0;
    onChange(value.slice(0, start) + '  ' + value.slice(end));
    // Restore the caret after React re-renders with the new value.
    requestAnimationFrame(() => {
      ta.selectionStart = ta.selectionEnd = start + 2;
    });
  }

  // Sinkronisasi scroll highlight + gutter: HANYA menulis style.transform
  // (bukan struktur DOM) dan TIDAK PERNAH setState — aman dipanggil di
  // tengah burst scroll keyboard virtual sekalipun.
  function handleScroll(e: React.UIEvent<HTMLTextAreaElement>) {
    const ta = e.currentTarget;
    if (highlightRef.current) {
      highlightRef.current.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`;
    }
    if (gutterRef.current) {
      gutterRef.current.style.transform = `translateY(${-ta.scrollTop}px)`;
    }
  }

  return (
    // translate="no" + notranslate: jangan biarkan Chrome Translate
    // memutasi DOM di dalam editor — textarea tidak punya anak DOM sehingga
    // aman, tapi gutter + lapisan highlight dikelola React; mutasi
    // eksternal di sana adalah pemicu crash "Failed to execute 'removeChild'
    // on 'Node'" yang terbukti di ronde 4 (REPRO S11D/S11C). Lihat juga
    // index.html (seluruh dashboard) — ini lapis pertahanan per-komponen.
    // data-code-editor: penanda untuk tes regresi (CDP mencari root editor).
    <div
      translate="no"
      data-code-editor={lang}
      className={`notranslate overflow-hidden rounded-lg border border-zinc-800 bg-[#0a0a0c] focus-within:border-violet-500 focus-within:ring-1 focus-within:ring-violet-500 ${className}`}
    >
      <div className="flex items-center justify-between border-b border-zinc-800/80 bg-zinc-900/70 px-3 py-1.5">
        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">{label}</span>
        <span className="text-[11px] text-zinc-600">
          {lines.length} {lines.length === 1 ? 'line' : 'lines'}
        </span>
      </div>
      <div className="flex" style={{ height }}>
        <div
          aria-hidden="true"
          className="shrink-0 select-none overflow-hidden bg-[#0a0a0c] py-3 text-right text-zinc-600"
        >
          <div ref={gutterRef} className={`min-w-[3ch] pr-3 pl-3 will-change-transform ${CODE_FONT_CLS}`}>
            {lines.map((_, i) => (
              <div key={i}>{i + 1}</div>
            ))}
          </div>
        </div>
        <div className="relative min-w-0 flex-1 overflow-hidden">
          {/* Lapisan highlight (di bawah textarea, tidak interaktif):
              metriknya IDENTIK dengan textarea di bawah (font, padding,
              tabSize, white-space) supaya tiap karakter berwarna tepat
              berada di bawah karakter yang diketik. */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <div ref={highlightRef} className="flex min-w-max will-change-transform">
              <div
                className={`min-w-0 flex-1 py-3 pr-4 pl-3 whitespace-pre text-zinc-200 ${CODE_FONT_CLS}`}
                style={{ tabSize: 2 }}
              >
                {lines.map((line, i) => (
                  <div key={i} className="whitespace-pre">
                    {line === '' ? '\u00a0' : <HighlightLineView line={line} lang={lang} />}
                  </div>
                ))}
              </div>
            </div>
          </div>
          <textarea
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleTab}
            onScroll={handleScroll}
            rows={rows}
            wrap="off"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            placeholder={placeholder}
            disabled={disabled}
            className={`absolute inset-0 h-full w-full resize-none overflow-auto bg-transparent py-3 pr-4 pl-3 whitespace-pre text-transparent caret-white outline-none placeholder:text-zinc-500 selection:bg-violet-500/30 ${CODE_FONT_CLS}`}
            style={{ tabSize: 2 }}
          />
        </div>
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold text-zinc-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-zinc-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
