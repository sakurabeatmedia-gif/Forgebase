import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../../lib/api';
import { Button, Card, CodeBlock, CodeEditor, ErrorBox, Input, Spinner, labelCls } from '../../components/ui';

// Light theme: the shared ui.tsx primitives are dark and owned elsewhere, so
// this page overrides them per element (Tailwind v4 `!` wins over the base
// classes). CodeBlock/CodeEditor stay dark on purpose.
const cardCls = 'rounded-xl! border-zinc-200! bg-white! shadow-sm';
const inputLight =
  'bg-white! border-zinc-300! text-zinc-900! placeholder-zinc-400! focus:border-violet-500! focus:ring-violet-500!';
const btnPrimaryLight = 'bg-violet-600! hover:bg-violet-700!';
const btnSecondaryLight = 'bg-white! border-zinc-300! text-zinc-700! hover:bg-zinc-50!';
const btnDangerLight = 'bg-red-100! border-red-200! text-red-700! hover:bg-red-200!';
const lblCls = `${labelCls} text-zinc-500!`;

interface SqlResult {
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
}

interface SavedQuery {
  id: string;
  project_ref: string | null;
  name: string;
  sql: string;
  created_at: string;
}

const EXAMPLE = `SELECT id, title, done, created_at FROM todos ORDER BY created_at DESC LIMIT 20`;

