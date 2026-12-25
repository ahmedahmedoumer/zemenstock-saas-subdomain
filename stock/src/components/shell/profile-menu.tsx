"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { memo } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useT } from "@/lib/appearance";
import { authClient } from "@/lib/auth-client";
import { scopeTelegramHref } from "@/lib/telegram";
import { useHydrated } from "@/lib/use-hydrated";
import { useShell } from "@/stores/shell";
import { ModalLayer } from "@/components/modal-layer";

async function desktopVersion() {
  const answer = await fetch("/api/desktop/info");
  if (!answer.ok) return null;
  return ((await answer.json()) as { version: string | null }).version;
}

export const ProfileMenu = memo(function ProfileMenu() {
  const { data: session } = authClient.useSession();
  const t = useT();
  const ready = useHydrated();
  const open = useShell((state) => state.popover === "profile");
  const profile = useShell((state) => state.popover === "profile-card");
  const setPopover = useShell((state) => state.setPopover);
  // The version of the installer on the server. Null when there is none to offer.
  const { data: desktopApp } = useQuery({ queryKey: ["desktop-release"], queryFn: desktopVersion, enabled: open, staleTime: Infinity });
  const logout = useMutation({
    mutationFn: async () => {
      setPopover(null);
      await authClient.signOut();
      // Leaving the page also drops what it had loaded, so the next person at this computer starts empty.
      window.location.replace(scopeTelegramHref("/login"));
    },
  });
  const name = session?.user.name || "Account";
  const email = session?.user.email || "";

  return (
    <>
      <DropdownMenu open={open} onOpenChange={(next) => setPopover(next ? "profile" : null)}>
        <DropdownMenuTrigger
          aria-label={t("profile")}
          className="flex size-9 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--theme)_14%,var(--card))] text-xs font-semibold text-[var(--theme)] outline-none"
        >
          {ready ? initials(name) : "ZS"}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="truncate">{name}</DropdownMenuLabel>
          </DropdownMenuGroup>
          {email ? <p className="truncate px-1.5 pb-1 text-xs text-muted-foreground">{email}</p> : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => {
              // The menu closes itself after this click, which would close the card as well.
              window.setTimeout(() => setPopover("profile-card"));
            }}
          >
            {t("showProfile")}
          </DropdownMenuItem>
          {desktopApp ? (
            <DropdownMenuItem
              onClick={() => {
                setPopover(null);
                window.location.assign("/api/desktop/download");
              }}
            >
              {t("getWindowsApp")}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem variant="destructive" disabled={logout.isPending} onClick={() => logout.mutate()}>
            {t("logout")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {profile ? (
        <ModalLayer>
          <section className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h2 className="text-lg font-semibold text-zinc-800">{t("profile")}</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div>
                <dt className="text-zinc-400">{t("name")}</dt>
                <dd>{name}</dd>
              </div>
              <div>
                <dt className="text-zinc-400">{t("email")}</dt>
                <dd>{email}</dd>
              </div>
            </dl>
            <p className="mt-4 flex gap-4 text-sm">
              <a href="/privacy" className="text-[var(--theme)] hover:underline">{t("privacyPolicy")}</a>
              <a href="/delete-account" className="text-[#ef5350] hover:underline">{t("deleteAccount")}</a>
            </p>
            <Button type="button" variant="brand" className="mt-5" onClick={() => setPopover(null)}>
              {t("close")}
            </Button>
          </section>
        </ModalLayer>
      ) : null}
    </>
  );
});

function initials(name: string) {
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  return letters || "ZS";
}
