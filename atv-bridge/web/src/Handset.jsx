import { useState, useEffect, useCallback } from "react";

export default function Handset({ onCommand, capture }) {
  const [dpad, setDpad] = useState(null);
  const [powered, setPowered] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);

  // Flash a dpad direction for visual feedback
  const press = useCallback((dir) => {
    setDpad(dir);
    onCommand?.(dir);
    setTimeout(() => setDpad(null), 230);
  }, [onCommand]);

  // Keyboard capture
  useEffect(() => {
    if (!capture) return;
    const map = {
      ArrowUp: "up", ArrowDown: "down",
      ArrowLeft: "left", ArrowRight: "right",
      Enter: "ok", Escape: "back",
      Backspace: "back",
    };
    const handler = (e) => {
      const d = map[e.key];
      if (d) { e.preventDefault(); press(d); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [capture, press]);

  const da = (dir) => dpad === dir ? " dpad-btn--active" : "";
  const okA = dpad === "ok" ? " ok-btn--active" : "";

  return (
    <div className="handset">
      {/* Nubbin decoration */}
      <div className="handset__nub">
        <span className="handset__nub-dot" />
        <span className="handset__nub-bar" />
        <span className="handset__nub-dot" />
      </div>

      {/* Power */}
      <button
        className={`power-btn${powered ? " power-btn--on" : ""}`}
        onClick={() => { setPowered(p => !p); onCommand?.("power"); }}
        title="Power"
        aria-label="Power"
      >
        <i className="ti ti-power" aria-hidden="true" />
      </button>

      {/* D-pad */}
      <div className="dpad">
        <button className={`dpad-btn dpad-btn--up${da("up")}`}
          onClick={() => press("up")} aria-label="Up">
          <i className="ti ti-chevron-up" aria-hidden="true" />
        </button>
        <button className={`dpad-btn dpad-btn--down${da("down")}`}
          onClick={() => press("down")} aria-label="Down">
          <i className="ti ti-chevron-down" aria-hidden="true" />
        </button>
        <button className={`dpad-btn dpad-btn--left${da("left")}`}
          onClick={() => press("left")} aria-label="Left">
          <i className="ti ti-chevron-left" aria-hidden="true" />
        </button>
        <button className={`dpad-btn dpad-btn--right${da("right")}`}
          onClick={() => press("right")} aria-label="Right">
          <i className="ti ti-chevron-right" aria-hidden="true" />
        </button>
        <button className={`ok-btn${okA}`}
          onClick={() => press("ok")} aria-label="OK">
          OK
        </button>
      </div>

      {/* Nav row: Back / Home / Settings */}
      <div className="btn-row">
        <button className="ctrl-btn" onClick={() => onCommand?.("back")} aria-label="Back">
          <i className="ti ti-arrow-back-up" aria-hidden="true" /> Back
        </button>
        <button className="ctrl-btn" onClick={() => onCommand?.("home")} aria-label="Home">
          <i className="ti ti-home" aria-hidden="true" /> Home
        </button>
        <button className="ctrl-btn ctrl-btn--sq" onClick={() => onCommand?.("settings")} aria-label="Settings">
          <i className="ti ti-settings" aria-hidden="true" />
        </button>
      </div>

      {/* Media row: Prev / Play-Pause / Next */}
      <div className="btn-row">
        <button className="ctrl-btn" onClick={() => onCommand?.("prev")} aria-label="Previous">
          <i className="ti ti-player-skip-back" aria-hidden="true" />
        </button>
        <button className="ctrl-btn" onClick={() => { setPlaying(p => !p); onCommand?.("play_pause"); }} aria-label="Play/Pause">
          <i className={`ti ${playing ? "ti-player-pause" : "ti-player-play"}`} aria-hidden="true" />
        </button>
        <button className="ctrl-btn" onClick={() => onCommand?.("next")} aria-label="Next">
          <i className="ti ti-player-skip-forward" aria-hidden="true" />
        </button>
      </div>

      {/* Volume row: Vol– / Mute / Vol+ */}
      <div className="btn-row">
        <button className="ctrl-btn ctrl-btn--vol" onClick={() => onCommand?.("vol_down")} aria-label="Volume down">
          –
        </button>
        <button
          className="ctrl-btn"
          style={muted ? { borderColor: "var(--accent)", color: "var(--accent)" } : {}}
          onClick={() => { setMuted(m => !m); onCommand?.("mute"); }}
          aria-label="Mute"
        >
          <i className={`ti ${muted ? "ti-volume-off" : "ti-volume"}`} aria-hidden="true" />
        </button>
        <button className="ctrl-btn ctrl-btn--vol" onClick={() => onCommand?.("vol_up")} aria-label="Volume up">
          +
        </button>
      </div>
    </div>
  );
}
