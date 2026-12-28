import React from 'react';
import { createRoot } from 'react-dom/client';
import { configure } from '@gravity-ui/uikit';
import '@gravity-ui/uikit/styles/styles.css';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './App.css';

configure({ lang: 'ru' });

// Любая непойманная ошибка до/вне React не оставляет пустую страницу.
function showFatal(message: string): void {
  const el = document.getElementById('root');
  if (!el || el.childElementCount > 0) return;
  el.innerHTML =
    '<div class="mbe-fatal"><h2>Ошибка запуска</h2><pre>' +
    String(message).replace(/[<&>]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c] ?? c) +
    '</pre><p>Попробуйте обновить страницу (F5).</p></div>';
}
window.addEventListener('error', (e) => showFatal(e.error?.message ?? e.message ?? String(e.error)));
window.addEventListener('unhandledrejection', (e) => {
  const r = e.reason;
  showFatal(r instanceof Error ? r.message : String(r));
});

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <ErrorBoundary><App /></ErrorBoundary>
    </React.StrictMode>,
  );
}
