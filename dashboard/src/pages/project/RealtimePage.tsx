// Realtime — live WebSocket viewer. Connects to /realtime/v1, subscribes
// to one table (Postgres Changes), and also joins a Broadcast channel
// with Presence tracking. Change events, broadcast messages, and
// presence state all arrive live on the same socket.

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, API_URL, getFreshConsoleToken, type TableDef } from '../../lib/api';
import { Button, Card, CodeBlock, CodeEditor, ErrorBox, Input, Select, labelCls } from '../../components/ui';
import type { ProjectPageProps } from './ProjectLayout';

// Light theme: the shared ui.tsx primitives are dark and owned elsewhere, so
// this page overrides them per element (Tailwind v4 `!` wins over the base
// classes). CodeBlock/CodeEditor stay dark on purpose.
const cardCls = 'rounded-xl! border-zinc-200! bg-white! shadow-sm';
const inputLight =
  'bg-white! border-zinc-300! text-zinc-900! placeholder-zinc-400! focus:border-violet-500! focus:ring-violet-500!';
const btnPrimaryLight = 'bg-violet-600! hover:bg-violet-700!';
const btnSecondaryLight = 'bg-white! border-zinc-300! text-zinc-700! hover:bg-zinc-50!';
const btnGhostLight = 'text-zinc-600! hover:bg-zinc-100!';
const lblCls = `${labelCls} text-zinc-500!`;

interface ChangeEvent {
  type: string;
  event: string;
  project: string;
  table: string;
  row: Record<string, unknown> | null;
  old_row?: Record<string, unknown> | null;
  truncated?: boolean;
  receivedAt: string;
}

interface BroadcastMsg {
  from: string;
  event: string;
  payload: unknown;
  receivedAt: string;
}

function wsUrl(): string {
  const base = API_URL || window.location.origin;
  return `${base.replace(/^http/, 'ws')}/realtime/v1`;
}

