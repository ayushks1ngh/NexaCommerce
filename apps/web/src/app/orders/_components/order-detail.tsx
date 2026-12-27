import type { ReactNode } from "react";
import { AddressLines } from "@/app/_components/address-lines";
import { formatTime } from "@/lib/format";
import { STATUS } from "@/lib/orders/labels";
import type { AdminOrder, Order } from "@/lib/orders/types";
import { OrderLines } from "./order-lines";

export function OrderDetail({ order }: { order: Order | AdminOrder }) {
  return (
    <>
      <Section title="Products">
        <OrderLines {...order} />
      </Section>
      <div className="grid gap-x-8 sm:grid-cols-2">
        <Section title="Ship to">
          <AddressLines address={order.address} />
        </Section>
        <Section title="Payment">
          <p className="text-sm">
            Razorpay (preview)
            <span className="block text-muted">No money was taken</span>
          </p>
        </Section>
      </div>
      <Section title="History">
        <ol className="grid gap-3 text-sm">
          {order.timeline.map((step) => (
            <li key={step.status}>
              <span className="font-medium">{STATUS[step.status]}</span>
              <span className="block text-muted">
                {formatTime(step.at)}
                {"actor" in step && ` by ${step.actor ?? "the system"}`}
              </span>
            </li>
          ))}
        </ol>
      </Section>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8 min-w-0 break-words">
      <h2 className="mb-3 text-xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}
