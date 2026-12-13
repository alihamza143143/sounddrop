import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Instrument_Sans } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-display", axes: ["opsz", "wdth"] });
const body = Instrument_Sans({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "SoundDrop: share a 30-second clip with a waveform",
  description: "Drop an audio file and get a share link with a waveform player. A small demo built on Cloudflare Workers, Hono, Drizzle, Workers KV and Queues.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1c1e23",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        <div className="page">
          <header className="topbar">
            <Link href="/" className="wordmark">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <rect x="1" y="7" width="2.5" height="6" rx="1.25" />
                <rect x="5.5" y="3" width="2.5" height="14" rx="1.25" />
                <rect x="10" y="5.5" width="2.5" height="9" rx="1.25" />
                <rect x="14.5" y="8" width="2.5" height="4" rx="1.25" />
              </svg>
              SoundDrop
            </Link>
          </header>
          <main>{children}</main>
          <footer className="footer">
            <p>
              A small learning project built on Cloudflare Workers, Hono, Drizzle with Neon Postgres, Workers KV and Queues.{" "}
              <a href="https://github.com/alihamza143143/sounddrop">Source on GitHub</a>.
            </p>
          </footer>
        </div>
      </body>
    </html>
  );
}
