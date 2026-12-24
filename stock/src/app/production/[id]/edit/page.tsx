import { ProductionForm } from "@/components/production-view";

export default async function EditProductionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProductionForm documentId={id} />;
}
