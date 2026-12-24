import { Suspense } from "react";
import { LoadingMessage } from "@/components/loading-message";
import { ProductEditor } from "@/components/product-editor";

export default function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<LoadingMessage messageKey="loadingProductForm" />}>
      <ResolvedEditor params={params} />
    </Suspense>
  );
}

async function ResolvedEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProductEditor id={id} />;
}
