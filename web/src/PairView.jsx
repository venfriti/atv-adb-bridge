import { useState } from "react";

/* Stateful REST pairing flow against the v2 bridge. Initiate -> TV shows a
   code -> verify with the code exactly as displayed. Same server-side
   AndroidRemote instance spans both calls. */
export function PairView({ needsPairing }) {
  const [phase, setPhase] = useState(needsPairing ? "idle" : "paired");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  async function initiate() {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/tv/pair/initiate", { method: "POST" });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.error || "could not start pairing");
      setPhase("await_code"); setMsg({ tone: "good", text: j.message });
    } catch (e) { setMsg({ tone: "bad", text: e.message }); }
    finally { setBusy(false); }
  }

  async function verify() {
    if (!code.trim()) return;
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/tv/pair/verify", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: code.trim() }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.error || "pairing failed");
      setPhase("paired"); setMsg({ tone: "good", text: j.message });
    } catch (e) { setMsg({ tone: "bad", text: e.message }); }
    finally { setBusy(false); }
  }

  return (
    <div className="pair">
      <h2>Pair with your TV</h2>
      {phase === "paired"
        ? <p>This bridge is paired. Re-pair only if the TV stops responding after a reset or unpair.</p>
        : <p>Make sure the TV is on and on the same network. Press start, then type the six-character code shown on the TV exactly as it appears.</p>}

      {phase === "idle" && <button className="btn" onClick={initiate} disabled={busy}>{busy ? "Starting…" : "Start pairing"}</button>}

      {phase === "await_code" && (
        <>
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="······" maxLength={8} autoFocus />
          <button className="btn" onClick={verify} disabled={busy || !code.trim()}>{busy ? "Verifying…" : "Finish pairing"}</button>
          <button className="btn secondary" onClick={initiate} disabled={busy}>Show a new code</button>
        </>
      )}

      {phase === "paired" && <button className="btn secondary" onClick={() => { setPhase("idle"); setCode(""); setMsg(null); }}>Re-pair</button>}

      {msg && <div className={`banner ${msg.tone === "bad" ? "bad" : ""}`}>{msg.text}</div>}
    </div>
  );
}
