import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { drizzle as embedded } from "drizzle-orm/pglite";
import { drizzle as hosted } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { requests, quotes } from "./schema.mjs";

const examples = [
  [
    "Design a café takeaway menu",
    "Design",
    "2400",
    "Dubai",
    [2400, 2550, 2700],
  ],
  [
    "Deep clean a two-bedroom apartment",
    "Cleaning",
    "650",
    "Sharjah",
    [650, 700],
  ],
  [
    "Build a booking page for a studio",
    "Technology",
    "5500",
    "Abu Dhabi",
    [5500],
  ],
  ["Install shelving in a home office", "Maintenance", "850", "Ajman", []],
  ["Photograph a community market", "Events", "1800", "Dubai", [1800, 1950]],
  ["Move household appliances", "Moving", "300", "Abu Dhabi", [300, 350]],
];

export async function openDatabase({ url, directory, seed = true } = {}) {
  const client = url
    ? new pg.Pool({ connectionString: url })
    : new PGlite(directory);
  const db = url ? hosted(client) : embedded(client);
  const ddl = await readFile(new URL("./init.sql", import.meta.url), "utf8");
  await db.transaction(async (tx) => {
    for (const statement of ddl.split(";").filter((part) => part.trim())) {
      await tx.execute(sql.raw(statement));
    }
    await tx.execute(
      sql.raw("LOCK TABLE requests IN SHARE ROW EXCLUSIVE MODE"),
    );
    if (
      !seed ||
      (await tx.select({ id: requests.id }).from(requests).limit(1)).length
    )
      return;
    for (const [title, category, budget, city, amounts] of examples) {
      const [row] = await tx
        .insert(requests)
        .values({ title, category, budget, city })
        .returning();
      if (amounts.length)
        await tx
          .insert(quotes)
          .values(
            amounts.map((amount) => ({
              requestId: row.id,
              amount: String(amount),
            })),
          );
    }
  });
  return { db, close: () => (url ? client.end() : client.close()) };
}
