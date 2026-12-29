/** Who is behind the gateway. A new service is added here, on purpose. */
export const SERVICES = ["user", "product", "cart", "order", "inventory", "notification"] as const;
export type ServiceName = (typeof SERVICES)[number];
