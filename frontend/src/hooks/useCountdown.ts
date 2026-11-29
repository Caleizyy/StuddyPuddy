import { useCallback, useEffect, useState } from 'react';

// Counts down from a number of seconds to zero. start() begins again. Used to space out "send again".
export function useCountdown(initialSeconds = 0) {
  const [seconds, setSeconds] = useState(initialSeconds);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  const start = useCallback((from: number) => setSeconds(from), []);
  return { seconds, start };
}
