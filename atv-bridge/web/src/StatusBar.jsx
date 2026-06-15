import { useState, useEffect } from "react";

export default function StatusBar({
  ctrlStatus,   // 'connected' | 'stale' | 'pairing' | 'offline' | 'unpaired'
  adbReachable, // boolean
  capture,
  onToggleCapture,
  onPair,
}) {
  const [theme, setTheme] = useState("dark");

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const ctrlDotClass = {
    connected: "status-dot--green",
    stale:     "status-dot--amber",
    pairing:   "status-dot--amber",
    offline:   "status-dot--red",
    unpaired:  "status-dot--grey",
  }[ctrlStatus] ?? "status-dot--grey";

  const ctrlLabel = {
    connected: "CONTROL · CONNECTED",
    stale:     "CONTROL · STALE",
    pairing:   "CONTROL · PAIRING",
    offline:   "CONTROL · OFFLINE",
    unpaired:  "CONTROL · UNPAIRED",
  }[ctrlStatus] ?? "CONTROL";

  return (
    <div className="status-bar">
      <span className="status-bar__logo">
        remote<span>.</span>
      </span>

      <div className="status-bar__right">
        {/* CONTROL status */}
        <span className="status-pill">
          <span className={`status-dot ${ctrlDotClass}`} />
          {ctrlLabel}
        </span>

        {/* ADB status */}
        <span className="status-pill">
          <span className={`status-dot ${adbReachable ? "status-dot--green" : "status-dot--red"}`} />
          ADB · {adbReachable ? "LIVE" : "DOWN"}
        </span>

        {/* Keyboard capture toggle */}
        <button
          className={`capture-btn${capture ? "" : " capture-btn--off"}`}
          onClick={onToggleCapture}
          title="Toggle keyboard capture"
        >
          <i className="ti ti-keyboard" aria-hidden="true" />
          CAPTURE {capture ? "ON" : "OFF"}
        </button>

        {/* Pair button */}
        <button className="theme-btn" onClick={onPair} title="Pair with TV">
          <i className="ti ti-antenna" aria-hidden="true" />
        </button>

        {/* Theme toggle */}
        <button
          className="theme-btn"
          onClick={() => setTheme(t => t === "dark" ? "light" : "dark")}
          title="Toggle light/dark"
        >
          <i className={`ti ${theme === "dark" ? "ti-sun" : "ti-moon"}`} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
