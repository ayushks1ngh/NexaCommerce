import Link from "next/link";
import { Card } from "@/app/_components/card";
import { formatMoney } from "@/lib/format";
import type { Product } from "@/lib/products/types";
import { ProductImage } from "./product-image";

export function ProductCard({ product }: { product: Product }) {
  return (
    <Card>
      <article className="flex h-full flex-col gap-2">
        <ProductImage image={product.image} />
        <h2 className="break-words text-base font-semibold tracking-tight">
          <Link
            href={`/products/${product.slug}`}
            className="rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {product.name}
          </Link>
        </h2>
        <p className="text-xs uppercase tracking-wide text-muted">{product.category.name}</p>
        <p className="line-clamp-2 break-words text-sm text-muted">{product.description}</p>
        <p className="mt-auto pt-2 font-medium">{formatMoney(product.price)}</p>
      </article>
    </Card>
  );
}
