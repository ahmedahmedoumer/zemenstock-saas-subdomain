"use client";

import { useLayoutEffect, useRef, type ComponentProps } from "react";

const CLOSING_MS = 180;

/**
 * The dimmed layer behind a pop-up. It fades in while the box inside rises, and fades out again after React
 * has taken the pop-up away, so a page can keep showing it with a plain condition.
 */
export function ModalLayer({ className = "", ...props }: ComponentProps<"div">) {
  const layer = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const node = layer.current;
    if (!node) return;
    // Beside the page rather than in it, where one more child could shift the others.
    const host = node.closest(".tg-app") ?? document.body;
    const leave = () => {
      if (node.isConnected || !host.isConnected) return;
      // What is left is only a picture of the closed pop-up: it takes no clicks, focus or reading.
      const ghost = node.cloneNode(true) as HTMLElement;
      ghost.inert = true;
      ghost.setAttribute("aria-hidden", "true");
      ghost.removeAttribute("role");
      ghost.querySelectorAll("[role],[id],[name]").forEach((child) => ["role", "id", "name"].forEach((name) => child.removeAttribute(name)));
      ghost.classList.add("is-closing");
      host.append(ghost);
      window.setTimeout(() => ghost.remove(), CLOSING_MS);
    };
    // This runs just before React removes the pop-up, and `leave` just after, still ahead of the next picture.
    return () => queueMicrotask(leave);
  }, []);

  return <div ref={layer} className={`modal-layer ${className}`} {...props} />;
}
