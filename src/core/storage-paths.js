import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getRuntimeSettings } from './runtime-settings.js';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * Resolve the persistent data root consistently from the application root.
 * Node's test runner intentionally retains its per-test temporary CWD so test
 * fixtures remain isolated; normal runtime never depends on the shell's CWD.
 */
export function getDataRoot() {
  const configured = String(getRuntimeSettings().paths.dataDirectory || 'data');
  const base = process.env.NODE_TEST_CONTEXT ? process.cwd() : PROJECT_ROOT;
  return path.isAbsolute(configured) ? path.normalize(configured) : path.resolve(base, configured);
}

export function resolveDataPath(...segments) {
  return path.join(getDataRoot(), ...segments.map(segment => String(segment)));
}

/** Resolve configured project-relative paths without depending on process.cwd(). */
export function resolveProjectPath(configuredPath, fallback = '') {
  const value = String(configuredPath || fallback || '').trim();
  if (!value) return PROJECT_ROOT;
  return path.isAbsolute(value) ? path.normalize(value) : path.resolve(PROJECT_ROOT, value);
}

export function getProjectRoot() {
  return PROJECT_ROOT;
}
