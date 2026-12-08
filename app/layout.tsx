import "./globals.css";
import type { Metadata, Viewport } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "WordRush — five-letter word race",
  description: "Guess the five-letter word in six tries, solo or racing friends in a group with a PIN.",
  appleWebApp: { capable: true, title: "WordRush", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, themeColor: "#0f1420" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <Link href="/" className="logo">
            <span className="lt g">W</span>
            <span className="lt y">O</span>
            <span className="lt">R</span>
            <span className="lt">D</span>
            <span className="rush">rush</span>
          </Link>
          <nav>
            <Link href="/play">Solo</Link>
            <Link href="/join">Join</Link>
            <Link href="/host">Host</Link>
            <Link href="/league">League</Link>
            <Link href="/how-to-play">How to play</Link>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
