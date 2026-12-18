import type { Metadata, Viewport } from "next";
import { Inter, Merriweather } from "next/font/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { ServiceWorkerRegistrar } from "@/components/pwa/service-worker-registrar";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

const merriweather = Merriweather({
  subsets: ["latin"],
  weight: ["400", "700"],
  display: "swap",
  variable: "--font-merriweather",
});

export const metadata: Metadata = {
  title: "SupplyTrack - HTU CNHS Central Supply Room",
  description:
    "Web App Digital Logbook with Stock Data Analysis for Holy Trinity University CNHS Central Supply Room Equipment",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#006CA7",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${merriweather.variable}`}
    >
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <ServiceWorkerRegistrar />
        <TooltipProvider>
          {children}
          <Toaster richColors position="top-right" />
        </TooltipProvider>
      </body>
    </html>
  );
}
