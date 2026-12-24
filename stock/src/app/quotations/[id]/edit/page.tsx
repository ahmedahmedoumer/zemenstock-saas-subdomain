import { QuotationForm } from "@/components/quotation-view";

export default async function EditQuotationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <QuotationForm documentId={id} />;
}
