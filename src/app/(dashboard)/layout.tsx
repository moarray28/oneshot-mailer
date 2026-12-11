import { redirect } from "next/navigation";
import { getSessionOwner } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const owner = await getSessionOwner();

  if (!owner) {
    redirect("/login");
  }

  return (
    <div className="min-h-screen bg-[var(--background)]">
      <AppHeader email={owner.email} lockedDomain={owner.lockedDomain} />
      {children}
    </div>
  );
}
