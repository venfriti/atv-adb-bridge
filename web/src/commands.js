/*
  Declarative UI data. Two routing domains:
    - v2 keys  -> sent over the Protocol-v2 WebSocket (durable path).
    - adb apps/intents -> sent to the SEPARATE ADB intent service (fragile
      path; shares the ADB status light, greys out together when ADB down).
  Ids in the v2 sets must match the server's KEY_COMMANDS keys.
*/

export const DPAD = {
  up: { id: "DPAD_UP", label: "\u25B2" },
  down: { id: "DPAD_DOWN", label: "\u25BC" },
  left: { id: "DPAD_LEFT", label: "\u25C4" },
  right: { id: "DPAD_RIGHT", label: "\u25BA" },
  center: { id: "DPAD_CENTER", label: "OK" },
};

export const NAV_KEYS = [
  { id: "BACK", label: "Back" },
  { id: "HOME", label: "Home" },
  { id: "SETTINGS", icon: "ti-settings", label: "Settings" },
];

export const MEDIA_KEYS = [
  { id: "REWIND", icon: "ti-player-skip-back", label: "Rewind" },
  { id: "PLAY_PAUSE", icon: "ti-player-play", label: "Play / pause" },
  { id: "FAST_FORWARD", icon: "ti-player-skip-forward", label: "Forward" },
];

export const VOLUME_KEYS = [
  { id: "VOLUME_DOWN", label: "\u2013" },
  { id: "MUTE", icon: "ti-volume-off", label: "Mute" },
  { id: "VOLUME_UP", label: "+" },
];

/* ADB intent presets. `intent` matches a key in the ADB service's intent map.
   Order is deliberate: Stremio, YouTube, Spotify, Netflix. */
export const APPS = [
  { intent: "stremio", name: "Stremio" },
  { intent: "youtube", name: "YouTube" },
  { intent: "spotify", name: "Spotify" },
  { intent: "netflix", name: "Netflix" },
];

/* System presets (ADB). Wi-Fi intentionally omitted; Bluetooth maps to the
   Add-Accessory activity since the Xiaomi has no general Bluetooth page. */
export const SYSTEM = [
  { intent: "bluetooth", icon: "ti-bluetooth", name: "Bluetooth" },
  { intent: "settings", icon: "ti-settings", name: "Settings" },
];

export const STATE_COPY = {
  connected: { label: "Connected", tone: "good" },
  stale: { label: "No signal", tone: "warn" },
  pairing: { label: "Pairing", tone: "warn" },
  offline: { label: "Offline", tone: "bad" },
  unpaired: { label: "Not paired", tone: "bad" },
};
