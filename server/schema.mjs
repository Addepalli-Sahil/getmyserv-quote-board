import {
  pgTable,
  serial,
  varchar,
  numeric,
  integer,
  timestamp,
} from "drizzle-orm/pg-core";

export const requests = pgTable("requests", {
  id: serial().primaryKey(),
  title: varchar({ length: 100 }).notNull(),
  category: varchar({ length: 40 }).notNull(),
  budget: numeric({ precision: 10, scale: 2 }).notNull(),
  city: varchar({ length: 60 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
export const quotes = pgTable("quotes", {
  id: serial().primaryKey(),
  requestId: integer("request_id")
    .notNull()
    .references(() => requests.id),
  amount: numeric({ precision: 10, scale: 2 }).notNull(),
});
