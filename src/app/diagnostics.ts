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

function push(entry: DiagnosticEntry): void {
  entries.push(entry);
  if (entries.length > MAX_ENTRIES) entries.splice(0, entries.length - MAX_ENTRIES);
}

export function logInfo(message: string, detail?: string): void {
  push({ at: new Date().toISOString(), level: 'info', message, ...(detail ? { detail } : {}) });
}

export function logWarn(message: string, detail?: string): void {
  push({ at: new Date().toISOString(), level: 'warn', message, ...(detail ? { detail } : {}) });
}

export function recordError(error: unknown, detail?: string): void {
  push({
    at: new Date().toISOString(),
    level: 'error',
    message: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    ...(detail ? { detail } : {}),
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
