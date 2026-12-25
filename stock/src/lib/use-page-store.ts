import { useRef } from "react";
import { createStore, useStore } from "zustand";

type Update<T> = Partial<T> | ((state: T) => Partial<T>);

/** A store whose `set` does nothing, and so redraws nothing, when every value it is given is already there. */
export function createPageStore<T extends object>(initial: () => T) {
  const store = createStore<T>()(() => initial());
  const set = (update: Update<T>) => {
    // Worked out before the state is read again: working it out may itself have called `set`.
    const next = typeof update === "function" ? update(store.getState()) : update;
    const state = store.getState();
    const keys = Object.keys(next) as (keyof T)[];
    if (keys.some((key) => !Object.is(state[key], next[key]))) store.setState(next);
  };
  return { store, set };
}

/**
 * A zustand store that belongs to one open page or form: two of them never share what was typed,
 * and it is gone when the page closes. `set` stays the same function for as long as the page is open.
 */
export function usePageStore<T extends object>(initial: () => T): [T, (update: Update<T>) => void] {
  const page = useRef<ReturnType<typeof createPageStore<T>> | null>(null);
  // Filled once, on the first drawing, and never replaced, so reading it while drawing is safe.
  /* eslint-disable react-hooks/refs */
  if (page.current === null) page.current = createPageStore(initial);
  const { store, set } = page.current;
  return [useStore(store), set];
  /* eslint-enable react-hooks/refs */
}
