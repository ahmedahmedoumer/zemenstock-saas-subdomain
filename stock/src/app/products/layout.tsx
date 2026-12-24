import { ProductSection } from "@/components/product-section";

export default function ProductsLayout({ children }: { children: React.ReactNode }) {
  return <ProductSection>{children}</ProductSection>;
}
