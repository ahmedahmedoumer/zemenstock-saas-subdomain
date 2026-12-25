import { create } from "zustand";
import { persist } from "zustand/middleware";

/** Only one of these is open at a time. */
export type ShellPopover = "notifications" | "language" | "profile" | "profile-card" | "more";

type ShellState = {
  /** The sidebar on computers. Remembered in this browser. */
  sidebarOpen: boolean;
  /** The section whose child tabs are showing next to the sidebar. */
  section: string | null;
  /** A clicked section stays open when the pointer leaves. A hovered one closes. */
  pinned: boolean;
  popover: ShellPopover | null;
  toggleSidebar: () => void;
  hoverSection: (href: string | null) => void;
  clickSection: (href: string) => void;
  closeSection: () => void;
  setPopover: (popover: ShellPopover | null) => void;
  togglePopover: (popover: ShellPopover) => void;
};

/** What is open in the frame around the pages. Read one field at a time, so a change draws only what shows it. */
export const useShell = create<ShellState>()(
  persist(
    (set) => ({
      sidebarOpen: true,
      section: null,
      pinned: false,
      popover: null,
      toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen, section: null, pinned: false })),
      hoverSection: (href) => set((state) => (state.section === href ? state : { section: href, pinned: false })),
      clickSection: (href) =>
        set((state) => (state.section === href && state.pinned ? { section: null, pinned: false } : { section: href, pinned: true })),
      closeSection: () => set((state) => (state.section === null ? state : { section: null, pinned: false })),
      setPopover: (popover) => set({ popover }),
      togglePopover: (popover) => set((state) => ({ popover: state.popover === popover ? null : popover })),
    }),
    { name: "zemen-shell", partialize: (state) => ({ sidebarOpen: state.sidebarOpen }) },
  ),
);
