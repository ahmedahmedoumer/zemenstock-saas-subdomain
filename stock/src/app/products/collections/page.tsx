import { redirect } from "next/navigation";
import { storefrontEnabled } from "@/lib/storefront";

export default function CollectionsRedirect() {
  redirect(storefrontEnabled() ? "/store/collections" : "/products");
}
