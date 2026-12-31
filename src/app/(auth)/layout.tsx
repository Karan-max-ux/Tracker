export default function AuthLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <main className="min-h-screen bg-background text-on-background flex items-center justify-center p-4 sm:p-6">
      {children}
    </main>
  );
}
