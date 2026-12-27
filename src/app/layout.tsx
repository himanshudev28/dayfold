import type { Metadata, Viewport } from "next";
import { Geist, Instrument_Serif } from "next/font/google";
import { DARK_START } from "@/components/shell/darkStart";
import "./globals.css";

const geist = Geist({
  subsets: ["latin"],
  variable: "--font-dl",
  weight: ["300", "400", "500", "600", "700"],
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  variable: "--font-dl-display",
  weight: ["400"],
  style: ["normal", "italic"],
  // Replaced by "DL Display Fallback" in globals.css, which leaves ₹ to Geist.
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: "Day Planner — your day on one calm screen",
  description:
    "A personal day planner: timeline, top three, focus timer, habits and notes.",
  applicationName: "Dayfold",
  appleWebApp: { capable: true, title: "Dayfold", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/icons/icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    apple: { url: "/icons/apple-touch-icon.png", sizes: "180x180" },
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Reach the screen edges; the shell pads itself with env(safe-area-inset-*)
  viewportFit: "cover",
  // --dl-bg in globals.css
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f4fa" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0f1e" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The script below marks <html> before React arrives
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${geist.variable} ${instrumentSerif.variable} antialiased`}
      >
        <script dangerouslySetInnerHTML={{ __html: DARK_START }} />
        {children}
      </body>
    </html>
  );
}
