CREATE TABLE "movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"change" integer NOT NULL,
	"on_hand" integer NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"actor" text,
	"reservation_id" uuid,
	"request_key" uuid,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "movements_change" CHECK (change <> 0 and on_hand >= 0),
	CONSTRAINT "movements_reason_known" CHECK (reason in ('received', 'returned', 'counted', 'damaged', 'lost', 'sold')),
	CONSTRAINT "movements_has_origin" CHECK ((reason = 'sold') = (reservation_id is not null) and (reason = 'sold') = (actor is null))
);
--> statement-breakpoint
CREATE TABLE "reservation_items" (
	"reservation_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "reservation_items_reservation_id_product_id_pk" PRIMARY KEY("reservation_id","product_id"),
	CONSTRAINT "reservation_items_quantity" CHECK (quantity > 0)
);
--> statement-breakpoint
CREATE TABLE "reservations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"status" text DEFAULT 'held' NOT NULL,
	"held_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reservations_status_known" CHECK (status in ('held', 'committed', 'released'))
);
--> statement-breakpoint
CREATE TABLE "stock" (
	"product_id" uuid PRIMARY KEY NOT NULL,
	"on_hand" integer DEFAULT 0 NOT NULL,
	"reserved" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_not_oversold" CHECK (reserved >= 0 and reserved <= on_hand)
);
--> statement-breakpoint
ALTER TABLE "reservation_items" ADD CONSTRAINT "reservation_items_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "movements_product_idx" ON "movements" USING btree ("product_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "movements_request_unique" ON "movements" USING btree ("request_key");--> statement-breakpoint
CREATE INDEX "reservations_held_idx" ON "reservations" USING btree (held_at) WHERE status = 'held';