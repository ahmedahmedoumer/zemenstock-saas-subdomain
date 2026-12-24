import { AdjustmentForm } from "@/components/adjustment-view";

export default async function EditAdjustmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdjustmentForm documentId={id} />;
}