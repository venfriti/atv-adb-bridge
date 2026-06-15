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

/**
 * Theater overlay — always in the DOM (hidden via visibility when closed) so the
 * content ref is always valid for iframe position measurement.
 */
export function TheaterOverlay({ visible, powered, currentApp, onMinimize, contentRef, phase }) {
  return (
    <>
      {/* Dim backdrop — only rendered when visible */}
      {visible && (
        <div
          className={`theater-backdrop theater-backdrop--${phase}`}
          onClick={onMinimize}
        />
      )}

      {/* Modal frame — always rendered for measurement, hidden when not visible */}
      <div
        className="theater-modal-wrapper"
        style={visible ? undefined : { visibility: "hidden", pointerEvents: "none" }}
      >
        <div className={`theater-modal-frame${visible ? ` theater-modal-frame--${phase}` : ""}`}>
          <div className="theater-header">
            <span className="theater-header__title">
              <span className="theater-header__dot" />
              {currentApp || "TV FEED"}
            </span>
            {visible && (
              <button className="theater-header__close" onClick={onMinimize} aria-label="Minimize">
                <i className="ti ti-x" aria-hidden="true" />
              </button>
            )}
          </div>
          {/* Transparent placeholder — measured to position the floating iframe */}
          <div className="theater-content" ref={contentRef} />
          {visible && !powered && (
            <div className="feed-standby theater-standby">STANDBY</div>
          )}
        </div>
      </div>
    </>
  );
}
