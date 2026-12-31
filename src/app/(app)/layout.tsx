import { redirect } from "next/navigation";
import { DatabaseUnavailableView } from "@/components/auth/database-unavailable";
import { AppShell } from "@/components/layout/app-shell";
import { getServerSessionState } from "@/lib/auth/session";
import { getStorageMode } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function AppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const storageMode = getStorageMode();
  const sessionState = await getServerSessionState();

  if (sessionState.status === "db-unavailable") {
    return <DatabaseUnavailableView />;
  }

  if (sessionState.status === "unauthenticated") {
    redirect("/login");
  }

  return <AppShell storageMode={storageMode}>{children}</AppShell>;
}
