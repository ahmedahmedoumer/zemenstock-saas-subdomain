import type { Metadata } from "next";
import { DeleteAccount } from "@/components/delete-account";

export const metadata: Metadata = {
  title: "Delete your account | Zemen Stock",
  description: "How to delete a Zemen Stock account and what is deleted with it.",
};

export default function DeleteAccountPage() {
  return <DeleteAccount />;
}
