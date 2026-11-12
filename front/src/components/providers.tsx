"use client";

import type { ReactNode } from "react";
import { ToastProvider } from "@/components/ui/toast";
import { ConsentGate } from "@/lib/auth/consent-gate";
import { SessionProvider } from "@/lib/auth/session";
import { ThemeProvider } from "@/lib/theme/theme";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <SessionProvider>
          {children}
          <ConsentGate />
        </SessionProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
