"use client";

import { useParams } from "next/navigation";
import { OrderDetailView } from "@/components/store-catalog-view";

export default function StoreOrderPage() {
  const params = useParams<{ id: string }>();
  const orderId = Array.isArray(params.id) ? params.id[0] : params.id;
  if (!orderId) return null;
  return <OrderDetailView orderId={orderId} />;
}
