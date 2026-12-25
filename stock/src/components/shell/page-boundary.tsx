"use client";

import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { pushAlert } from "@/lib/alerts";
import { useT } from "@/lib/appearance";

/** Keeps the frame when a page fails, and offers to open the page again. */
export class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    pushAlert("error", error.message || "Something went wrong");
  }

  retry = () => this.setState({ failed: false });

  render() {
    return this.state.failed ? <PageError onRetry={this.retry} /> : this.props.children;
  }
}

function PageError({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <div className="rounded-lg border border-[#f3c1c1] bg-white p-6 text-zinc-700">
      <p className="font-medium">{t("somethingWrong")}</p>
      <p className="mt-1 text-sm text-zinc-500">{t("pageError")}</p>
      <Button type="button" variant="brand" className="mt-4" onClick={onRetry}>
        {t("retry")}
      </Button>
    </div>
  );
}
