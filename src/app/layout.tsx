import type { Metadata } from "next";
import { Geist, Instrument_Serif } from "next/font/google";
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
  icons: {
    icon: "/fav-sd.png",
    apple: "/fav-sd.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geist.variable} ${instrumentSerif.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
