const listeners = new Set<() => void>();

export function onWriteQueued(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notifyWriteQueued() {
  for (const listener of listeners) listener();
}
