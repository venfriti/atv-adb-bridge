import { useState } from "react";

export default function StatusBar({
  ctrlStatus,    // 'connected' | 'stale' | 'pairing' | 'offline' | 'unpaired'
  adbReachable,  // boolean
  capture,
  onToggleCapture,
  onPair,
  onAdbReconnect,
}) {
  const [theme, setTheme]           = useState("dark");
  const [reconnecting, setReconnecting] = useState(false);

  const doReconnect = async () => {
    setReconnecting(true);
    try { await onAdbReconnect?.(); }
    finally { setReconnecting(false); }
  };

  const ctrlDot = {
    connected: "status-dot--green",
    stale:     "status-dot--amber",
    pairing:   "status-dot--amber",
    offline:   "status-dot--red",
    unpaired:  "status-dot--grey",
  }[ctrlStatus] ?? "status-dot--grey";

  const ctrlTitle = {
    connected: "Control: connected",
    stale:     "Control: stale",
    pairing:   "Control: pairing",
    offline:   "Control: offline",
    unpaired:  "Control: unpaired",
  }[ctrlStatus] ?? "Control";

  return (
    <div className="status-bar">
      <span className="status-bar__logo">
        remote<span>.</span>
      </span>

      <div className="status-bar__right">
        {/* Control state — dot colour is the signal */}
        <span className="status-pill" title={ctrlTitle}>
          <span className={`status-dot ${ctrlDot}`} />
          CTRL
        </span>

        {/* ADB state — dot colour is the signal */}
        <span
          className="status-pill"
          title={adbReachable ? "ADB: connected" : "ADB: unreachable"}
        >
          <span className={`status-dot ${adbReachable ? "status-dot--green" : "status-dot--red"}`} />
          ADB
        </span>

        {/* ADB reconnect */}
        <button
          className="theme-btn"
          onClick={doReconnect}
          disabled={reconnecting}
          title="Reconnect ADB"
        >
          <i className={`ti ${reconnecting ? "ti-loader-2" : "ti-plug-connected"}`} aria-hidden="true" />
        </button>

        {/* Keyboard capture — green icon when on, dimmed when off */}
        <button
          className={`theme-btn${capture ? " capture-btn--on" : " capture-btn--off"}`}
          onClick={onToggleCapture}
          title={`Keyboard capture: ${capture ? "on" : "off"}`}
        >
          <i className="ti ti-keyboard" aria-hidden="true" />
        </button>

        {/* Pair */}
        <button className="theme-btn" onClick={onPair} title="Pair with TV">
          <i className="ti ti-antenna" aria-hidden="true" />
        </button>

        {/* Theme toggle */}
        <button
          className="theme-btn"
          onClick={() => {
            const next = theme === "dark" ? "light" : "dark";
            setTheme(next);
            document.documentElement.setAttribute("data-theme", next);
          }}
          title="Toggle light/dark"
        >
          <i className={`ti ${theme === "dark" ? "ti-sun" : "ti-moon"}`} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
