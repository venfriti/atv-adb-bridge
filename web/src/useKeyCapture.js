import { useEffect, useState, useCallback, useRef } from "react";

/**
 * Global keyboard capture. When ON, physical Arrow/Enter/Esc/Backspace keys
 * forward to the v2 socket as remote commands. Suspended automatically while
 * focus is in a text input/textarea (so typing a pairing code or search text
 * doesn't fire D-pad events), and globally toggleable from the UI.
 */
const KEY_MAP = {
  ArrowUp: "DPAD_UP",
  ArrowDown: "DPAD_DOWN",
  ArrowLeft: "DPAD_LEFT",
  ArrowRight: "DPAD_RIGHT",
  Enter: "DPAD_CENTER",
  Escape: "BACK",
  Backspace: "BACK",
};

function isEditable(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
}

export function useKeyCapture(sendKey, enabledByCaller) {
  const [enabled, setEnabled] = useState(true);
  const sendRef = useRef(sendKey);
  sendRef.current = sendKey;

  const toggle = useCallback(() => setEnabled((e) => !e), []);

  useEffect(() => {
    if (!enabled || !enabledByCaller) return;
    const onKey = (e) => {
      if (isEditable(document.activeElement)) return; // never hijack typing
      const cmd = KEY_MAP[e.key];
      if (!cmd) return;
      e.preventDefault();
      sendRef.current(cmd);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, enabledByCaller]);

  return { capturing: enabled && enabledByCaller, enabled, toggle };
}
