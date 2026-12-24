import type { Metadata } from "next";
import { AdminPanel } from "@/components/admin-panel";

export const metadata: Metadata = {
  title: "Admin — Zemen Stock",
  description: "Platform admin for registered business stocks.",
};

export default function AdminPage() {
  return <AdminPanel />;
}