export default function SqlTab({ ref }: { ref: string }) {
  const [sql, setSql] = useState(EXAMPLE);
  const [allowWrite, setAllowWrite] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SqlResult | null>(null);
  const [history, setHistory] = useState<
    { sql: string; at: string; ok: boolean; rowCount: number | null; error: string | null }[]
  >([]);
  const [saved, setSaved] = useState<SavedQuery[]>([]);
  const [savedLoading, setSavedLoading] = useState(true);
  const [savedError, setSavedError] = useState<string | null>(null);
  const [saveName, setSaveName] = useState('');
  const [saving, setSaving] = useState(false);

  const loadSaved = useCallback(async () => {
    setSavedLoading(true);
    setSavedError(null);
    try {
      setSaved(await api<SavedQuery[]>(`/api/v1/saved-queries?project_ref=${encodeURIComponent(ref)}`));
    } catch (err) {
      setSavedError(err instanceof Error ? err.message : 'Failed to load saved queries');
    } finally {
      setSavedLoading(false);
    }
  }, [ref]);

  useEffect(() => {
    loadSaved();
  }, [loadSaved]);

  async function saveQuery(e: FormEvent) {
    e.preventDefault();
    if (!saveName.trim() || !sql.trim()) return;
    setSaving(true);
    setSavedError(null);
    try {
      await api('/api/v1/saved-queries', {
        method: 'POST',
        body: { name: saveName.trim(), sql, project_ref: ref },
      });
      setSaveName('');
      await loadSaved();
    } catch (err) {
      setSavedError(err instanceof Error ? err.message : 'Failed to save query');
    } finally {
      setSaving(false);
    }
  }

  async function deleteSaved(id: string) {
    if (!window.confirm('Delete this saved query?')) return;
    try {
      await api(`/api/v1/saved-queries/${id}`, { method: 'DELETE' });
      await loadSaved();
    } catch (err) {
      setSavedError(err instanceof Error ? err.message : 'Failed to delete saved query');
    }
  }

  async function run(e: FormEvent) {
    e.preventDefault();
    if (!sql.trim()) return;
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const res = await api<SqlResult>('/api/v1/sql', {
        method: 'POST',
        body: { sql, allowWrite, projectRef: ref },
      });
      setResult(res);
      setHistory((h) =>
        [{ sql, at: new Date().toLocaleTimeString(), ok: true, rowCount: res.rowCount, error: null }, ...h].slice(0, 20),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Query failed';
      setError(msg);
      setHistory((h) =>
        [{ sql, at: new Date().toLocaleTimeString(), ok: false, rowCount: null, error: msg }, ...h].slice(0, 20),
      );
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card className={cardCls}>
        <h2 className="mb-1 text-sm font-semibold text-zinc-900">Saved queries</h2>
        <p className="mb-3 text-xs leading-relaxed text-zinc-500">
          Click one to load it into the editor.
        </p>
        <ErrorBox error={savedError} />
        {savedLoading ? (
          <Spinner label="Loading saved queries…" />
        ) : saved.length === 0 ? (
          <p className="mb-3 text-sm text-zinc-500">No saved queries for this project yet.</p>
        ) : (
          <ul className="mb-3 space-y-1">
            {saved.map((q) => (
              <li key={q.id} className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 px-3 py-2 text-sm">
                <button
                  type="button"
                  onClick={() => setSql(q.sql)}
                  className="min-w-0 flex-1 text-left"
                  title="Load into the editor"
                >
                  <span className="block truncate font-mono text-xs text-zinc-700">{q.name}</span>
                  <span className="block truncate font-mono text-xs text-zinc-500">{q.sql}</span>
                </button>
                <span className="flex shrink-0 gap-2">
                  <Button variant="secondary" onClick={() => { setSql(q.sql); }} className={btnSecondaryLight}>
                    Load
                  </Button>
                  <Button variant="danger" onClick={() => deleteSaved(q.id)} className={btnDangerLight}>Delete</Button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={saveQuery} className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <label className={lblCls} htmlFor="save-name">Save current query as</label>
            <Input id="save-name" value={saveName} onChange={(e) => setSaveName(e.target.value)} placeholder="e.g. Recent todos"  className={inputLight} />
          </div>
          <Button type="submit" disabled={saving || !saveName.trim() || !sql.trim()} className={btnPrimaryLight}>
            {saving ? 'Saving…' : 'Save query'}
          </Button>
        </form>
      </Card>

      <Card className={cardCls}>
        <h2 className="mb-1 text-sm font-semibold text-zinc-900">SQL editor</h2>
        <p className="mb-4 text-xs leading-relaxed text-zinc-500">
          Table names can be written unqualified. <code className="font-mono">SELECT</code> /{' '}
          <code className="font-mono">WITH</code> run read-only — writes need the checkbox below.
          One statement per run, max 1000 rows.
        </p>
        <form onSubmit={run} className="space-y-3">
          <div>
            <label className={lblCls} htmlFor="sql-query">SQL</label>
            <CodeEditor id="sql-query" rows={12} lang="sql" value={sql} onChange={setSql} />
          </div>
          <label className="flex items-center gap-2 text-sm text-zinc-600">
            <input type="checkbox" checked={allowWrite} onChange={(e) => setAllowWrite(e.target.checked)} />
            Allow writes / DDL (INSERT, UPDATE, DELETE, CREATE TABLE, …)
          </label>
          <div className="flex gap-2">
            <Button type="submit" disabled={running || !sql.trim()} className={btnPrimaryLight}>
              {running ? 'Running…' : 'Run query'}
            </Button>
            <Button variant="secondary" onClick={() => setSql(EXAMPLE)} className={btnSecondaryLight}>
              Reset example
            </Button>
          </div>
          <ErrorBox error={error} />
        </form>
      </Card>

      {result !== null && (
        <Card className={cardCls}>
          <h2 className="mb-3 text-sm font-semibold text-zinc-900">
            Result <span className="ml-2 text-xs font-normal text-zinc-500">{result.rowCount} row(s)</span>
          </h2>
          {result.rows.length === 0 ? (
            <p className="text-sm text-zinc-500">
              Query ran successfully and returned no rows.
              {result.columns.length > 0 && ` Columns: ${result.columns.join(', ')}.`}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-xs uppercase text-zinc-500">
                    {result.columns.map((c) => (
                      <th key={c} className="px-2 py-2 font-medium">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, i) => (
                    <tr key={i} className="border-b border-zinc-100">
                      {result.columns.map((c) => (
                        <td key={c} className="max-w-xs truncate px-2 py-2 font-mono text-xs text-zinc-700">
                          {typeof row[c] === 'object' ? JSON.stringify(row[c]) : String(row[c] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <details className="mt-3">
            <summary className="cursor-pointer text-xs text-zinc-500">Raw JSON</summary>
            <div className="mt-2">
              <CodeBlock code={JSON.stringify(result.rows, null, 2)} lang="json" />
            </div>
          </details>
        </Card>
      )}

      {history.length > 0 && (
        <Card className={cardCls}>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900">Run history</h2>
            <Button variant="secondary" onClick={() => setHistory([])} className={btnSecondaryLight}>
              Clear
            </Button>
          </div>
          <ul className="space-y-1">
            {history.map((h, i) => (
              <li key={`${h.at}-${i}`}>
                <button
                  type="button"
                  onClick={() => setSql(h.sql)}
                  className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-zinc-50"
                  title="Load this query back into the editor"
                >
                  <span className={`mr-2 rounded-full px-2 py-0.5 font-mono text-xs font-medium ${h.ok ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                    {h.ok ? `OK${h.rowCount !== null ? ` · ${h.rowCount} row(s)` : ''}` : 'ERROR'}
                  </span>
                  <span className="font-mono text-xs text-zinc-700">{h.sql}</span>
                  <span className="ml-2 text-xs text-zinc-500">{h.at}</span>
                  {h.error && <span className="block truncate font-mono text-xs text-red-700">{h.error}</span>}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
