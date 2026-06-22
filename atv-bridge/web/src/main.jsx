import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles.css";

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(err) {
    return { error: err };
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "center",
          minHeight: "100vh", background: "#100e0b", color: "#e8ddc8",
          fontFamily: "'IBM Plex Mono', monospace", padding: "32px",
          flexDirection: "column", gap: "16px",
        }}>
          <div style={{ color: "#c8922a", fontSize: "12px", letterSpacing: ".1em" }}>RENDER ERROR</div>
          <pre style={{
            background: "#1a1714", border: "1px solid #3a3428", borderRadius: "8px",
            padding: "16px 20px", fontSize: "12px", color: "#9a8e7a",
            maxWidth: "640px", overflowX: "auto", whiteSpace: "pre-wrap",
          }}>
            {this.state.error?.message}
            {"\n\n"}
            {this.state.error?.stack}
          </pre>
          <button
            onClick={() => window.location.reload()}
            style={{
              background: "none", border: "1px solid #3a3428", borderRadius: "999px",
              color: "#9a8e7a", padding: "6px 18px", cursor: "pointer",
              fontFamily: "inherit", fontSize: "11px", letterSpacing: ".08em",
            }}
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
