import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Seller dashboard · Alpanoes",
  description: "Manage Alpanoes orders, stock and listings.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#ff3b36" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
