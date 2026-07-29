import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app/App';
import { ErrorBoundary } from './app/ErrorBoundary';
import { registerServiceWorker } from './offline/register';
import { recordError } from './app/diagnostics';
import './styles/app.css';

/*
 * Anything that escapes a component still has to be visible somewhere. On a
 * phone there is no console to open, so uncaught errors and rejected promises
 * go into the same local log the Diagnostics screen shows. Local only: nothing
 * here reports anywhere.
 */
window.addEventListener('error', (e) => recordError(e.error ?? e.message, 'uncaught error'));
window.addEventListener('unhandledrejection', (e) => recordError(e.reason, 'unhandled promise rejection'));

/*
 * Nothing here scrolls, so nothing should be restored.
 *
 * The stylesheet locks both the root element and the body, but a browser
 * restores the previous scroll position before any of it is applied: after
 * reading down the Offline readiness screen and reloading to take an update,
 * the chart came back shifted off the top of the window with a blank strip
 * beneath it. Telling the browser not to restore is the fix; the wind-back is
 * the belt to that pair of braces, for a reload that has already happened.
 */
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
/*
 * `window.scrollTo(0, 0)` alone was not enough, and was reported still failing:
 * the retained offset can sit on `document.body` rather than on the scrolling
 * element the window API addresses, so the root element was left about 160 px
 * above the viewport with a blank strip beneath it. Both are cleared
 * explicitly, and again after load, because a browser may restore the offset
 * after this module has run.
 */
function unscroll(): void {
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.documentElement.scrollLeft = 0;
  document.body.scrollTop = 0;
  document.body.scrollLeft = 0;
}
unscroll();
window.addEventListener('load', unscroll);
window.addEventListener('pageshow', unscroll);

const container = document.getElementById('root');
if (!container) throw new Error('Root element missing from index.html');

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

void registerServiceWorker();
