import { jsx as _jsx } from "react/jsx-runtime";
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app/App';
import { ErrorBoundary } from './app/ErrorBoundary';
import { registerServiceWorker } from './offline/register';
import './styles/app.css';
const container = document.getElementById('root');
if (!container)
    throw new Error('Root element missing from index.html');
createRoot(container).render(_jsx(StrictMode, { children: _jsx(ErrorBoundary, { children: _jsx(App, {}) }) }));
void registerServiceWorker();
