import Link from "next/link";

// A short full-page message with one way onward (403, failed sign-in).

type MessagePageProps = {
  label?: string;
  title: string;
  children: React.ReactNode;
  action: { href: string; text: string };
};

const button =
  "inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export function MessagePage({ label, title, children, action }: MessagePageProps) {
  return (
    <section aria-labelledby="message-heading" className="max-w-xl">
      {label && <p className="text-sm font-medium text-muted">{label}</p>}
      <h1
        id="message-heading"
        className="mt-1 text-3xl font-semibold tracking-tight"
      >
        {title}
      </h1>
      <p className="mt-4 text-muted">{children}</p>
      <div className="mt-6">
        {/* /auth/* leaves the app, so it must not be a prefetching <Link>. */}
        {action.href.startsWith("/auth/") ? (
          <a href={action.href} className={button}>
            {action.text}
          </a>
        ) : (
          <Link href={action.href} className={button}>
            {action.text}
          </Link>
        )}
      </div>
    </section>
  );
}
