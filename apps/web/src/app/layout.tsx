import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { hasAccounts } from "@/lib/services/config";
import { NavLink } from "./_components/nav-link";
import { Container } from "./_components/container";
import { UserMenu } from "./_components/user-menu";
import { isAuthConfigured } from "@/lib/auth/config";
import { getUser } from "@/lib/auth/session";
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

// Reads the session cookie, so it renders per request inside <Suspense> while
// the rest of the shell stays static.
async function SessionMenu() {
  const user = await getUser();
  return <UserMenu user={user} canSignIn={isAuthConfigured()} hasCart={hasAccounts()} />;
}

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

        <header className="border-b border-border">
          <Container>
            <div className="flex items-center justify-between gap-4 py-4">
              <Link href="/" className="text-lg font-semibold tracking-tight">
                NexaCommerce
              </Link>
              <nav aria-label="Primary">
                {/* The <nav>, <ul>, and shell remain server-rendered. Only the
                    individual links are client components (NavLink), because
                    active-route detection needs the client-only usePathname hook.

                    Under Next 16 Cache Components, a client hook that reads
                    request-time routing data (usePathname) must sit inside a
                    <Suspense> boundary so the surrounding shell can still be
                    statically prerendered. The fallback renders the same links
                    without active styling; the active state hydrates on the
                    client. */}
                <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-medium">
                  <Suspense
                    fallback={
                      <>
                        <li>
                          <Link href="/">Home</Link>
                        </li>
                        <li>
                          <Link href="/products">Products</Link>
                        </li>
                      </>
                    }
                  >
                    <li>
                      <NavLink href="/">Home</NavLink>
                    </li>
                    <li>
                      <NavLink href="/products">Products</NavLink>
                    </li>
                  </Suspense>
                  <Suspense fallback={null}>
                    <SessionMenu />
                  </Suspense>
                </ul>
              </nav>
            </div>
          </Container>
        </header>

        <main id="main-content" className="flex-1">
          <Container>
            <div className="py-10">{children}</div>
          </Container>
        </main>

        <footer className="border-t border-border">
          <Container>
            <div className="py-6 text-sm text-muted">
              <p>NexaCommerce — learning project. Under development.</p>
            </div>
          </Container>
        </footer>
      </body>
    </html>
  );
}
