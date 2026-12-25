"use client";

import { create } from "zustand";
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
import { useT } from "@/lib/appearance";

type ConfirmInput = {
  title?: string;
  confirmLabel?: string;
};

type ConfirmRequest = ConfirmInput & {
  description: string;
  resolve: (confirmed: boolean) => void;
};

/** The request stays after it closes, so the text does not vanish while the dialog fades. */
const useConfirm = create<{ open: boolean; request: ConfirmRequest | null }>()(() => ({ open: false, request: null }));

export function confirmAction(description: string, options?: ConfirmInput) {
  finish(false);
  return new Promise<boolean>((resolve) => useConfirm.setState({ open: true, request: { ...options, description, resolve } }));
}

function finish(confirmed: boolean) {
  const { open, request } = useConfirm.getState();
  if (!open) return;
  useConfirm.setState({ open: false });
  request?.resolve(confirmed);
}

export function ConfirmHost() {
  const t = useT();
  const { open, request } = useConfirm();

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
