import { AsyncLocalStorage } from 'node:async_hooks';

const actors = new AsyncLocalStorage<string | null>();

export function runWithActor<T>(actorId: string | null, work: () => T) {
  return actors.run(actorId, work);
}

export function currentActor() {
  const value = actors.getStore();
  return value?.trim() ? value.trim() : null;
}
