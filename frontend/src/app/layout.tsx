import type { Metadata } from "next";
import "./globals.css";
import { AppProviders } from "@/lib/auth-context";

export const metadata: Metadata = {
  title: "TERAVIX — Vegetation & Plantation Monitoring",
  description:
    "Monitor Vegetation. Understand Plantation Changes. Enterprise geospatial intelligence for Indonesian Coconut & Coffee plantations.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
