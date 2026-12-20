import type { Metadata, Viewport } from "next";
import "@fontsource-variable/bodoni-moda";
import "@fontsource-variable/source-sans-3";
import "./globals.css";
import "./font-tokens.css";

export const metadata: Metadata = {
  title: "DRAPE — Two sizes, one photo",
  description:
    "A visual comparison tool for second-hand fashion. See a garment on you with two clearly labelled simulated volume variations.",
  applicationName: "DRAPE",
  icons: { icon: "/favicon.svg" },
  openGraph: {
    title: "DRAPE — Two sizes, one photo",
    description:
      "A better look at second-hand pieces before you buy. Visual try-on, with honest limits.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#080A0E",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
