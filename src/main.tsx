import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { initTelemetry } from '@/services/telemetry';
import { App } from './App';
import './index.css';

initTelemetry();

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
