import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SW4G ANIME ARENA",
  description: "A tactical anime-inspired RPG universe built by SW4G.",
  applicationName: "SW4G ANIME ARENA",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "SW4G ARENA", statusBarStyle: "black-translucent" }
};

export const viewport: Viewport = {
  themeColor: "#090b10",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
