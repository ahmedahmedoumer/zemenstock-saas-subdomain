import { Suspense } from "react";
import { LoadingMessage } from "@/components/loading-message";
import { renderTelegramPath } from "@/app/tg/screen";

export default function TelegramPage({ params }: { params: Promise<{ slug?: string[] }> }) {
  return (
    <Suspense fallback={<LoadingMessage />}>
      <TelegramScreen params={params} />
    </Suspense>
  );
}

async function TelegramScreen({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug } = await params;
  const path = slug?.length ? `/${slug.join("/")}` : "/";
  return renderTelegramPath(path);
}
