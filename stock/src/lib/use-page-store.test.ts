import { describe, expect, it, vi } from "vitest";
import { createPageStore } from "./use-page-store";

describe("createPageStore", () => {
  it("changes only the values it is given", () => {
    const { store, set } = createPageStore(() => ({ name: "", qty: 1 }));
    set({ name: "Teff" });
    set((state) => ({ qty: state.qty + 1 }));
    expect(store.getState()).toEqual({ name: "Teff", qty: 2 });
  });

  it("tells nobody when nothing changed", () => {
    const { store, set } = createPageStore(() => ({ name: "Teff", qty: 1 }));
    const heard = vi.fn();
    store.subscribe(heard);
    set({ name: "Teff" });
    set((state) => ({ qty: state.qty }));
    expect(heard).not.toHaveBeenCalled();
    set({ name: "Teff", qty: 2 });
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("keeps an inner change made while another is worked out", () => {
    const { store, set } = createPageStore(() => ({ a: 0, b: 0 }));
    set(() => {
      set({ b: 5 });
      return { a: 1 };
    });
    expect(store.getState()).toEqual({ a: 1, b: 5 });
    set((state) => {
      set({ b: 6 });
      return { a: state.a };
    });
    expect(store.getState()).toEqual({ a: 1, b: 6 });
  });
});
