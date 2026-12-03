// Logs & Errors — the REAL stored logs (no live tail, no generated
// lines): edge-function console output (forge.function_logs) and the
// audit log (forge.audit_log), both newest first, paginated, with
// server-side filters. The Errors tab is the same function-log
// endpoint filtered to level=error, with the full message per entry.

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../../lib/api';
import { Button, Card, ErrorBox, Input, Select, Spinner, labelCls } from '../../components/ui';

interface FunctionLogRow {
  id: string;
  invocation_id: string;
  slug: string;
  trigger: string;
  level: string;
  message: string;
  created_at: string;
}

interface AuditLogRow {
  id: string;
  console_email: string;
  action: string;
  project_ref: string;
  details: Record<string, unknown>;
  created_at: string;
}

interface LogsResponse<T> {
  type: string;
  data: T[];
  count: number;
  limit: number;
  offset: number;
}

const PAGE_SIZE = 50;

type Tab = 'function' | 'audit' | 'errors';

export default function LogsPage({ ref }: { ref: string }) {
  const [type, setType] = useState<Tab>('function');
  const [logs, setLogs] = useState<FunctionLogRow[]>([]);
  const [audit, setAudit] = useState<AuditLogRow[]>([]);
  const [errors, setErrors] = useState<FunctionLogRow[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Function-log filters: inputs are typed freely, applied on submit
  // (server-side, via the logs endpoint).
  const [fnSlugInput, setFnSlugInput] = useState('');
  const [fnSlug, setFnSlug] = useState('');
  const [fnLevel, setFnLevel] = useState('');
  const [fnTrigger, setFnTrigger] = useState('');
  // Audit-log filters (same pattern).
  const [auditActionInput, setAuditActionInput] = useState('');
  const [auditAction, setAuditAction] = useState('');
  const [auditEmailInput, setAuditEmailInput] = useState('');
  const [auditEmail, setAuditEmail] = useState('');
  // Errors-tab text filter (client-side, over the fetched error rows).
  const [errorFilter, setErrorFilter] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('limit', String(PAGE_SIZE));
      params.set('offset', String(page * PAGE_SIZE));
      if (type === 'function') {
        params.set('type', 'function');
        if (fnSlug.trim()) params.set('function', fnSlug.trim());
        if (fnLevel) params.set('level', fnLevel);
        if (fnTrigger) params.set('trigger', fnTrigger);
        const res = await api<LogsResponse<FunctionLogRow>>(`/api/v1/${ref}/logs?${params.toString()}`);
        setLogs(res.data ?? []);
        setCount(res.count ?? 0);
      } else if (type === 'audit') {
        params.set('type', 'audit');
        if (auditAction.trim()) params.set('action', auditAction.trim());
        if (auditEmail.trim()) params.set('console_email', auditEmail.trim());
        const res = await api<LogsResponse<AuditLogRow>>(`/api/v1/${ref}/logs?${params.toString()}`);
        setAudit(res.data ?? []);
        setCount(res.count ?? 0);
      } else {
        // Errors: same function-log endpoint, server-side level=error.
        // Audit rows carry no error status, so they are not error sources.
        params.set('type', 'function');
        params.set('level', 'error');
        const res = await api<LogsResponse<FunctionLogRow>>(`/api/v1/${ref}/logs?${params.toString()}`);
        setErrors(res.data ?? []);
        setCount(res.count ?? 0);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load logs');
    } finally {
      setLoading(false);
    }
  }, [ref, type, page, fnSlug, fnLevel, fnTrigger, auditAction, auditEmail]);

  useEffect(() => {
    load();
  }, [load]);

  function applyFilters(e: FormEvent) {
    e.preventDefault();
    setPage(0);
    setFnSlug(fnSlugInput);
    setAuditAction(auditActionInput);
    setAuditEmail(auditEmailInput);
    // The load effect re-runs when the applied filter state changes.
  }

  function switchType(next: Tab) {
    setType(next);
    setPage(0);
    setFnSlugInput('');
    setFnSlug('');
    setFnLevel('');
    setFnTrigger('');
    setAuditActionInput('');
    setAuditAction('');
    setAuditEmailInput('');
    setAuditEmail('');
    setErrorFilter('');
  }

  const errorQuery = errorFilter.trim().toLowerCase();
  const shownErrors = errorQuery
    ? errors.filter(
        (l) =>
          l.message.toLowerCase().includes(errorQuery) ||
          l.slug.toLowerCase().includes(errorQuery),
      )
    : errors;

  const tabs: { id: Tab; label: string }[] = [
    { id: 'function', label: 'Logs' },
    { id: 'errors', label: 'Errors' },
    { id: 'audit', label: 'Audit log' },
  ];

  return (
    <div className="space-y-6">
      <Card className="border-zinc-200 bg-white shadow-sm">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {tabs.map((t) => (
            <Button
              key={t.id}
              variant={type === t.id ? 'primary' : 'secondary'}
              onClick={() => switchType(t.id)}
            >
              {t.label}
            </Button>
          ))}
          <span className="ml-auto text-xs text-zinc-500">
            {type === 'errors' ? `${count} errors total` : `${count} entries total`}
          </span>
          <Button variant="secondary" onClick={load} disabled={loading}>
            Refresh
          </Button>
        </div>
        {type !== 'errors' ? (
          <form onSubmit={applyFilters} className="mb-3 flex flex-wrap items-end gap-2">
            {type === 'function' ? (
              <>
                <div>
                  <label className={labelCls} htmlFor="logs-function">Function slug</label>
                  <Input id="logs-function" value={fnSlugInput} onChange={(e) => setFnSlugInput(e.target.value)} placeholder="e.g. hello" className="bg-white border-zinc-300 text-zinc-900" />
                </div>
                <div>
                  <label className={labelCls} htmlFor="logs-level">Level</label>
                  <Select id="logs-level" value={fnLevel} onChange={(e) => setFnLevel(e.target.value)} className="bg-white border-zinc-300 text-zinc-900">
                    <option value="">— any —</option>
                    <option value="info">info</option>
                    <option value="error">error</option>
                  </Select>
                </div>
                <div>
                  <label className={labelCls} htmlFor="logs-trigger">Trigger</label>
                  <Select id="logs-trigger" value={fnTrigger} onChange={(e) => setFnTrigger(e.target.value)} className="bg-white border-zinc-300 text-zinc-900">
                    <option value="">— any —</option>
                    <option value="manual">manual</option>
                    <option value="cron">cron</option>
                    <option value="hook">hook</option>
                  </Select>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className={labelCls} htmlFor="logs-action">Action</label>
                  <Input id="logs-action" value={auditActionInput} onChange={(e) => setAuditActionInput(e.target.value)} placeholder="e.g. table.create" className="bg-white border-zinc-300 text-zinc-900" />
                </div>
                <div>
                  <label className={labelCls} htmlFor="logs-email">User email</label>
                  <Input id="logs-email" value={auditEmailInput} onChange={(e) => setAuditEmailInput(e.target.value)} placeholder="user@example.com" className="bg-white border-zinc-300 text-zinc-900" />
                </div>
              </>
            )}
            <Button type="submit" disabled={loading}>
              Apply filters
            </Button>
          </form>
        ) : (
          <div className="mb-3 flex flex-wrap items-end gap-2">
            <div>
              <label className={labelCls} htmlFor="logs-error-filter">Filter errors</label>
              <Input
                id="logs-error-filter"
                value={errorFilter}
                onChange={(e) => setErrorFilter(e.target.value)}
                placeholder="Search message or function…"
                className="bg-white border-zinc-300 text-zinc-900"
              />
            </div>
          </div>
        )}
        <ErrorBox error={error} />
        {loading ? (
          <Spinner label="Loading logs…" />
        ) : type === 'function' ? (
          logs.length === 0 ? (
            <p className="text-sm text-zinc-500">No function logs match these filters.</p>
          ) : (
            <ul className="space-y-1">
              {logs.map((l) => (
                <li key={l.id} className="rounded-md border border-zinc-200 px-3 py-2 font-mono text-xs">
                  <span className="text-zinc-500">{new Date(l.created_at).toLocaleString()}</span>{' '}
                  <span className="text-zinc-700">{l.slug}</span>{' '}
                  <span className="text-zinc-500">· {l.trigger}</span>{' '}
                  <span className={l.level === 'error' ? 'font-semibold text-red-600' : 'text-zinc-500'}>
                    {l.level}
                  </span>
                  <span className="block whitespace-pre-wrap break-words text-zinc-700">{l.message}</span>
                </li>
              ))}
            </ul>
          )
        ) : type === 'errors' ? (
          shownErrors.length === 0 ? (
            <p className="text-sm text-zinc-500">Belum ada error tercatat.</p>
          ) : (
            <ul className="space-y-1">
              {shownErrors.map((l) => (
                <li key={l.id} className="rounded-md border border-red-200 bg-red-50 px-3 py-2 font-mono text-xs">
                  <span className="text-zinc-500">{new Date(l.created_at).toLocaleString()}</span>{' '}
                  <span className="text-zinc-700">{l.slug}</span>{' '}
                  <span className="text-zinc-500">· {l.trigger}</span>{' '}
                  <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700">
                    {l.level}
                  </span>
                  <span className="block whitespace-pre-wrap break-words text-zinc-700">{l.message}</span>
                </li>
              ))}
            </ul>
          )
        ) : audit.length === 0 ? (
          <p className="text-sm text-zinc-500">No audit entries match these filters.</p>
        ) : (
          <ul className="space-y-1">
            {audit.map((a) => (
              <li key={a.id} className="rounded-md border border-zinc-200 px-3 py-2 font-mono text-xs">
                <span className="text-zinc-500">{new Date(a.created_at).toLocaleString()}</span>{' '}
                <span className="text-zinc-700">{a.action}</span>{' '}
                <span className="text-zinc-500">· {a.console_email}</span>
                <span className="block whitespace-pre-wrap break-words text-zinc-500">
                  {JSON.stringify(a.details)}
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex items-center gap-2 text-xs text-zinc-500">
          <Button variant="secondary" disabled={page === 0 || loading} onClick={() => setPage(page - 1)}>
            ← Prev
          </Button>
          <span>Page {page + 1}</span>
          <Button
            variant="secondary"
            disabled={(page + 1) * PAGE_SIZE >= count || loading}
            onClick={() => setPage(page + 1)}
          >
            Next →
          </Button>
        </div>
      </Card>
    </div>
  );
}
