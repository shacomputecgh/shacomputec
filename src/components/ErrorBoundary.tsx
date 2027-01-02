import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";

/** Shows a friendly way out if a page fails to draw, instead of a blank screen. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Page error:", error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="activation-page">
        <div className="activation-card" role="alert">
          <h1>Something went wrong on this page</h1>
          <p className="muted">
            Your saved records are safe. Reload the page to try again. If the problem stays, go back to the dashboard and
            open the page again.
          </p>
          <div className="actions" style={{ marginTop: 14 }}>
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              Reload page
            </button>
            <a className="btn" href="/">
              Go to dashboard
            </a>
          </div>
        </div>
      </div>
    );
  }
}
