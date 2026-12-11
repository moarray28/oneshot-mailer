import { redirect } from "next/navigation";
import { getSessionOwner } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const owner = await getSessionOwner();

  if (owner) {
    redirect("/dashboard");
  }

  redirect("/login");
}
