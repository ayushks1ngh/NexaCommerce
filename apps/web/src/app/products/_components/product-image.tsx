import type { Product } from "@/lib/products/types";

// Pictures come from any https address staff enter, so Next's image optimizer,
// which needs a list of allowed hosts, isn't used. No referrer: the other host
// needn't know which page was open.
export function ProductImage({ image, large }: { image: Product["image"]; large?: boolean }) {
  const shape = `${large ? "aspect-[4/3]" : "aspect-[3/2]"} w-full rounded-md`;
  if (!image) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={image.url}
      alt={image.alt}
      loading={large ? "eager" : "lazy"}
      referrerPolicy="no-referrer"
      className={`${shape} bg-foreground/5 object-cover`}
    />
  );
}
