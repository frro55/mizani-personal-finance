import type { Metadata, Viewport } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "ميزانيتي", description: "إدارة الدخل والمصروفات والديون والميزانيات.", icons: { icon: "/icon.svg", shortcut: "/icon.svg", apple: "/apple-icon" }, appleWebApp: { capable: true, title: "ميزانيتي", statusBarStyle: "default" } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f2f2f7" }, { media: "(prefers-color-scheme: dark)", color: "#000000" }] };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="ar" dir="rtl"><body>{children}</body></html>; }
