"use client";

import { useParams } from "next/navigation";
import { CollectionEditView } from "@/components/store-catalog-view";

export default function EditCollectionPage() {
  const params = useParams<{ id: string }>();
  const collectionId = Array.isArray(params.id) ? params.id[0] : params.id;
  if (!collectionId) return null;
  return <CollectionEditView collectionId={collectionId} />;
}
