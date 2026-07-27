import { defineConfig, devices } from '@playwright/test';
/**
 * End-to-end tests run against the *production* build served by `vite preview`,
 * so the service worker, the asset manifest and the real data files are all
 * exercised exactly as they will be when deployed.
 *
 * The primary device profile matches an iPhone 12 Pro Max: 428 × 926 CSS
 * pixels at devicePixelRatio 3, in both orientations.
 */
const IPHONE_12_PRO_MAX = {
    viewport: { width: 428, height: 926 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
};
export default defineConfig({
    testDir: './tests/e2e',
    fullyParallel: false,
    workers: 1,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
    timeout: 90_000,
    expect: { timeout: 15_000 },
    use: {
        baseURL: 'http://127.0.0.1:4173',
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
        permissions: [],
    },
    projects: [
        {
            name: 'iphone-12-pro-max-landscape',
            use: {
                ...devices['Desktop Chrome'],
                ...IPHONE_12_PRO_MAX,
                viewport: { width: 926, height: 428 },
            },
        },
        {
            name: 'iphone-12-pro-max-portrait',
            use: { ...devices['Desktop Chrome'], ...IPHONE_12_PRO_MAX },
        },
    ],
    webServer: {
        command: 'npm run preview',
        url: 'http://127.0.0.1:4173',
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
    },
});
