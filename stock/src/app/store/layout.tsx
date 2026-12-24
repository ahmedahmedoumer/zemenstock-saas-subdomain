import { redirect } from "next/navigation";
import { StoreSection } from "@/components/store-section";
import { storefrontEnabled } from "@/lib/storefront";

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  if (!storefrontEnabled()) redirect("/");
  return <StoreSection>{children}</StoreSection>;
}
