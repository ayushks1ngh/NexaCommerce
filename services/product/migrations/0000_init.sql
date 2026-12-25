CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sku" text NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"price_amount" numeric(12, 2) NOT NULL,
	"price_currency" char(3) NOT NULL,
	"category_id" uuid NOT NULL,
	"image_url" text,
	"image_alt" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"search" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('english', "products"."name"), 'A') || setweight(to_tsvector('simple', "products"."sku"), 'A') || setweight(to_tsvector('english', "products"."description"), 'B')) STORED,
	CONSTRAINT "products_sku_unique" UNIQUE("sku"),
	CONSTRAINT "products_slug_unique" UNIQUE("slug"),
	CONSTRAINT "products_status_known" CHECK ("products"."status" in ('draft', 'published')),
	CONSTRAINT "products_published_dated" CHECK ("products"."status" = 'draft' or "products"."published_at" is not null),
	CONSTRAINT "products_price_positive" CHECK ("products"."price_amount" > 0),
	CONSTRAINT "products_currency" CHECK ("products"."price_currency" = 'USD'),
	CONSTRAINT "products_image_described" CHECK (("products"."image_url" is null) = ("products"."image_alt" is null))
);
--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "categories_name_unique" ON "categories" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "products_newest_idx" ON "products" USING btree ("published_at","id") WHERE "products"."status" = 'published';--> statement-breakpoint
CREATE INDEX "products_price_idx" ON "products" USING btree ("price_amount","id") WHERE "products"."status" = 'published';--> statement-breakpoint
CREATE INDEX "products_category_idx" ON "products" USING btree ("category_id","published_at","id");--> statement-breakpoint
CREATE INDEX "products_updated_idx" ON "products" USING btree ("updated_at","id");--> statement-breakpoint
CREATE INDEX "products_search_idx" ON "products" USING gin ("search");