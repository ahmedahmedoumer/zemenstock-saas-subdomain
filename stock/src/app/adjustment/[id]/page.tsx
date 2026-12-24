import { AdjustmentDetail } from "@/components/adjustment-view";

export default async function AdjustmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdjustmentDetail id={id} />;
}
