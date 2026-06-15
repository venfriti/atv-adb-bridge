import { useState, useEffect } from "react";

/** True when the viewport matches `query`. Drives the wide/narrow layout swap. */
export function useMediaQuery(query) {
  const [match, setMatch] = useState(
    typeof window !== "undefined" ? window.matchMedia(query).matches : false
  );
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setMatch(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return match;
}
