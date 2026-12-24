"use client";

import { useParams } from "next/navigation";
import { StockProductReport } from "@/components/stock-report";

export default function StockProductPage() {
  const params = useParams<{ productId: string }>();
  const productId = Array.isArray(params.productId) ? params.productId[0] : params.productId;
  if (!productId) return null;
  return <StockProductReport productId={productId} />;
}
