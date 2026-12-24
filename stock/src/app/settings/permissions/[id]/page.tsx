import { RoleForm } from "@/components/role-form";

export default async function EditRolePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RoleForm roleId={id} />;
}
