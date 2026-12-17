import type { Metadata } from "next";
import { Geist } from "next/font/google";

import "./globals.css";
import { AuthProvider } from "@/components/auth-provider";
import { ToastProvider } from "@/components/ui/overlay";

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "LeadMind AI — Memory-Powered Real Estate Sales Agent",
  description:
    "AI-powered sales lead management and persistent-memory follow-up agent pairing PostgreSQL CRM records with Hindsight memory.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={geist.variable}>
      <body className="font-sans">
        <AuthProvider>
          <ToastProvider>{children}</ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
