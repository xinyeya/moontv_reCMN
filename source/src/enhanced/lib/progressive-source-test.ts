/** Stream results into the speed list, selecting only the first successful source. */
export function createProgressiveSourceTester<T, R>(
  test: (source: T) => Promise<R>,
  onResult: (source: T, result: R) => void,
  onFirstSuccess: (source: T) => void,
  isCancelled: () => boolean
) {
  let selected = false;
  return async (source: T): Promise<void> => {
    try {
      const result = await test(source);
      if (isCancelled()) return;
      onResult(source, result);
      if (!selected) {
        selected = true;
        onFirstSuccess(source);
      }
    } catch {
      // Failed probes must not prevent another source from starting playback.
    }
  };
}
