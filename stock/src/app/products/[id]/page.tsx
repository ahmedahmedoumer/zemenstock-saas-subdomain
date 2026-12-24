import { Suspense } from "react";
import { LoadingMessage } from "@/components/loading-message";
import { ProductDetail } from "@/components/product-detail";

export default function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingMessage messageKey="loadingProduct" />}>
      <ResolvedDetail params={params} />
    </Suspense>
  );
}

async function ResolvedDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProductDetail id={id} />;
}
