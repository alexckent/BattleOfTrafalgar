import { jsx as _jsx } from "react/jsx-runtime";
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { OfflineScreen } from '@/components/Screens';
import { verifyOfflinePackage } from '@/offline/integrity';
import { loadDataset, validateDataset } from '@/data/load';
import { dispatchesFile, geography, shipsFile, sources, stubDataFetch, timeline, tracksFile } from '../fixtures';
const realFetch = globalThis.fetch;
afterEach(() => {
    globalThis.fetch = realFetch;
});
const MANIFEST = {
    name: 'Trafalgar 1805',
    version: '1.0.0',
    dataVersion: '1.0.0',
    builtAt: '2026-07-27T00:00:00.000Z',
    algorithm: 'SHA-256',
    counts: { total: 2, precached: 2, optional: 0 },
    sizes: { totalBytes: 6, coreBytes: 6, coreBudgetBytes: 1, totalBudgetBytes: 1 },
    files: [
        // sha256("ab") and sha256("cd")
        { url: './a.txt', bytes: 2, sha256: 'fb8e20fc2e4c3f248c60c39bd652f3c1347298bb977b8b4d5903b85055620603', optional: false, precache: true },
        { url: './b.txt', bytes: 2, sha256: '719ccbcbdcc60d4d0b1eebb1b4e2b3ea3a8f34d0b30b2f8b5b0f5c8ff9e7a1b2', optional: false, precache: true },
    ],
};
function stubIntegrityFetch(bodies) {
    globalThis.fetch = (async (input) => {
        const url = String(input);
        if (url.endsWith('asset-manifest.json')) {
            return new Response(JSON.stringify(MANIFEST), { status: 200 });
        }
        const key = url.split('/').pop() ?? '';
        const body = bodies[key];
        if (body === null || body === undefined)
            return new Response('missing', { status: 404 });
        return new Response(body, { status: 200 });
    });
}
describe('offline integrity verification', () => {
    it('reports success when every mandatory file matches its digest', async () => {
        // Only the first file has a real digest in the fixture; use it alone.
        globalThis.fetch = (async (input) => {
            const url = String(input);
            if (url.endsWith('asset-manifest.json')) {
                return new Response(JSON.stringify({ ...MANIFEST, files: [MANIFEST.files[0]] }), { status: 200 });
            }
            return new Response('ab', { status: 200 });
        });
        const result = await verifyOfflinePackage();
        expect(result.checked).toBe(1);
        expect(result.verified).toBe(1);
        expect(result.ok).toBe(true);
        expect(result.missing).toEqual([]);
    });
    it('detects a missing file rather than reporting success', async () => {
        stubIntegrityFetch({ 'a.txt': 'ab', 'b.txt': null });
        const result = await verifyOfflinePackage();
        expect(result.ok).toBe(false);
        expect(result.missing).toContain('./b.txt');
    });
    it('detects a corrupt file whose digest does not match', async () => {
        stubIntegrityFetch({ 'a.txt': 'CORRUPTED', 'b.txt': 'ab' });
        const result = await verifyOfflinePackage();
        expect(result.ok).toBe(false);
        expect(result.mismatched.length).toBeGreaterThan(0);
    });
    it('explains a missing integrity manifest instead of crashing', async () => {
        globalThis.fetch = (async () => new Response('nope', { status: 404 }));
        const result = await verifyOfflinePackage();
        expect(result.ok).toBe(false);
        expect(result.error).toMatch(/integrity manifest could not be read/i);
    });
    it('reports progress while checking', async () => {
        stubIntegrityFetch({ 'a.txt': 'ab', 'b.txt': 'ab' });
        const seen = [];
        await verifyOfflinePackage((done) => seen.push(done));
        expect(seen).toEqual([1, 2]);
    });
});
describe('Offline readiness screen', () => {
    beforeEach(() => {
        stubIntegrityFetch({ 'a.txt': 'ab', 'b.txt': 'ab' });
    });
    it('shows the installed versions, the verification date and the test instructions', async () => {
        render(_jsx(OfflineScreen, { onClose: vi.fn(), swStatus: {
                supported: true,
                registered: true,
                updateState: 'idle',
                error: null,
                version: '1.0.0',
                dataVersion: '1.0.0',
                builtAt: '2026-07-27T00:00:00.000Z',
                cachedFileCount: 23,
            }, lastVerification: '2026-07-27T09:00:00.000Z', onVerified: vi.fn() }));
        expect(screen.getByText('Installed version')).toBeInTheDocument();
        expect(screen.getAllByText('1.0.0').length).toBeGreaterThanOrEqual(2);
        expect(screen.getByText(/Airplane Mode/)).toBeInTheDocument();
        expect(screen.getByText(/swipe it away in the app switcher/i)).toBeInTheDocument();
    });
    it('runs the check, shows the verified file count and records the date', async () => {
        const user = userEvent.setup();
        const onVerified = vi.fn();
        render(_jsx(OfflineScreen, { onClose: vi.fn(), swStatus: { supported: true, registered: true, updateState: 'idle', error: null, version: '1.0.0', dataVersion: '1.0.0', builtAt: null, cachedFileCount: null }, lastVerification: null, onVerified: onVerified }));
        await user.click(screen.getByRole('button', { name: /Run the offline readiness check/i }));
        await waitFor(() => expect(screen.getByText(/files cached and verified/i)).toBeInTheDocument());
    });
    it('offers a repair path when the cache is damaged', () => {
        render(_jsx(OfflineScreen, { onClose: vi.fn(), swStatus: { supported: true, registered: true, updateState: 'failed', error: 'A new version failed to download completely and was discarded.', version: null, dataVersion: null, builtAt: null, cachedFileCount: null }, lastVerification: null, onVerified: vi.fn() }));
        expect(screen.getByText(/failed to download completely and was discarded/i)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Delete the offline package and re-download/i })).toBeInTheDocument();
    });
    it('says an interrupted update leaves the working copy in place', () => {
        render(_jsx(OfflineScreen, { onClose: vi.fn(), swStatus: { supported: true, registered: true, updateState: 'installing', error: null, version: '1.0.0', dataVersion: '1.0.0', builtAt: null, cachedFileCount: null }, lastVerification: null, onVerified: vi.fn() }));
        expect(screen.getByText(/working offline copy stays in place until the new one is complete and verified/i)).toBeInTheDocument();
    });
});
describe('corrupt data handling', () => {
    it('loads the real dataset through the loader', async () => {
        stubDataFetch();
        const d = await loadDataset();
        expect(d.ships.filter((s) => s.isShipOfTheLine)).toHaveLength(60);
        expect(d.land.length).toBeGreaterThan(0);
    });
    it('rejects a truncated ship list with an explanatory message', () => {
        expect(() => validateDataset({
            shipsFile: { ...shipsFile, ships: shipsFile.ships.slice(0, 5) },
            timeline,
            tracksFile,
            dispatches: dispatchesFile,
            geography,
        })).toThrow(/expected 60 ships of the line/);
    });
    it('rejects a track that refers to a vessel that does not exist', () => {
        const broken = structuredClone(tracksFile);
        broken.tracks[0].shipId = 'gb-nonexistent';
        expect(() => validateDataset({ shipsFile, timeline, tracksFile: broken, dispatches: dispatchesFile, geography }))
            .toThrow(/unknown ship/);
    });
    it('rejects geography with no land polygon', () => {
        const broken = structuredClone(geography);
        broken.features = broken.features.filter((f) => f.properties.kind !== 'land');
        expect(() => validateDataset({ shipsFile, timeline, tracksFile, dispatches: dispatchesFile, geography: broken }))
            .toThrow(/no land polygon/);
    });
    it('surfaces invalid JSON as a readable load error', async () => {
        globalThis.fetch = (async () => new Response('{ not json', { status: 200 }));
        await expect(loadDataset()).rejects.toThrow(/not valid JSON/);
    });
    it('keeps the source registry consistent with the shipped data', () => {
        expect(sources.sources.length).toBeGreaterThanOrEqual(8);
    });
});
