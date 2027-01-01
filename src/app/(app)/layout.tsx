import { redirect } from "next/navigation";
import { DatabaseUnavailableView } from "@/components/auth/database-unavailable";
import { AppShell } from "@/components/layout/app-shell";
import { getServerSessionState } from "@/lib/auth/session";
import { getStorageMode } from "@/lib/env";
import { getDefaultDisplayNameForAccount } from "@/lib/preferences-service";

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

  const defaultDisplayName = getDefaultDisplayNameForAccount(sessionState.user);

  return (
    <AppShell
      storageMode={storageMode}
      defaultDisplayName={defaultDisplayName}
    >
      {children}
    </AppShell>
  );
}
