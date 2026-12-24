import { redirect } from "next/navigation";
import { storefrontEnabled } from "@/lib/storefront";

export default function NewCollectionRedirect() {
  redirect(storefrontEnabled() ? "/store/collections/new" : "/products");
}
