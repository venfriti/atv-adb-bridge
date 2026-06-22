export default function Feed({ feedBoxRef, powered, onExpand, compact = false }) {
  return (
    <div className={compact ? "mobile-feed-thumb" : "feed-wrap"}>
      {compact ? (
        <>
          <span style={{ textAlign: "center" }}>
            <i className="ti ti-device-tv" aria-hidden="true" />
            <span>TV FEED</span>
          </span>
          <button className="expand-btn" onClick={onExpand} aria-label="Expand feed">
            <i className="ti ti-arrows-maximize" aria-hidden="true" />
            EXPAND
          </button>
          {!powered && <div className="feed-standby">STANDBY</div>}
        </>
      ) : (
        <div className="feed-box" ref={feedBoxRef}>
          <span className="feed-badge">
            <span className="feed-badge__dot" />
            LIVE
          </span>
          <button className="expand-btn" onClick={onExpand} aria-label="Expand to theater">
            <i className="ti ti-arrows-maximize" aria-hidden="true" />
            EXPAND
          </button>
          {!powered && <div className="feed-standby">STANDBY</div>}
        </div>
      )}
    </div>
  );
}

export function TheaterOverlay({ visible, powered, onMinimize, contentRef, phase, tvStyle = "modern", onToggleStyle }) {
  const isConsole = tvStyle === "console";
  const isPanel   = tvStyle === "studio";

  const frameClass     = `theater-modal-frame${isConsole ? " theater-modal-frame--console" : isPanel ? " theater-modal-frame--panel" : ""}`;
  const bezelTopClass  = `theater-bezel-top${isConsole ? " theater-bezel-top--console" : ""}`;
  const bezelSideClass = `theater-bezel-side${isConsole ? " theater-bezel-side--console" : ""}`;

  return (
    <>
      {visible && (
        <div
          className={`theater-backdrop theater-backdrop--${phase}`}
          onClick={onMinimize}
        />
      )}

      <div
        className="theater-modal-wrapper"
        style={visible ? undefined : { visibility: "hidden", pointerEvents: "none" }}
      >
        {/* Style-switch pill — cycles modern → console → panel → modern */}
        {visible && (
          <button
            className="theater-style-switch"
            onClick={onToggleStyle}
            aria-label={isConsole ? "Switch to panel view" : isPanel ? "Switch to modern TV" : "Switch to MCM console"}
          >
            <i className={`ti ${isConsole ? "ti-layout-panel-top" : isPanel ? "ti-device-tv" : "ti-armchair"}`} aria-hidden="true" />
            {isConsole ? "PANEL" : isPanel ? "TV" : "MCM"}
          </button>
        )}

        <div className={`theater-tv-shell${visible ? ` theater-tv-shell--${phase}` : ""}`}>

          {isPanel ? (
            /* ── Panel / lightbox style — no bezel, no stand ── */
            <div className={frameClass}>
              {/* Title bar */}
              <div className="theater-panel-header">
                <span className="theater-tv-led" aria-hidden="true" />
                <span className="theater-tv-brand theater-tv-brand--panel">remote<em>.</em></span>
                {visible && (
                  <button
                    className="theater-tv-close theater-tv-close--panel"
                    onClick={onMinimize}
                    aria-label="Minimize"
                    style={{ pointerEvents: "all" }}
                  >
                    <i className="ti ti-x" aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Screen — full width, no side bezels */}
              <div className="theater-screen-row">
                <div className="theater-content" ref={contentRef}>
                  {visible && (
                    <div className="feed-badge">
                      <span className="feed-badge__dot" />
                      LIVE
                    </div>
                  )}
                  {visible && !powered && (
                    <div className="feed-standby">STANDBY</div>
                  )}
                </div>
              </div>

              {/* Footer bar — spacing preserved, no download button */}
              <div className="theater-panel-footer" />
            </div>
          ) : (
            /* ── TV / Console style — bezel strips + stand ── */
            <div className={frameClass}>
              <div className={bezelTopClass} />

              <div className="theater-screen-row">
                <div className={bezelSideClass} />

                <div className="theater-content" ref={contentRef}>
                  {visible && (
                    <div className="feed-badge">
                      <span className="feed-badge__dot" />
                      LIVE
                    </div>
                  )}
                  {visible && !powered && (
                    <div className="feed-standby">STANDBY</div>
                  )}
                </div>

                <div className={bezelSideClass} />
              </div>

              {isConsole ? (
                /* Wood console lower panel */
                <div className="theater-tv-bar theater-tv-bar--console">
                  <div className="theater-grille" aria-hidden="true" />
                  <div className="theater-knobs" aria-hidden="true">
                    <div className="theater-knob" />
                    <div className="theater-knob theater-knob--2" />
                  </div>
                  <span className="theater-tv-led" aria-hidden="true" />
                  <span className="theater-tv-brand theater-tv-brand--console">remote<em>.</em></span>
                  {visible && (
                    <button
                      className="theater-tv-close theater-tv-close--console"
                      onClick={onMinimize}
                      aria-label="Minimize"
                      style={{ pointerEvents: "all" }}
                    >
                      <i className="ti ti-minimize" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ) : (
                /* Modern TV bottom bar */
                <div className="theater-tv-bar">
                  <span className="theater-tv-led" aria-hidden="true" />
                  <span className="theater-tv-brand">remote<em>.</em></span>
                  {visible && (
                    <button
                      className="theater-tv-close"
                      onClick={onMinimize}
                      aria-label="Minimize"
                      style={{ pointerEvents: "all" }}
                    >
                      <i className="ti ti-minimize" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Stand — only for TV and Console styles */}
          {!isPanel && (
            isConsole ? (
              <div className="theater-stand theater-stand--console" aria-hidden="true">
                <div className="theater-stand__leg theater-stand__leg--outer-l" />
                <div className="theater-stand__leg theater-stand__leg--inner-l" />
                <div className="theater-stand__leg theater-stand__leg--inner-r" />
                <div className="theater-stand__leg theater-stand__leg--outer-r" />
              </div>
            ) : (
              <div className="theater-stand" aria-hidden="true">
                <div className="theater-stand__neck" />
                <div className="theater-stand__foot" />
              </div>
            )
          )}

        </div>
      </div>
    </>
  );
}
