/**
 * Minimal fetch helpers used by the build-time data synchronisation scripts.
 * These run in Node only. Nothing here ships to the browser.
 */

export const USER_AGENT =
  'TrafalgarLiveBattleMap/1.0 (https://github.com/alexckent/battleoftrafalgar; contact: alexcjkent@gmail.com) node-fetch';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Fetch with a descriptive User-Agent, retries and exponential backoff.
 * @param {string} url
 * @param {RequestInit & {retries?: number, label?: string}} [init]
 */
export async function politeFetch(url, init = {}) {
  const { retries = 4, label = url, ...rest } = init;
  let delay = 2000;
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch(url, {
        ...rest,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
          ...(rest.headers ?? {}),
        },
      });
      if (!res.ok) throw new Error(`${label}: HTTP ${res.status}`);
      return res;
    } catch (err) {
      lastError = err;
      if (attempt === retries) break;
      process.stderr.write(`  retry ${attempt + 1}/${retries} for ${label} (${err.message})\n`);
      await sleep(delay);
      delay *= 2;
    }
  }
  throw lastError;
}

export async function fetchJson(url, init) {
  const res = await politeFetch(url, init);
  return res.json();
}
