import type { Metadata } from "next";

import { CreateAccountForm } from "@/components/admin/admin-forms";
import { AccessDenied, AdminShell } from "@/components/admin/admin-shell";
import { assignableRoles, roleLabels } from "@/server/accounts/permissions";
import { requirePageUser } from "@/server/request";

export const metadata: Metadata = { title: "アカウント作成", robots: { index: false } };

export default async function NewUserPage() {
  const actor = await requirePageUser("/admin/users/new");
  // The form only offers roles the viewer may assign; the service re-checks on submit (AC-11.04).
  const roles = assignableRoles(actor.user).map((role) => ({ value: role, label: roleLabels[role] }));

  return (
    <AdminShell active="/admin/users" title="アカウント作成">
      {roles.length === 0 ? <AccessDenied /> : <CreateAccountForm roles={roles} />}
    </AdminShell>
  );
}
