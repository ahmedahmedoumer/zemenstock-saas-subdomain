"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAppearance } from "@/lib/appearance";

type ConfirmRequest = {
  title: string;
  description: string;
  confirmLabel: string;
  resolve: (confirmed: boolean) => void;
};

type ConfirmInput = {
  title?: string;
  confirmLabel?: string;
};

let ask: ((description: string, options?: ConfirmInput) => Promise<boolean>) | null = null;

export function confirmAction(description: string, options?: ConfirmInput) {
  if (!ask) return Promise.resolve(false);
  return ask(description, options);
}

export function ConfirmHost() {
  const { t } = useAppearance();
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const [open, setOpen] = useState(false);
  const settled = useRef(false);

  useEffect(() => {
    ask = (description, options) =>
      new Promise((resolve) => {
        settled.current = false;
        setRequest({
          title: options?.title ?? t("confirm"),
          description,
          confirmLabel: options?.confirmLabel ?? t("confirm"),
          resolve,
        });
        setOpen(true);
      });
    return () => {
      ask = null;
    };
  }, [t]);

  function finish(confirmed: boolean) {
    if (settled.current) return;
    settled.current = true;
    request?.resolve(confirmed);
    setOpen(false);
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next) finish(false); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{request?.title ?? t("confirm")}</AlertDialogTitle>
          <AlertDialogDescription>{request?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => finish(true)}>
            {request?.confirmLabel ?? t("confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
