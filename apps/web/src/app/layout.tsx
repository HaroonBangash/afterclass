import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Space_Grotesk } from "next/font/google";
import { Motion } from "@/components/motion";
import "./globals.css";

const display = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk", display: "swap" });
const body = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-plus-jakarta", display: "swap" });

const siteUrl = process.env.APP_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "AfterClass — Student life is better together",
    template: "%s · AfterClass",
  },
  description:
    "Find your people, connect with verified experts, learn new skills and make the most of student life. A community-led marketplace for legitimate learning support.",
  applicationName: "AfterClass",
  openGraph: {
    type: "website",
    siteName: "AfterClass",
    title: "AfterClass — Student life is better together",
    description: "University is hard. Doing it alone shouldn't be your only option.",
    locale: "en_GB",
  },
  twitter: { card: "summary_large_image" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#F2FAF4",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-GB" className={`${display.variable} ${body.variable}`}>
      <body className="min-h-dvh">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:border-[1.5px] focus:border-ink focus:bg-lime focus:px-4 focus:py-2 focus:font-bold"
        >
          Skip to main content
        </a>
        {children}
        <Motion />
      </body>
    </html>
  );
}
