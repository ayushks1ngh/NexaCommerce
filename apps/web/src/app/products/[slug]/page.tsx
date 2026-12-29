import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MessagePage } from "@/app/_components/message-page";
import { formatMoney } from "@/lib/format";
import { getProduct } from "@/lib/products/catalog";
import { unlessDown } from "@/lib/services/client";
import { hasApi } from "@/lib/services/config";
import { Buy } from "../_components/add-to-cart";
import { ProductImage } from "../_components/product-image";

// Nothing is sent before the product is known.
export const instant = false;

type Props = PageProps<"/products/[slug]">;

/** The product, null if there is none, or "down". */
async function load({ params }: Props) {
  const { slug } = await params;
  // Also the form the service accepts, so nothing else needs to be asked.
  if (!/^[a-z0-9-]{1,100}$/.test(slug)) return null;
  const answer = hasApi() && (await unlessDown(async () => ({ product: await getProduct(slug) })));
  return answer ? answer.product : "down";
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const product = await load(props);
  if (product === "down") return { title: "Product" };
  if (!product) return { title: "Product not found" };
  return { title: product.name, description: product.description.slice(0, 160) || undefined };
}

export default async function ProductPage(props: Props) {
  const product = await load(props);
  if (product === "down") {
    return (
      <MessagePage title="This product can't be shown right now" action={{ href: "/products", text: "All products" }}>
        Please try again in a moment.
      </MessagePage>
    );
  }
  if (!product) notFound();

  return (
    <article aria-labelledby="product-heading" className={product.image ? "grid gap-8 md:grid-cols-2" : "max-w-2xl"}>
      <ProductImage image={product.image} large />
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-wide text-muted">
          <Link href={`/products?category=${product.category.slug}`} className="hover:underline">
            {product.category.name}
          </Link>
        </p>
        <h1 id="product-heading" className="mt-1 break-words text-3xl font-semibold tracking-tight">
          {product.name}
        </h1>
        <p className="mt-2 text-sm text-muted">Article number: {product.sku}</p>
        <p className="mt-6 whitespace-pre-line break-words text-base leading-7">{product.description}</p>
        <p className="mt-8 text-2xl font-semibold">{formatMoney(product.price)}</p>
        <Suspense fallback={null}>
          <Buy productId={product.id} path={`/products/${product.slug}`} />
        </Suspense>
      </div>
    </article>
  );
}
