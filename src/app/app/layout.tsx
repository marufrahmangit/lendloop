import { AppNav } from "@/components/AppNav";

export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:py-8">
      <AppNav />
      {children}
    </main>
  );
}
