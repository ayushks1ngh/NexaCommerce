import Form from "next/form";
import { Button } from "@/app/_components/button";
import { inputStyle } from "@/app/_components/field";
import { SORTS, type Search } from "@/lib/products/search";
import type { Category } from "@/lib/products/types";

// A plain GET form, so a search has an address to share and works without
// JavaScript.
export function SearchForm({ search, categories }: { search: Search; categories: Category[] }) {
  const label = "text-sm font-medium";
  return (
    <Form
      action="/products"
      role="search"
      // New fields when the address changes, for example with the back button.
      key={JSON.stringify(search)}
      className="mt-6 grid grid-cols-2 items-end gap-4 md:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]"
    >
      <label className={`${label} col-span-2 md:col-span-1`}>
        Search
        <input type="search" name="q" maxLength={100} defaultValue={search.q} className={inputStyle} />
      </label>
      <label className={label}>
        Category
        <select name="category" defaultValue={search.category} className={inputStyle}>
          <option value="">All</option>
          {categories.map(({ slug, name }) => (
            <option key={slug} value={slug}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        Sort by
        <select name="sort" defaultValue={search.sort} className={inputStyle}>
          {SORTS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        Min. price
        <input name="minPrice" inputMode="decimal" pattern="\d{1,9}(\.\d{1,2})?" title="A price such as 10 or 9.99" defaultValue={search.minPrice} className={inputStyle} />
      </label>
      <label className={label}>
        Max. price
        <input name="maxPrice" inputMode="decimal" pattern="\d{1,9}(\.\d{1,2})?" title="A price such as 10 or 9.99" defaultValue={search.maxPrice} className={inputStyle} />
      </label>
      <Button type="submit" className="col-span-2 py-2.5 md:col-span-1">
        Search
      </Button>
    </Form>
  );
}
