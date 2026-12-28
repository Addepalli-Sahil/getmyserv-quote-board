import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { drizzle as embedded } from "drizzle-orm/pglite";
import { drizzle as hosted } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { requests, quotes } from "./schema.mjs";

const examples = [
  [
    "Design a two-sided takeaway menu for a café",
    "Design",
    "600",
    "Dubai",
    [650, 700, 750],
  ],
  [
    "Deep clean a two-bedroom apartment",
    "Cleaning",
    "650",
    "Sharjah",
    [700, 750],
  ],
  [
    "Build a studio website with online appointment booking",
    "Technology",
    "2500",
    "Abu Dhabi",
    [2800],
  ],
  ["Mount two supplied shelves in a home office", "Maintenance", "160", "Ajman", []],
  ["Photograph a community market for three hours", "Events", "1300", "Dubai", [1400, 1500]],
  ["Move a washing machine from Dubai to Sharjah", "Moving", "300", "Dubai", [325, 350]],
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
