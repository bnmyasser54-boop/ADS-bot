import { useEffect, useRef, useState } from "react";

/** `value` once a second at most, for lists that are read rather than watched. */
export function useSlowly<T>(value: T): T {
  const [shown, setShown] = useState(value);
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);

  useEffect(() => {
    const timer = setInterval(() => setShown(() => latest.current), 1_000);
    return () => clearInterval(timer);
  }, []);

  return shown;
}
