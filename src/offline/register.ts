/**
 * Service-worker registration.
 *
 * A new version is never allowed to displace a working offline package until it
 * has installed completely and passed its integrity checks — that guarantee is
 * implemented in `public/sw.js`; here we only surface the state to the UI and
 * let the user choose when to switch over.
 */

export type UpdateState = 'idle' | 'installing' | 'ready' | 'failed' | 'unsupported';

export interface ServiceWorkerStatus {
  supported: boolean;
  registered: boolean;
  updateState: UpdateState;
  error: string | null;
  version: string | null;
  dataVersion: string | null;
  builtAt: string | null;
  cachedFileCount: number | null;
}

type Listener = (status: ServiceWorkerStatus) => void;

let status: ServiceWorkerStatus = {
  supported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
  registered: false,
  updateState: 'idle',
  error: null,
  version: null,
  dataVersion: null,
  builtAt: null,
  cachedFileCount: null,
};

const listeners = new Set<Listener>();
let waitingWorker: ServiceWorker | null = null;

function emit(patch: Partial<ServiceWorkerStatus>): void {
  status = { ...status, ...patch };
  for (const l of listeners) l(status);
}

export function subscribeServiceWorker(listener: Listener): () => void {
  listeners.add(listener);
  listener(status);
  return () => {
    listeners.delete(listener);
  };
}

export function serviceWorkerStatus(): ServiceWorkerStatus {
  return status;
}

function swUrl(): string {
  const base = import.meta.env.BASE_URL ?? '/';
  return `${base.endsWith('/') ? base : `${base}/`}sw.js`;
}

async function askVersion(worker: ServiceWorker): Promise<void> {
  await new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(resolve, 2000);
    channel.port1.onmessage = (event: MessageEvent) => {
      clearTimeout(timer);
      const d = event.data as { version?: string; dataVersion?: string; builtAt?: string; fileCount?: number };
      emit({
        version: d.version ?? null,
        dataVersion: d.dataVersion ?? null,
        builtAt: d.builtAt ?? null,
        cachedFileCount: d.fileCount ?? null,
      });
      resolve();
    };
    worker.postMessage({ type: 'GET_VERSION' }, [channel.port2]);
  });
}

export async function registerServiceWorker(): Promise<void> {
  if (!status.supported) {
    emit({ updateState: 'unsupported' });
    return;
  }
  // Dev server: no service worker, so that reloads always show fresh code.
  if (import.meta.env.DEV) {
    emit({ updateState: 'idle' });
    return;
  }
  try {
    const registration = await navigator.serviceWorker.register(swUrl(), { scope: import.meta.env.BASE_URL ?? '/' });
    emit({ registered: true });

    const active = registration.active ?? navigator.serviceWorker.controller;
    if (active) void askVersion(active);

    /*
     * An update that finished downloading during an earlier visit is already
     * sitting in `waiting` and will never fire `updatefound` again. Without
     * this the readiness screen would never offer the switch, and the
     * downloaded package would stay unused until the browser evicted the old
     * worker on its own schedule.
     */
    if (registration.waiting && navigator.serviceWorker.controller) {
      waitingWorker = registration.waiting;
      emit({ updateState: 'ready' });
    }

    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      emit({ updateState: 'installing', error: null });
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed') {
          if (navigator.serviceWorker.controller) {
            waitingWorker = installing;
            emit({ updateState: 'ready' });
          } else {
            emit({ updateState: 'idle' });
            void askVersion(installing);
          }
        }
        if (installing.state === 'redundant') {
          emit({
            updateState: 'failed',
            error:
              'A new version failed to download completely and was discarded. The version already on your phone is untouched and still works offline.',
          });
        }
      });
    });
  } catch (err) {
    emit({
      updateState: 'failed',
      error: `The offline installer could not start: ${err instanceof Error ? err.message : String(err)}. The app will still run while you have a connection.`,
    });
  }
}

/** Switch to a downloaded-and-verified update. */
export function applyUpdate(): void {
  if (!waitingWorker) return;
  waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  waitingWorker = null;
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
}

/** Deletes every cache and unregisters the worker. Used by the repair screen. */
export async function purgeOfflinePackage(): Promise<void> {
  if (typeof caches !== 'undefined') {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('trafalgar-')).map((n) => caches.delete(n)));
  }
  if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.unregister()));
  }
}
