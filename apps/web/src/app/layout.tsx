import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "NexaCommerce",
    template: "%s · NexaCommerce",
  },
  description:
    "NexaCommerce — a learning-focused, production-oriented commerce platform.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {/* Skip link: first focusable element so keyboard/screen-reader users
            can bypass the header navigation and jump straight to main content.
            It is visually hidden until focused (WCAG 2.4.1 bypass blocks). */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-foreground focus:px-4 focus:py-2 focus:text-background"
        >
          Skip to main content
        </a>

        <header className="border-b border-black/10 dark:border-white/15">
          <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-4">
            <Link href="/" className="text-lg font-semibold tracking-tight">
              NexaCommerce
            </Link>
            <nav aria-label="Primary">
              <ul className="flex items-center gap-6 text-sm font-medium">
                <li>
                  <Link href="/">Home</Link>
                </li>
                <li>
                  <Link href="/products">Products</Link>
                </li>
              </ul>
            </nav>
          </div>
        </header>

        <main id="main-content" className="flex-1">
          <div className="mx-auto w-full max-w-5xl px-4 py-10">{children}</div>
        </main>

        <footer className="border-t border-black/10 dark:border-white/15">
          <div className="mx-auto w-full max-w-5xl px-4 py-6 text-sm text-zinc-600 dark:text-zinc-400">
            <p>NexaCommerce — learning project. Under development.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
