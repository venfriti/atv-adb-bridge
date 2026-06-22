import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useTV } from "./useTV";
import StatusBar from "./StatusBar";
import Handset   from "./Handset";
import Feed, { TheaterOverlay } from "./Feed";
import AdbZone   from "./AdbZone";
import { PairView } from "./PairView";

const CMD_MAP = {
  up: "DPAD_UP", down: "DPAD_DOWN", left: "DPAD_LEFT", right: "DPAD_RIGHT",
  ok: "DPAD_CENTER", back: "BACK", home: "HOME",
  play_pause: "PLAY_PAUSE", prev: "PREVIOUS", next: "NEXT",
  vol_up: "VOLUME_UP", vol_down: "VOLUME_DOWN", mute: "MUTE", power: "POWER",
};

const udid = (typeof window !== "undefined" && window.__TV_ADB_ADDR__) || "192.168.1.63:5555";
const _scrcpyHost = typeof window !== "undefined" ? window.location.hostname : "localhost";
const wsProxy = `ws://${_scrcpyHost}:8000/?action=proxy-adb&remote=tcp:8886&udid=${udid}`;
const FEED_SRC =
  (typeof window !== "undefined" && window.__WSSCRCPY_URL__) ||
  `http://${_scrcpyHost}:8000/#!action=stream&udid=${udid}&player=mse&ws=${encodeURIComponent(wsProxy)}`;

