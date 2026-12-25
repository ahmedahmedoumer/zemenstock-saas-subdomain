import type { Metadata } from "next";
import { PrivacyPolicy } from "@/components/privacy-policy";

export const metadata: Metadata = {
  title: "Privacy policy | Zemen Stock",
  description: "What Zemen Stock keeps about people, why, and how to delete it.",
};

export default function PrivacyPage() {
  return <PrivacyPolicy />;
}
