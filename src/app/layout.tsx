import type { Metadata, Viewport } from "next";
import { DM_Mono, Instrument_Sans, Instrument_Serif } from "next/font/google";
import { Nav } from "@/components/Nav";
import { BASE_PATH } from "@/lib/asset";
import "./globals.css";

const sans = Instrument_Sans({ variable: "--font-sans", subsets: ["latin"], axes: ["wdth"] });
const mono = DM_Mono({ variable: "--font-mono", subsets: ["latin"], weight: ["400", "500"] });
const serif = Instrument_Serif({ variable: "--font-serif", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: { default: "O’WOW — Data intelligence for Physical AI", template: "%s — O’WOW" },
  description:
    "Robots learn from what they’re shown. O’WOW knows what’s worth showing — and captures, structures and verifies it from real people doing real work, at global scale.",
  // the GitHub Pages copy is a review preview: keep it out of search results
  ...(BASE_PATH ? { robots: { index: false, follow: false } } : {}),
};

export const viewport: Viewport = { themeColor: "#0a0a0b", colorScheme: "dark" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} ${serif.variable}`}>
      <body>
        <Nav />
        <main>{children}</main>
      </body>
    </html>
  );
}
