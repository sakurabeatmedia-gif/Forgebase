// Home / Overview — console-wide stats, project health, recent activity.

import { useCallback, useEffect, useState } from 'react';
import { api, type Project, type UsageResponse } from '../lib/api';
import { navigate } from '../lib/router';
import { Button, Card, ErrorBox, Spinner } from '../components/ui';

interface AuditRow {
  id: string;
  console_email: string;
  action: string;
  project_ref: string | null;
  created_at: string;
}

interface ProjectStats {
  ref: string;
  name: string;
  tables: number;
  users: number;
  buckets: number;
  functions: number;
}

interface Health {
  dbBytes: number;
  diskBytes: number;
  files: number;
  requestsToday: number;
  errorsToday: number;
}

function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function todayStr(): string {
  return new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, local time
}

export default function Home() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [stats, setStats] = useState<ProjectStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [health, setHealth] = useState<Health | null>(null);

  // Aggregate health across ALL projects (was: first project only).
  const loadHealth = useCallback(async (allProjects: Project[]) => {
    const today = todayStr();
    const results = await Promise.allSettled(
      allProjects.map(async (p) => {
        // Usage (sizes + today's requests) and today's function errors, live.
        const [usageRes, logsRes] = await Promise.allSettled([
          api<UsageResponse>(`/api/v1/${p.ref}/usage?days=1`),
          api<{ data: { created_at: string }[] }>(
            `/api/v1/${p.ref}/logs?type=function&level=error&limit=100&offset=0`,
          ),
        ]);
        let dbBytes = 0;
        let diskBytes = 0;
        let files = 0;
        let requestsToday = 0;
        if (usageRes.status === 'fulfilled') {
          const u = usageRes.value;
          dbBytes = u.storage?.bytes_db ?? 0;
          diskBytes = u.storage?.bytes_disk ?? 0;
          files = u.storage?.files ?? 0;
          requestsToday = (u.requests?.by_day ?? [])
            .filter((d) => d.day.slice(0, 10) === today)
            .reduce((acc, d) => acc + (d.requests ?? 0), 0);
        }
        // "Errors today": count of today's rows among the error-level
        // function logs returned by the logs endpoint (no separate error
        // counter exists).
        let errorsToday = 0;
        if (logsRes.status === 'fulfilled') {
          errorsToday = (logsRes.value.data ?? []).filter(
            (l) => new Date(l.created_at).toDateString() === new Date().toDateString(),
          ).length;
        }
        return { dbBytes, diskBytes, files, requestsToday, errorsToday };
      }),
    );
    const total = results.reduce(
      (acc, r) => {
        if (r.status !== 'fulfilled') return acc;
        return {
          dbBytes: acc.dbBytes + r.value.dbBytes,
          diskBytes: acc.diskBytes + r.value.diskBytes,
          files: acc.files + r.value.files,
          requestsToday: acc.requestsToday + r.value.requestsToday,
          errorsToday: acc.errorsToday + r.value.errorsToday,
        };
      },
      { dbBytes: 0, diskBytes: 0, files: 0, requestsToday: 0, errorsToday: 0 },
    );
    setHealth(total);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api<Project[]>('/projects');
      setProjects(list);
      const perProject = await Promise.all(
        list.map(async (p): Promise<ProjectStats> => {
          const [tables, users, buckets, functions] = await Promise.allSettled([
            api<{ name: string }[]>(`/api/v1/${p.ref}/tables`),
            api<{ count: number }>(`/auth/${p.ref}/users?limit=0&offset=0`),
            api<{ name: string }[]>(`/storage/v1/${p.ref}/buckets`),
            api<{ slug: string }[]>(`/functions/v1/${p.ref}`),
          ]);
          return {
            ref: p.ref,
            name: p.name,
            tables: tables.status === 'fulfilled' ? tables.value.length : 0,
            users: users.status === 'fulfilled' ? users.value.count : 0,
            buckets: buckets.status === 'fulfilled' ? buckets.value.length : 0,
            functions: functions.status === 'fulfilled' ? functions.value.length : 0,
          };
        }),
      );
      setStats(perProject);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load overview');
    } finally {
      setLoading(false);
    }
    try {
      const res = await api<{ data: AuditRow[] }>('/api/v1/audit?limit=10&offset=0');
      setAudit(res.data ?? []);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Failed to load recent activity');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Health cards aggregate every project (no project picker on Home).
  useEffect(() => {
    if (projects.length > 0) loadHealth(projects);
  }, [projects, loadHealth]);

  const totals = stats.reduce(
    (acc, s) => ({
      tables: acc.tables + s.tables,
      users: acc.users + s.users,
      buckets: acc.buckets + s.buckets,
      functions: acc.functions + s.functions,
    }),
    { tables: 0, users: 0, buckets: 0, functions: 0 },
  );

  const cards = [
    { label: 'Projects', value: projects.length, href: '#/projects' },
    { label: 'Tables', value: totals.tables, href: '#/projects' },
    { label: 'End-users', value: totals.users, href: '#/projects' },
    { label: 'Storage buckets', value: totals.buckets, href: '#/projects' },
    { label: 'Edge functions', value: totals.functions, href: '#/projects' },
  ];

  const healthCards = [
    { label: 'DB size', value: health ? formatBytes(health.dbBytes) : '—' },
    {
      label: 'Storage',
      value: health ? `${formatBytes(health.diskBytes)} · ${health.files} files` : '—',
    },
    { label: 'Requests today', value: health ? String(health.requestsToday) : '0' },
    { label: 'Errors today', value: health ? String(health.errorsToday) : '0', alert: true },
  ];

  return (
    <div className="space-y-6">
      <ErrorBox error={error} />
      {loading ? (
        <Spinner label="Loading overview…" />
      ) : (
        <>
          <div>
            <p className="mb-2 text-xs text-zinc-500">
              Health{projects.length > 0 ? ' · All projects' : ''}
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {healthCards.map((c) => (
                <Card key={c.label} className="border-zinc-200 bg-white shadow-sm">
                  <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">{c.label}</p>
                  <p
                    className={`mt-1 text-3xl font-semibold ${
                      c.alert && health && health.errorsToday > 0 ? 'text-red-600' : 'text-zinc-900'
                    }`}
                  >
                    {c.value}
                  </p>
                </Card>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {cards.map((c) => (
              <a key={c.label} href={c.href}>
                <Card className="border-zinc-200 bg-white shadow-sm hover:border-violet-300">
                  <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">{c.label}</p>
                  <p className="mt-1 text-3xl font-semibold text-zinc-900">{c.value}</p>
                </Card>
              </a>
            ))}
          </div>

          <Card className="border-zinc-200 bg-white shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-900">Projects</h2>
              <Button variant="secondary" onClick={() => navigate('#/projects')}>
                All projects
              </Button>
            </div>
            {stats.length === 0 ? (
              <p className="text-sm text-zinc-500">
                No projects yet. <a href="#/projects" className="text-violet-600 underline">Create your first project</a>
              </p>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {stats.map((s) => (
                  <li key={s.ref} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <a href={`#/project/${encodeURIComponent(s.ref)}`} className="font-medium text-zinc-900 hover:text-violet-600">
                      {s.name} <span className="ml-1 font-mono text-xs text-zinc-500">{s.ref}</span>
                    </a>
                    <span className="text-xs text-zinc-500">
                      {s.tables} tables · {s.users} users · {s.buckets} buckets · {s.functions} functions
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}

      <Card className="border-zinc-200 bg-white shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-zinc-900">Recent activity</h2>
          <Button variant="secondary" onClick={() => navigate('#/audit')}>
            All audit logs
          </Button>
        </div>
        <ErrorBox error={auditError} />
        {audit.length === 0 ? (
          <p className="text-sm text-zinc-500">No console activity recorded yet.</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {audit.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="font-mono text-xs text-zinc-700">
                  {a.action}
                  {a.project_ref ? ` · ${a.project_ref}` : ''}
                </span>
                <span className="text-xs text-zinc-500">
                  {a.console_email} · {new Date(a.created_at).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
