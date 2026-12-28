import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { AppErrorBoundary } from "@/components/AppErrorBoundary";
import { installPreloadErrorRecovery } from "@/services/preloadRecovery";
import { initTelemetry } from "@/services/telemetry";

import { App } from "./App";

import "./index.css";

installPreloadErrorRecovery();

initTelemetry();

const rootEl = document.querySelector("#root");

if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </StrictMode>
  );
}
