// What the customer will pay with. Only a picture of what comes: Razorpay isn't
// connected, and the page has to say so. Card details never belong on our own pages.

const METHODS = ["Cards", "UPI", "Net banking", "Wallets"];

export function RazorpayCard() {
  return (
    <div className="rounded-md border border-border bg-surface p-4 text-sm">
      <div className="flex items-center justify-between gap-4">
        <p className="text-base font-semibold">Razorpay</p>
        <p className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium">Preview</p>
      </div>
      <ul role="list" aria-label="Ways to pay with Razorpay" className="mt-3 flex flex-wrap gap-2">
        {METHODS.map((method) => (
          <li key={method} className="rounded border border-border px-2 py-1 text-xs text-muted">
            {method}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-muted">
        Razorpay isn&apos;t connected yet. No money is taken, nothing is sent, and you don&apos;t
        need to enter any payment details.
      </p>
    </div>
  );
}
