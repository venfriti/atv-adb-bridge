import { useState, useEffect, useCallback } from "react";

/**
 * Theme: defaults to OS (prefers-color-scheme) on launch. A manual toggle
 * sets data-theme on <html>, which overrides the media query. We cycle
 * system -> light -> dark -> system. No browser storage (artifacts forbid it
 * and this is a LAN tool); the choice resets on reload, which is fine since
 * "system" is the sensible default each launch.
 */
const ORDER = ["system", "light", "dark"];

export function useTheme() {
  const [mode, setMode] = useState("system");

  useEffect(() => {
    const root = document.documentElement;
    if (mode === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", mode);
  }, [mode]);

  const cycle = useCallback(() => {
    setMode((m) => ORDER[(ORDER.indexOf(m) + 1) % ORDER.length]);
  }, []);

  return { mode, cycle };
}
