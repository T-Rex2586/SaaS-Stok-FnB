import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { getSessionFromCookies } from "@/lib/auth/session";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSessionFromCookies();
  if (!session) {
    redirect("/masuk");
  }

  return <AppShell user={session}>{children}</AppShell>;
}
