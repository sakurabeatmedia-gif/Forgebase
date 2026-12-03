// Hash-based router for the dashboard. Hash routing is used on purpose:
// the backend serves the built dashboard as static files, so deep links
// like #/project/my-app/tables always load index.html — no server-side
// route config is needed, and refresh/back-button behaviour just works.

import { useEffect, useState } from 'react';

export type Route =
  | { name: 'home' }
  | { name: 'login' }
  | { name: 'projects' }
  | { name: 'organizations' }
  | { name: 'audit' }
  | { name: 'settings' }
  | { name: 'faq' }
  | { name: 'project'; ref: string; page: ProjectPage };

export type ProjectPage =
  | 'overview'
  | 'usage'
  | 'advisors'
  | 'backups'
  | 'tables'
  | 'sql'
  | 'auth'
  | 'storage'
  | 'functions'
  | 'secrets'
  | 'realtime'
  | 'api'
  | 'keys'
  | 'settings'
  | 'logs'
  | 'webhooks'
  | 'rpc'
  | 'graphql'
  | 'schema'
  | 'extensions'
  | 'roles';

const PROJECT_PAGES: ProjectPage[] = [
  'overview',
  'usage',
  'advisors',
  'backups',
  'tables',
  'sql',
  'auth',
  'storage',
  'functions',
  'secrets',
  'realtime',
  'api',
  'keys',
  'settings',
  'logs',
  'webhooks',
  'rpc',
  'graphql',
  'schema',
  'extensions',
  'roles',
];

export function parseRoute(hash: string): Route {
  const path = (hash.startsWith('#') ? hash.slice(1) : hash) || '/';
  const parts = path.split('/').filter(Boolean);
  if (parts.length === 0) return { name: 'home' };
  if (parts[0] === 'login') return { name: 'login' };
  if (parts[0] === 'projects') return { name: 'projects' };
  if (parts[0] === 'organizations') return { name: 'organizations' };
  if (parts[0] === 'audit') return { name: 'audit' };
  if (parts[0] === 'settings') return { name: 'settings' };
  if (parts[0] === 'faq') return { name: 'faq' };
  if (parts[0] === 'project' && parts[1]) {
    const page = parts[2] as ProjectPage | undefined;
    return {
      name: 'project',
      ref: decodeURIComponent(parts[1]),
      page: page && PROJECT_PAGES.includes(page) ? page : 'overview',
    };
  }
  return { name: 'home' };
}

export function useHashRoute(): Route {
  const [hash, setHash] = useState(() => window.location.hash || '#/');
  useEffect(() => {
    const onChange = () => setHash(window.location.hash || '#/');
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return parseRoute(hash);
}

export function navigate(path: string) {
  window.location.hash = path.startsWith('#') ? path.slice(1) : path;
}

export function projectUrl(ref: string, page: ProjectPage = 'overview'): string {
  return `#/project/${encodeURIComponent(ref)}${page === 'overview' ? '' : `/${page}`}`;
}

// ---- In-app back history (tombol Kembali di header) ----
// The hash router has no server round-trips, so the browser history
// stack IS the in-app route history — but the user should not have to
// reach for the browser back button. We mirror the visited hashes in
// our own stack so the header Back button can go to the previous view
// (and, for a deep link opened with an empty stack, to the parent
// route instead). The listener also understands the browser's own
// back/forward: stepping back pops, stepping forward pushes again.
let backStack: string[] = [];
let backHistoryReady = false;

export function initRouteHistory(): void {
  if (backHistoryReady) return;
  backHistoryReady = true;
  backStack = [window.location.hash || '#/'];
  window.addEventListener('hashchange', () => {
    const hash = window.location.hash || '#/';
    const top = backStack[backStack.length - 1];
    if (hash === top) return;
    const prev = backStack[backStack.length - 2];
    if (hash === prev) backStack.pop();
    else backStack.push(hash);
  });
}

export function canGoBack(): boolean {
  return backStack.length > 1;
}

/**
 * Go to the previous in-app view; when there is none (e.g. the page
 * was opened as a deep link), go to the parent route instead.
 */
export function goBack(fallback: string): void {
  if (backStack.length > 1) {
    backStack.pop();
    const target = backStack[backStack.length - 1];
    if ((window.location.hash || '#/') !== target) {
      window.location.hash = target.startsWith('#') ? target.slice(1) : target;
    }
  } else {
    navigate(fallback);
  }
}