export default function App() {
  const { snapshot, adbReachable, sendKey, fireIntent, sendText, reconnectAdb } = useTV();
  const [capture,   setCap]       = useState(true);
  const [theater,   setTheater]   = useState(false);
  const [theaterPhase, setTheaterPhase] = useState("idle");
  const [iframeExpanded, setIframeExpanded] = useState(false);
  const [showPair,      setShowPair]      = useState(false);
  const [pairDismissed, setPairDismissed] = useState(false);
  const [mobileTab, setMobileTab] = useState("REMOTE");
  const [tvStyle,   setTvStyle]   = useState(() => localStorage.getItem("tvStyle") || "modern");

  const feedBoxRef       = useRef(null);
  const theaterContentRef = useRef(null);

  // Measured rects (updated on mount + resize)
  const [theaterRect, setTheaterRect] = useState(null);
  const [feedBoxRect,  setFeedBoxRect]  = useState(null);

  const ctrlStatus = snapshot.state;
  const powered    = snapshot.powered ?? true;
  const currentApp = snapshot.currentApp || "TV";
  // showPair = user explicitly opened the modal (always wins)
  // auto-show only when not dismissed — cancel button sets dismissed=true
  // dismissed resets when the TV connects successfully
  const pairOpen = showPair || (!pairDismissed && (ctrlStatus === "unpaired" || ctrlStatus === "pairing"));

  useEffect(() => {
    if (ctrlStatus === "connected") setPairDismissed(false);
  }, [ctrlStatus]);

  /* ── Measure both rects ── */
  const measureRects = useCallback(() => {
    if (theaterContentRef.current) {
      const r = theaterContentRef.current.getBoundingClientRect();
      setTheaterRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    }
    if (feedBoxRef.current) {
      const r = feedBoxRef.current.getBoundingClientRect();
      if (r.width > 0) {
        // 1px inset so the feed-box border frames the iframe
        setFeedBoxRect({ top: r.top + 1, left: r.left + 1, width: r.width - 2, height: r.height - 2 });
      } else {
        // feed-box is hidden (e.g. mobile layout — desktop col is display:none)
        setFeedBoxRect(null);
      }
    }
  }, []);

  useEffect(() => {
    measureRects();
    window.addEventListener("resize", measureRects);
    return () => window.removeEventListener("resize", measureRects);
  }, [measureRects]);

  /* ── Iframe inline style: always at theaterRect, collapsed via CSS transform ── */
  const iframeStyle = useMemo(() => {
    if (!theaterRect) return null;

    const base = {
      top:    theaterRect.top,
      left:   theaterRect.left,
      width:  theaterRect.width,
      height: theaterRect.height,
      // When expanded: sit above the theater-modal-wrapper (z-index 202) so
      // the iframe isn't blocked by the stacking context of the bezel frame.
      // Bezel elements (bezel-top, bezel-sides, tv-bar) are in the z-202 layer
      // but positioned AROUND the screen area, so they still frame the iframe.
      zIndex: theater || iframeExpanded ? 203 : 2,
      borderRadius: iframeExpanded
        ? (tvStyle === "console" ? "8px" : tvStyle === "studio" ? "0" : "0 0 13px 13px")
        : "13px",
    };

    if (!iframeExpanded && feedBoxRect) {
      // Scale + translate the theater-sized iframe to visually fill the feed-box.
      // ws-scrcpy always sees theaterRect dimensions → full-res stream.
      const s  = feedBoxRect.width / theaterRect.width;
      const tx = feedBoxRect.left - theaterRect.left;
      const ty = feedBoxRect.top  - theaterRect.top;
      base.transform       = `translate(${tx}px, ${ty}px) scale(${s})`;
      base.transformOrigin = "0 0";
    } else if (!iframeExpanded) {
      // Mobile: no feed-box in the layout — park iframe off-screen while keeping
      // the WebSocket stream alive (visibility:hidden would suspend it).
      base.transform       = "translate(-9999px, 0)";
      base.transformOrigin = "0 0";
    }

    return base;
  }, [iframeExpanded, theater, theaterRect, feedBoxRect, tvStyle]);

  /* ── Theater open / close ── */
  const openTheater = useCallback(() => {
    setTheater(true);
    setIframeExpanded(true);
    setTheaterPhase("enter");
    setTimeout(() => setTheaterPhase("idle"), 580);
  }, []);

  const closeTheater = useCallback(() => {
    // Start iframe collapsing and backdrop exiting simultaneously
    setIframeExpanded(false);
    setTheaterPhase("exit");
    setTimeout(() => {
      setTheater(false);
      setTheaterPhase("idle");
    }, 430);
  }, []);

  const handleCommand = useCallback((cmd) => {
    if (cmd === "settings") { fireIntent("settings"); return; }
    const id = CMD_MAP[cmd];
    if (id) sendKey(id);
  }, [sendKey, fireIntent]);

  const handleAppLaunch    = useCallback((k) => fireIntent(k),    [fireIntent]);
  const handleSysAction    = useCallback((p) => fireIntent(p),    [fireIntent]);
  const handleTextSend     = useCallback((t) => sendText(t),      [sendText]);
  const handleAdbReconnect = useCallback(() => reconnectAdb(),    [reconnectAdb]);

  const toggleTvStyle = useCallback(() => {
    setTvStyle(s => {
      const order = ["modern", "console", "studio"];
      const next = order[(order.indexOf(s) + 1) % order.length];
      localStorage.setItem("tvStyle", next);
      return next;
    });
  }, []);

  return (
    <div className="app-shell">
      <StatusBar
        ctrlStatus={ctrlStatus}
        adbReachable={adbReachable}
        capture={capture}
        onToggleCapture={() => setCap(c => !c)}
        onPair={() => { setShowPair(true); setPairDismissed(false); }}
        onAdbReconnect={handleAdbReconnect}
      />

      {pairOpen && (
        <div className="pair-overlay" onClick={e => { if (e.target === e.currentTarget) { setShowPair(false); setPairDismissed(true); } }}>
          <div className="pair-card">
            <button className="pair-card__close" onClick={() => { setShowPair(false); setPairDismissed(true); }} aria-label="Close">
              <i className="ti ti-x" aria-hidden="true" />
            </button>
            <PairView
              needsPairing={ctrlStatus === "unpaired"}
              pairingInProgress={ctrlStatus === "pairing"}
            />
          </div>
        </div>
      )}

      {/* Single always-on iframe — DOM stays at theater size, CSS transform collapses it */}
      {iframeStyle && (
        <iframe
          src={FEED_SRC}
          title="TV feed"
          className="tv-feed-iframe"
          style={{
            top:             iframeStyle.top,
            left:            iframeStyle.left,
            width:           iframeStyle.width,
            height:          iframeStyle.height,
            zIndex:          iframeStyle.zIndex,
            borderRadius:    iframeStyle.borderRadius,
            transform:       iframeStyle.transform,
            transformOrigin: iframeStyle.transformOrigin,
          }}
        />
      )}

      {/* ── DESKTOP / TABLET layout ── */}
      <div className="layout-main">
        <div className="handset-col">
          <Handset onCommand={handleCommand} capture={capture} />
        </div>
        <div className="right-col">
          <Feed feedBoxRef={feedBoxRef} powered={powered} onExpand={openTheater} />
          <AdbZone
            adbReachable={adbReachable}
            onAppLaunch={handleAppLaunch}
            onSysAction={handleSysAction}
            onTextSend={handleTextSend}
            onAdbReconnect={handleAdbReconnect}
          />
          <div className="right-col__spacer" />
        </div>
      </div>

      {/* ── MOBILE layout: tabs ── */}
      <MobileLayout
        mobileTab={mobileTab}
        setMobileTab={setMobileTab}
        powered={powered}
        adbReachable={adbReachable}
        capture={capture}
        handleCommand={handleCommand}
        handleAppLaunch={handleAppLaunch}
        handleSysAction={handleSysAction}
        handleTextSend={handleTextSend}
        handleAdbReconnect={handleAdbReconnect}
        onExpand={openTheater}
      />

      {/* Theater overlay — always in DOM (hidden when closed) for accurate rect measurement */}
      <TheaterOverlay
        visible={theater}
        powered={powered}
        onMinimize={closeTheater}
        contentRef={theaterContentRef}
        phase={theaterPhase}
        tvStyle={tvStyle}
        onToggleStyle={toggleTvStyle}
      />
    </div>
  );
}

