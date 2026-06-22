import { useState, useEffect } from "react";

/**
 * Stateful REST pairing flow.
 *
 * Props:
 *   needsPairing      — ctrlStatus === "unpaired": cert is gone, must start fresh
 *   pairingInProgress — ctrlStatus === "pairing":  server already started the
 *                       handshake and TV is showing the code; skip to input
 */
export function PairView({ needsPairing, pairingInProgress }) {
  const [phase, setPhase] = useState(() => {
    if (pairingInProgress) return "await_code";
    if (needsPairing)      return "idle";
    return "paired";
  });
  const [code, setCode]   = useState("");
  const [busy, setBusy]   = useState(false);
  const [msg,  setMsg]    = useState(
    pairingInProgress
      ? { tone: "good", text: "TV is showing a pairing code — enter it below." }
      : null
  );

  // Auto-start when the overlay opens because the device is unpaired.
  // Skip if pairing is already in progress (TV is already showing the code).
  useEffect(() => {
    if (needsPairing && !pairingInProgress) initiate();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function initiate() {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/tv/pair/initiate", { method: "POST" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) {
        // Server returns this when _pairing is already true but code is on screen.
        // Treat it as success — the user just needs to enter the code.
        if (j?.error?.includes("already in progress")) {
          setPhase("await_code");
          setMsg({ tone: "good", text: "TV is already showing a code — enter it below." });
          return;
        }
        throw new Error(j.error || "could not start pairing");
      }
      setPhase("await_code");
      setMsg({ tone: "good", text: j.message });
    } catch (e) {
      setMsg({ tone: "bad", text: e.message });
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    if (!code.trim()) return;
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/tv/pair/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || "pairing failed");
      setPhase("paired");
      setMsg({ tone: "good", text: j.message });
    } catch (e) {
      setMsg({ tone: "bad", text: e.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pair">
      <h2>Pair with your TV</h2>

      {phase === "paired" ? (
        <p>This bridge is paired. Re-pair only if the TV stops responding after a reset.</p>
      ) : (
        <p>
          Make sure the TV is on and on the same network.
          {phase === "idle"
            ? " Click Start pairing — the TV will display a code. Enter it below."
            : " Enter the code shown on your TV."}
        </p>
      )}

      {phase !== "paired" && (
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && phase === "await_code" && verify()}
          placeholder="······"
          maxLength={8}
          autoFocus={phase === "await_code"}
          disabled={phase !== "await_code"}
        />
      )}

      {phase === "idle" && (
        <button className="btn" onClick={initiate} disabled={busy}>
          {busy ? "Starting…" : "Start pairing"}
        </button>
      )}

      {phase === "await_code" && (
        <>
          <button className="btn" onClick={verify} disabled={busy || !code.trim()}>
            {busy ? "Verifying…" : "Finish pairing"}
          </button>
          <button className="btn secondary" onClick={initiate} disabled={busy}>
            Show a new code
          </button>
        </>
      )}

      {phase === "paired" && (
        <button
          className="btn secondary"
          onClick={() => { setPhase("idle"); setCode(""); setMsg(null); }}
        >
          Re-pair
        </button>
      )}

      {msg && (
        <div className={`banner${msg.tone === "bad" ? " bad" : ""}`}>
          {msg.text}
        </div>
      )}
    </div>
  );
}
