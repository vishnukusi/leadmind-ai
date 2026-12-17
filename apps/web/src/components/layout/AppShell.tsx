"use client";

import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

import { useAuth } from "@/components/auth-provider";
import { ErrorState, LoadingSkeleton } from "@/components/ui/core";
import { Drawer } from "@/components/ui/overlay";
import { Journey } from "./Journey";
import { Sidebar } from "./Sidebar";
import { TopHeader } from "./TopHeader";

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { user, loading, sessionError, retrySession } = useAuth();
  const [menu, setMenu] = useState(false);

  if (path === "/login") return <>{children}</>;

  if (loading) {
    return (
      <div className="mx-auto min-h-dvh w-full max-w-content bg-canvas p-6">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }

  if (!user) {
    if (sessionError) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
          <div className="w-full max-w-md">
            <ErrorState message={sessionError} retry={retrySession} />
          </div>
        </div>
      );
    }
    return null;
  }

  const sidebar = <Sidebar path={path} onNavigate={() => setMenu(false)} />;

  return (
    <div className="min-h-dvh bg-canvas lg:pl-60">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-surface focus:p-2 focus:text-ink"
      >
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 hidden w-60 border-r border-line bg-surface lg:block">
        {sidebar}
      </aside>
      <Drawer
        open={menu}
        onClose={() => setMenu(false)}
        title="Menu"
        side="left"
      >
        <div className="-m-5 h-[calc(100dvh-3.5rem)]">{sidebar}</div>
      </Drawer>
      <TopHeader path={path} onMenu={() => setMenu(true)} />
      <Journey path={path} />
      <main
        id="main"
        className="mx-auto w-full max-w-content space-y-6 p-4 sm:p-6"
      >
        {children}
      </main>
    </div>
  );
}