function MobileLayout({
  mobileTab, setMobileTab,
  powered, adbReachable, capture,
  handleCommand, handleAppLaunch, handleSysAction, handleTextSend, handleAdbReconnect,
  onExpand,
}) {
  return (
    <>
      <div className="tab-content" style={{ display: "contents" }}>
        {mobileTab === "REMOTE" && (
          <div className="mobile-remote-tab">
            <Feed compact powered={powered} onExpand={onExpand} />
            <div className="handset-col">
              <Handset onCommand={handleCommand} capture={capture} />
            </div>
          </div>
        )}

        {mobileTab === "APPS" && (
          <div style={{ overflowY: "auto", flex: 1 }}>
            <AdbZone
              adbReachable={adbReachable}
              onAppLaunch={handleAppLaunch}
              onSysAction={handleSysAction}
              onTextSend={handleTextSend}
              onAdbReconnect={handleAdbReconnect}
            />
          </div>
        )}

        {mobileTab === "SYSTEM" && (
          <MobileSystemTab
            handleSysAction={handleSysAction}
            handleTextSend={handleTextSend}
          />
        )}
      </div>

      <div className="tab-bar">
        {["REMOTE", "APPS", "SYSTEM"].map((tab) => (
          <button
            key={tab}
            className={`tab-pill${mobileTab === tab ? " tab-pill--active" : ""}`}
            onClick={() => setMobileTab(tab)}
          >
            {tab}
          </button>
        ))}
      </div>
    </>
  );
}

function MobileSystemTab({ handleSysAction, handleTextSend }) {
  const [textVal, setTextVal] = useState("");

  const doSend = () => {
    if (!textVal.trim()) return;
    handleTextSend?.(textVal.trim());
    setTextVal("");
  };

  return (
    <div style={{ padding: "20px 18px", overflowY: "auto", flex: 1 }}>
      <div className="section-label" style={{ marginBottom: 12 }}>SYSTEM · ADB</div>
      <div className="system-row" style={{ marginBottom: 16 }}>
        <button className="sys-btn" onClick={() => handleSysAction("bluetooth")}>
          <i className="ti ti-bluetooth" aria-hidden="true" /> Bluetooth
        </button>
        <button className="sys-btn" onClick={() => handleSysAction("settings")}>
          <i className="ti ti-settings" aria-hidden="true" /> Settings
        </button>
      </div>
      <div className="section-label" style={{ marginBottom: 8 }}>TYPE ON TV · ADB</div>
      <div className="text-send">
        <input
          className="text-input"
          type="text"
          placeholder="Send text..."
          value={textVal}
          onChange={(e) => setTextVal(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && doSend()}
        />
        <button className="send-btn" onClick={doSend}>
          <i className="ti ti-send" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
