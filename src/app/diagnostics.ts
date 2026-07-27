/**
 * Local diagnostics.
 *
 * Everything recorded here stays in memory on the device. There is no analytics
 * SDK, no telemetry endpoint and no remote error reporting anywhere in this
 * application. The only way information leaves the phone is if the user
 * deliberately copies the report and pastes it somewhere themselves.
 */

export interface DiagnosticEntry {
  at: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  detail?: string;
}

const MAX_ENTRIES = 120;
const entries: DiagnosticEntry[] = [];
const listeners = new Set<() => void>();

function push(entry: DiagnosticEntry): void {
  entries.push(entry);
  if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
  /*
   * Mirror to the browser console as well as to the in-app log. A phone has no
   * console, which is why the in-app Diagnostics screen exists; a desktop
   * browser does, and swallowing errors there made faults much harder to
   * diagnose than they needed to be. This is a local console write, not a
   * report to anywhere.
   */
  if (entry.level !== 'info') {
    const line = `[Trafalgar] ${entry.message}${entry.detail ? `\n${entry.detail}` : ''}`;
    if (entry.level === 'error') console.error(line);
    else console.warn(line);
  }
  for (const l of listeners) l();
}

/** Subscribe to new log entries (used by the live Diagnostics screen). */
export function onDiagnostic(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function logInfo(message: string, detail?: string): void {
  push({ at: new Date().toISOString(), level: 'info', message, ...(detail ? { detail } : {}) });
}

export function logWarn(message: string, detail?: string): void {
  push({ at: new Date().toISOString(), level: 'warn', message, ...(detail ? { detail } : {}) });
}

export function recordError(error: unknown, detail?: string): void {
  const stack = error instanceof Error && error.stack ? error.stack : '';
  push({
    at: new Date().toISOString(),
    level: 'error',
    message: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    ...(detail || stack ? { detail: [detail, stack].filter(Boolean).join('\n') } : {}),
  });
}

export function diagnosticEntries(): readonly DiagnosticEntry[] {
  return entries;
}

export function clearDiagnostics(): void {
  entries.length = 0;
}

/**
 * A plain-text report. Deliberately excludes any coordinate, heading or track
 * data so that copying it can never disclose the user's position.
 */
export function collectDiagnostics(): string {
  const lines: string[] = [];
  lines.push('Trafalgar 1805: Live Battle Map — diagnostic report');
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push('');
  lines.push('Environment');
  lines.push(`  user agent      ${typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown'}`);
  lines.push(`  language        ${typeof navigator !== 'undefined' ? navigator.language : 'unknown'}`);
  lines.push(`  online          ${typeof navigator !== 'undefined' ? navigator.onLine : 'unknown'}`);
  lines.push(
    `  screen          ${typeof window !== 'undefined' ? `${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio}x` : 'unknown'}`,
  );
  lines.push(
    `  standalone      ${typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(display-mode: standalone)').matches : 'unknown'}`,
  );
  lines.push(`  service worker  ${typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? 'supported' : 'unsupported'}`);
  lines.push('');
  lines.push('Note: no geographic coordinates, headings or movement history are included in this report.');
  lines.push('');
  lines.push('Log');
  if (entries.length === 0) lines.push('  (empty)');
  for (const e of entries) {
    lines.push(`  [${e.at}] ${e.level.toUpperCase()} ${e.message}`);
    if (e.detail) lines.push(`      ${e.detail.split('\n').slice(0, 6).join('\n      ')}`);
  }
  return lines.join('\n');
}
