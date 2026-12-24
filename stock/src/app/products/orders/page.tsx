import { redirect } from "next/navigation";
import { storefrontEnabled } from "@/lib/storefront";

export default function OrdersRedirect() {
  redirect(storefrontEnabled() ? "/store/orders" : "/products");
}
