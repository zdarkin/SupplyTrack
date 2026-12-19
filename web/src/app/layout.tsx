import type { Metadata, Viewport } from "next";
import { Inter, Merriweather } from "next/font/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { ServiceWorkerRegistrar } from "@/components/pwa/service-worker-registrar";
import { ThemeProvider } from "@/components/theme/theme-provider";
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

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("supplytrack_theme");if(t!=="dark"&&t!=="modern"&&t!=="classic"){t="classic";}document.documentElement.setAttribute("data-theme",t);if(t==="dark"){document.documentElement.classList.add("dark");}else{document.documentElement.classList.remove("dark");}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="classic"
      suppressHydrationWarning
      className={`${inter.variable} ${merriweather.variable}`}
    >
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-surface-canvas font-sans text-foreground antialiased">
        <ThemeProvider>
          <ServiceWorkerRegistrar />
          <TooltipProvider>
            {children}
            <Toaster richColors position="top-right" />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
