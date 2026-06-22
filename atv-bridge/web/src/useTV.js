/*
  The single React seam over the two framework-agnostic clients:
    - tvSocket  -> Protocol-v2 control + telemetry (durable)
    - adbClient -> ADB intent service for apps/system/text (fragile)
  If the UI is rebuilt, both client modules are reused as-is; only this hook
  changes.
*/
import { useEffect, useState, useCallback } from "react";
import { tvSocket } from "./tvSocket.js";
import { adbClient } from "./adbClient.js";

export function useTV() {
  const [snapshot, setSnapshot] = useState(tvSocket.getState());
  const [link, setLink] = useState(tvSocket.linkState());
  const [adbReachable, setAdbReachable] = useState(adbClient.reachable());
  const [lastError, setLastError] = useState(null);

  useEffect(() => {
    tvSocket.start();
    const unsubTv = tvSocket.subscribe((msg) => {
      if (msg.type === "state") {
        const { type, ...snap } = msg;
        setSnapshot(snap);
      } else if (msg.type === "link") {
        setLink(msg.link);
      } else if (msg.type === "device_error" || msg.type === "error") {
        setLastError(msg.error);
      }
    });

    adbClient.startHealthPolling();
    const unsubAdb = adbClient.subscribe(setAdbReachable);

    return () => {
      unsubTv();
      unsubAdb();
      adbClient.stopHealthPolling();
    };
  }, []);

  const sendKey = useCallback((id) => tvSocket.sendKey(id), []);

  const fireIntent = useCallback(async (name) => {
    try { await adbClient.intent(name); }
    catch (e) { setLastError(e.message); }
  }, []);

  const sendText = useCallback(async (text) => {
    try { await adbClient.sendText(text); }
    catch (e) { setLastError(e.message); }
  }, []);

  const reconnectAdb = useCallback(async () => {
    try { await adbClient.reconnect(); }
    catch (e) { setLastError(e.message); }
  }, []);

  return { snapshot, link, adbReachable, lastError, sendKey, fireIntent, sendText, reconnectAdb };
}
