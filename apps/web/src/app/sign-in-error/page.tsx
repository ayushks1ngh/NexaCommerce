import type { Metadata } from "next";
import { connection } from "next/server";
import { MessagePage } from "../_components/message-page";
import { isAuthConfigured } from "@/lib/auth/config";

export const metadata: Metadata = {
  title: "Sign-in problem",
  robots: { index: false },
};

// The answer depends on the running server's settings, not the build's.
export const instant = false;

export default async function SignInErrorPage() {
  await connection();
  return isAuthConfigured() ? (
    <MessagePage
      title="We couldn’t sign you in"
      action={{ href: "/auth/login", text: "Try again" }}
    >
      The sign-in was cancelled, took too long or didn’t finish. You haven’t
      been signed in.
    </MessagePage>
  ) : (
    <MessagePage
      title="Sign-in isn’t available"
      action={{ href: "/products", text: "Browse products" }}
    >
      This store hasn’t set up accounts yet. You can still look around.
    </MessagePage>
  );
}
