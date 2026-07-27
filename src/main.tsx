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
