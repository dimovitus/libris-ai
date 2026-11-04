/** Ordered snapshot writes; a failed write is reported without poisoning later retries. */
export function createSerializedWriter<T>(write: (snapshot: T) => Promise<void>) {
  let tail: Promise<void> = Promise.resolve();
  return (snapshot: T): Promise<void> => {
    const captured = structuredClone(snapshot);
    const pending = tail.catch(() => {}).then(() => write(captured));
    tail = pending;
    return pending;
  };
}
