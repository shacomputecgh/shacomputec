import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { applyAccessibility } from "./lib/store";
import { initDomTranslation } from "./lib/domTranslate";
import { initFieldLabels } from "./lib/a11yFields";
import ErrorBoundary from "./components/ErrorBoundary";
import "./styles.css";

applyAccessibility();
initDomTranslation();
initFieldLabels();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </BrowserRouter>
  </React.StrictMode>
);
