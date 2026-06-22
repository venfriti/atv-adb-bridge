import { useState } from "react";

// These map to preset intents in atv-adb
const APPS = ["Stremio", "YouTube", "Spotify", "Netflix"];
const SYSTEM = [
  { label: "Bluetooth", icon: "ti-bluetooth", preset: "bluetooth" },
  { label: "Settings",  icon: "ti-settings",  preset: "settings"  },
];

export default function AdbZone({ adbReachable, onAppLaunch, onSysAction, onTextSend }) {
  const [activeApp, setActiveApp] = useState("YouTube");
  const [textVal, setTextVal]     = useState("");

  const handleApp = (app) => {
    setActiveApp(app);
    onAppLaunch?.(app.toLowerCase());
  };

  const handleSend = () => {
    if (!textVal.trim()) return;
    onTextSend?.(textVal.trim());
    setTextVal("");
  };

  const dimClass = adbReachable ? "" : " adb-section--dimmed";

  return (
    <>
      {/* Now open + app launch */}
      <div className={`adb-section${dimClass}`} style={{ paddingTop: 20 }}>
        <div className="now-open-label">NOW OPEN</div>
        <div className="now-open-app">{activeApp}</div>

        <div className="section-label">APPS</div>
        <div className="app-grid">
          {APPS.map((app) => (
            <button
              key={app}
              className={`app-btn${activeApp === app ? " app-btn--active" : ""}`}
              onClick={() => handleApp(app)}
            >
              {app}
              <span className="app-btn__dot" />
            </button>
          ))}
        </div>
      </div>

      {/* System ADB */}
      <div className={`adb-section${dimClass}`} style={{ paddingTop: 8 }}>
        <div className="section-label">SYSTEM · ADB</div>
        <div className="system-row">
          {SYSTEM.map((s) => (
            <button
              key={s.preset}
              className="sys-btn"
              onClick={() => onSysAction?.(s.preset)}
              aria-label={s.label}
            >
              <i className={`ti ${s.icon}`} aria-hidden="true" />
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Text input */}
      <div className={`adb-section${dimClass}`} style={{ paddingTop: 4 }}>
        <div className="section-label">TYPE ON TV · ADB</div>
        <div className="text-send">
          <input
            className="text-input"
            type="text"
            placeholder="Send text..."
            value={textVal}
            onChange={(e) => setTextVal(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
          />
          <button className="send-btn" onClick={handleSend} aria-label="Send">
            <i className="ti ti-send" aria-hidden="true" />
          </button>
        </div>
      </div>
    </>
  );
}