export default function RealtimePage({ project, apiKey }: ProjectPageProps) {
  const [tables, setTables] = useState<TableDef[]>([]);
  const [table, setTable] = useState('');
  const [tablesLoading, setTablesLoading] = useState(true);
  const [tablesError, setTablesError] = useState<string | null>(null);
  const [tablesRetryCount, setTablesRetryCount] = useState(0);
  const [status, setStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'subscribed'>(
    'disconnected',
  );
  const [events, setEvents] = useState<ChangeEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  // Console JWT used for this socket (subscribe + join/broadcast/track).
  // Fetched fresh at every connect, so a reconnect always re-auths.
  const socketTokenRef = useRef<string | null>(null);
  // Broadcast + Presence state (same socket as the change feed).
  const [channel, setChannel] = useState('lobby');
  const [joinedChannel, setJoinedChannel] = useState<string | null>(null);
  const [bcEvent, setBcEvent] = useState('message');
  const [bcPayload, setBcPayload] = useState('{"text": "hello room"}');
  const [trackState, setTrackState] = useState('{"user": "you"}');
  const [presence, setPresence] = useState<Record<string, Record<string, unknown>>>({});
  const [bcLog, setBcLog] = useState<BroadcastMsg[]>([]);

  // Load the table list with one automatic retry (a failed first fetch
  // used to swallow the error silently and leave the dropdown stuck on
  // "No tables yet" with Connect disabled). Manual Retry is always shown
  // on failure too.
  const loadTables = useCallback(async () => {
    setTablesLoading(true);
    setTablesError(null);
    try {
      const list = await api<TableDef[]>(`/api/v1/${project.ref}/tables`);
      setTables(list);
      if (list.length > 0) setTable((prev) => prev || list[0].name);
    } catch (err) {
      setTablesError(err instanceof Error ? err.message : 'Failed to load tables');
    } finally {
      setTablesLoading(false);
    }
  }, [project.ref]);

  useEffect(() => {
    loadTables();
    return () => {
      wsRef.current?.close();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.ref]);

  // One automatic retry ~2s after a failed first load.
  useEffect(() => {
    if (!tablesError || tablesRetryCount > 0) return;
    const t = setTimeout(() => {
      setTablesRetryCount(1);
      void loadTables();
    }, 2000);
    return () => clearTimeout(t);
  }, [tablesError, tablesRetryCount, loadTables]);

  const disconnect = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    socketTokenRef.current = null;
    setStatus('disconnected');
    setJoinedChannel(null);
  }, []);

  function sendJson(obj: Record<string, unknown>): boolean {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError('Not connected — connect & subscribe first.');
      return false;
    }
    ws.send(JSON.stringify(obj));
    return true;
  }

  function joinChannel() {
    if (!channel.trim()) return;
    // The same fresh console JWT used for subscribe is sent as the
    // token, so private:* channels can be joined from here; public
    // channels work without it too. The project API key is NOT used
    // for WebSocket auth — it stays a REST credential.
    if (sendJson({ type: 'join', project: project.ref, channel: channel.trim(), token: socketTokenRef.current ?? undefined })) {
      setJoinedChannel(channel.trim());
    }
  }

  function leaveChannel() {
    if (!joinedChannel) return;
    sendJson({ type: 'leave', project: project.ref, channel: joinedChannel });
    setJoinedChannel(null);
    setPresence({});
  }

  function sendBroadcast() {
    if (!joinedChannel) {
      setError('Join a channel first.');
      return;
    }
    let payload: unknown;
    try {
      payload = bcPayload.trim() ? JSON.parse(bcPayload) : null;
    } catch {
      setError('Broadcast payload is not valid JSON.');
      return;
    }
    setError(null);
    sendJson({ type: 'broadcast', project: project.ref, channel: joinedChannel, event: bcEvent || 'message', payload });
  }

  function trackPresence() {
    if (!joinedChannel) {
      setError('Join a channel first.');
      return;
    }
    let state: Record<string, unknown> | null;
    try {
      state = trackState.trim() ? (JSON.parse(trackState) as Record<string, unknown>) : null;
    } catch {
      setError('Presence state is not valid JSON.');
      return;
    }
    setError(null);
    sendJson({ type: 'track', project: project.ref, channel: joinedChannel, state });
  }

  async function connect() {
    if (!table) return;
    setError(null);
    // Never subscribe with a stale token: fetch a fresh console JWT
    // first (auto-refreshes when <60s remain). Null means the session
    // is really dead — ask for re-login instead of subscribing anon
    // and getting an RLS rejection from the backend.
    const token = await getFreshConsoleToken();
    if (!token) {
      setError('Sesi login berakhir — silakan login ulang');
      setStatus('disconnected');
      return;
    }
    socketTokenRef.current = token;
    setStatus('connecting');
    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open WebSocket');
      setStatus('disconnected');
      return;
    }
    wsRef.current = ws;
    ws.onopen = () => {
      setStatus('connected');
      // The backend maps the console JWT to role "service", which
      // bypasses the RLS policy check. Without a token the socket is
      // "anon" and the subscription is rejected.
      ws.send(
        JSON.stringify({
          type: 'subscribe',
          project: project.ref,
          table,
          token,
        }),
      );
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data as string) as ChangeEvent & { type: string };
        if (msg.type === 'subscribed') {
          setStatus('subscribed');
          return;
        }
        if (msg.type === 'joined') {
          setJoinedChannel((msg as unknown as { channel: string }).channel);
          return;
        }
        if (msg.type === 'broadcast') {
          const b = msg as unknown as { from: string; event: string; payload: unknown };
          setBcLog((prev) =>
            [{ from: b.from, event: b.event, payload: b.payload, receivedAt: new Date().toLocaleTimeString() }, ...prev].slice(0, 100),
          );
          return;
        }
        if (msg.type === 'presence') {
          const p = msg as unknown as { event: string; state: Record<string, Record<string, unknown>> };
          if (p.event === 'sync' && p.state) setPresence(p.state);
          return;
        }
        if (msg.type === 'change') {
          setEvents((prev) =>
            [{ ...msg, receivedAt: new Date().toLocaleTimeString() }, ...prev].slice(0, 100),
          );
          return;
        }
        if (msg.type === 'error') {
          setError(`Server: ${(msg as unknown as { error?: string }).error ?? 'unknown error'}`);
          // A rejected subscription must never look connected: drop back
          // to disconnected so the user can retry instead of waiting on
          // "Connected — waiting for subscription confirmation…".
          setStatus('disconnected');
          ws.close();
          return;
        }
      } catch {
        setError('Received a message that was not valid JSON.');
      }
    };
    ws.onerror = () => {
      setError('WebSocket error — is the backend reachable at the API base URL?');
      setStatus('disconnected');
    };
    ws.onclose = () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
        setStatus('disconnected');
        setJoinedChannel(null);
        setPresence({});
      }
    };
  }

  const statusLabel = {
    disconnected: 'Disconnected',
    connecting: 'Connecting…',
    connected: 'Connected — waiting for subscription confirmation…',
    subscribed: `Subscribed to ${table}`,
  }[status];

  return (
    <div className="space-y-6">
      <Card className={cardCls}>
        <h2 className="mb-1 text-sm font-semibold text-zinc-900">Live change feed</h2>
        <p className="mb-4 text-xs leading-relaxed text-zinc-500">
          Subscribe to one table — INSERT, UPDATE and DELETE appear below as they happen.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className={lblCls} htmlFor="rt-table">Table</label>
            <Select
              id="rt-table"
              value={table}
              onChange={(e) => setTable(e.target.value)}
              disabled={status !== 'disconnected' || tablesLoading}
             className={inputLight}>
              {tablesLoading && <option value="">Loading tables…</option>}
              {!tablesLoading && tables.length === 0 && <option value="">No tables yet</option>}
              {tables.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name}
                </option>
              ))}
            </Select>
            {tablesError && (
              <p className="mt-1 max-w-60 text-xs text-red-600">
                Couldn&apos;t load tables: {tablesError}{' '}
                <button
                  type="button"
                  className="font-medium underline hover:text-red-500"
                  onClick={() => {
                    setTablesRetryCount(0);
                    void loadTables();
                  }}
                >
                  Retry
                </button>
              </p>
            )}
          </div>
          {status === 'disconnected' ? (
            <Button onClick={connect} disabled={!table} className={btnPrimaryLight}>
              Connect &amp; subscribe
            </Button>
          ) : (
            <Button variant="secondary" onClick={disconnect} className={btnSecondaryLight}>
              Disconnect
            </Button>
          )}
          <Button variant="ghost" onClick={() => setEvents([])} disabled={events.length === 0} className={btnGhostLight}>
            Clear feed
          </Button>
          <span
            className={`pb-2 text-xs ${
              status === 'subscribed' ? 'text-violet-600' : 'text-zinc-500'
            }`}
          >
            {statusLabel}
          </span>
        </div>
        <ErrorBox error={error} />
        {!apiKey && (
          <p className="mt-3 text-xs text-amber-700">
            Inserting a test row needs the project API key (API Docs tab).
          </p>
        )}
      </Card>

      <Card className={cardCls}>
        <h2 className="mb-1 text-sm font-semibold text-zinc-900">Broadcast &amp; Presence</h2>
        <p className="mb-4 text-xs leading-relaxed text-zinc-500">
          Join a channel, send broadcast messages, track who is online. Channels{' '}
          <code className="font-mono">private:*</code> need the project API key.
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className={lblCls} htmlFor="rt-channel">Channel</label>
            <Input
              id="rt-channel"
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
              placeholder="lobby"
              disabled={status === 'disconnected' || joinedChannel !== null}
             className={inputLight} />
          </div>
          {joinedChannel ? (
            <Button variant="secondary" onClick={leaveChannel} className={btnSecondaryLight}>
              Leave {joinedChannel}
            </Button>
          ) : (
            <Button onClick={joinChannel} disabled={status === 'disconnected' || !channel.trim()} className={btnPrimaryLight}>
              Join channel
            </Button>
          )}
          <span className="pb-2 text-xs text-zinc-500">
            {joinedChannel ? `In channel ${joinedChannel}` : 'Not in a channel — connect above first.'}
          </span>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <div>
              <label className={lblCls} htmlFor="rt-bc-event">Broadcast event</label>
              <Input id="rt-bc-event" value={bcEvent} onChange={(e) => setBcEvent(e.target.value)} placeholder="message"  className={inputLight} />
            </div>
            <div>
              <label className={lblCls} htmlFor="rt-bc-payload">Broadcast payload (JSON)</label>
              <CodeEditor id="rt-bc-payload" rows={3} lang="json" value={bcPayload} onChange={setBcPayload} />
            </div>
            <Button variant="secondary" onClick={sendBroadcast} disabled={!joinedChannel} className={btnSecondaryLight}>
              Send broadcast
            </Button>
            <div>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Broadcasts received ({bcLog.length})
              </h3>
              {bcLog.length === 0 ? (
                <p className="text-xs text-zinc-500">No broadcasts yet.</p>
              ) : (
                <ul className="space-y-2">
                  {bcLog.map((b, i) => (
                    <li key={`${b.receivedAt}-${i}`} className="rounded-md border border-zinc-200 bg-zinc-50 p-2">
                      <div className="text-xs text-zinc-500">
                        <span className="font-mono text-violet-600">{b.event}</span> from{' '}
                        <span className="font-mono">{b.from}</span>{' '}
                        <span className="text-zinc-500">{b.receivedAt}</span>
                      </div>
                      <CodeBlock code={JSON.stringify(b.payload, null, 2)} lang="json" />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <div className="space-y-3">
            <div>
              <label className={lblCls} htmlFor="rt-track">My presence state (JSON)</label>
              <CodeEditor id="rt-track" rows={3} lang="json" value={trackState} onChange={setTrackState} />
            </div>
            <Button variant="secondary" onClick={trackPresence} disabled={!joinedChannel} className={btnSecondaryLight}>
              Track my presence
            </Button>
            <div>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">
                Who is here ({Object.keys(presence).length})
              </h3>
              {Object.keys(presence).length === 0 ? (
                <p className="text-xs text-zinc-500">Nobody here yet.</p>
              ) : (
                <ul className="space-y-2">
                  {Object.entries(presence).map(([clientId, state]) => (
                    <li key={clientId} className="rounded-md border border-zinc-200 bg-zinc-50 p-2">
                      <div className="mb-1 font-mono text-xs text-violet-600">{clientId}</div>
                      <CodeBlock code={JSON.stringify(state, null, 2)} lang="json" />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </Card>

      <Card className={cardCls}>
        <h2 className="mb-3 text-sm font-semibold text-zinc-900">
          Events <span className="ml-1 text-xs font-normal text-zinc-500">{events.length} shown (newest first, max 100)</span>
        </h2>
        {events.length === 0 ? (
          <p className="text-sm text-zinc-500">
            {status === 'subscribed'
              ? 'Listening — no changes yet.'
              : 'Not connected yet.'}
          </p>
        ) : (
          <ul className="space-y-3">
            {events.map((e, i) => (
              <li key={`${e.receivedAt}-${i}`} className="rounded-md border border-zinc-200 bg-zinc-50 p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`rounded-full px-2 py-0.5 font-medium ${
                      e.event === 'INSERT'
                        ? 'bg-emerald-100 text-emerald-700'
                        : e.event === 'DELETE'
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {e.event}
                  </span>
                  <span className="font-mono text-zinc-500">{e.table}</span>
                  <span className="text-zinc-500">{e.receivedAt}</span>
                  {e.truncated && <span className="text-zinc-500">(payload truncated — row too large)</span>}
                </div>
                <CodeBlock code={JSON.stringify({ row: e.row, old_row: e.old_row ?? null }, null, 2)} lang="json" />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
