import express from "express";
import { count, desc, eq, getTableColumns, sql } from "drizzle-orm";
import { requests, quotes } from "./schema.mjs";
import categories from "../shared/categories.json" with { type: "json" };

function validate(body) {
  const value = {};
  const errors = {};
  for (const [key, max] of [
    ["title", 100],
    ["city", 60],
  ]) {
    value[key] = typeof body?.[key] === "string" ? body[key].trim() : "";
    if (!value[key] || value[key].length > max)
      errors[key] = "Enter a " + key + " of 1 to " + max + " characters.";
  }
  value.category = body?.category;
  if (!categories.includes(value.category))
    errors.category = "Choose a service category.";
  value.budget = ["number", "string"].includes(typeof body?.budget)
    ? String(body.budget).trim()
    : "";
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value.budget) || Number(value.budget) <= 0)
    errors.budget =
      "Enter AED 0.01 to 99,999,999.99, with up to two decimal places.";
  return { value, errors };
}

export function api(db) {
  const router = express.Router();
  router.use(express.json({ limit: "16kb" }));
  router.delete("/quotes/:id", async (req, res) => {
    const [removed] = await db.delete(quotes).where(eq(quotes.id, Number(req.params.id))).returning({id:quotes.id});
    if (!removed) return res.status(404).json({message:"Quote no longer exists."});
    res.sendStatus(204);
  });
  router.param("id", (req, res, next, id) => {
    if (!/^[1-9]\d*$/.test(id) || Number(id) > 2147483647)
      return res.status(400).json({message: "Invalid ID."});
    next();
  });
  router.post("/requests/:id/quotes", async (req, res) => {
    const { value, errors } = validate({budget: req.body?.amount});
    if (errors.budget) return res.status(422).json({message: errors.budget});
    const id = Number(req.params.id);
    const result = await db.transaction(async tx => {
      const [request] = await tx.select().from(requests).where(eq(requests.id, id)).for("update");
      if (!request) return {status:404, body:{message:"Request no longer exists."}};
      const [quote] = await tx.insert(quotes).values({requestId:id, amount:value.budget}).returning();
      return {status:201, body:quote};
    });
    res.status(result.status).json(result.body);
  });
  router.patch("/requests/:id", async (req, res) => {
    const { value, errors } = validate(req.body);
    if (errors.budget) return res.status(422).json({message: errors.budget});
    const [row] = await db.update(requests).set({budget: value.budget})
      .where(eq(requests.id, Number(req.params.id))).returning();
    if (!row) return res.status(404).json({message: "Request no longer exists."});
    res.json(row);
  });
  router.delete("/requests/:id", async (req, res) => {
    const id = Number(req.params.id);
    const deleted = await db.transaction(async tx => {
      const [row] = await tx.select({id: requests.id}).from(requests)
        .where(eq(requests.id, id)).for("update");
      if (!row) return false;
      await tx.delete(quotes).where(eq(quotes.requestId, id));
      await tx.delete(requests).where(eq(requests.id, id));
      return true;
    });
    if (!deleted) return res.status(404).json({message: "Request no longer exists."});
    res.sendStatus(204);
  });
  router.get("/requests", async (req, res) => {
    const category = req.query.category;
    if (category !== undefined && !categories.includes(category))
      return res.status(400).json({ message: "Choose a valid category." });
    const rows = await db
      .select({
        ...getTableColumns(requests),
        quoteCount: count(quotes.id),
        quotes: sql`coalesce(json_agg(json_build_object('id', ${quotes.id}, 'amount', ${quotes.amount}::text) order by ${quotes.id})
          filter (where ${quotes.id} is not null), '[]'::json)`,
      })
      .from(requests)
      .leftJoin(quotes, eq(quotes.requestId, requests.id))
      .where(category ? eq(requests.category, category) : undefined)
      .groupBy(requests.id)
      .orderBy(desc(requests.createdAt), desc(requests.id));
    res.json(rows.map(row => ({...row, quoteAmounts:row.quotes.map(quote => quote.amount)})));
  });
  router.post("/requests", async (req, res) => {
    const { value, errors } = validate(req.body);
    if (Object.keys(errors).length)
      return res
        .status(422)
        .json({ message: "Check the highlighted fields.", errors });
    const [row] = await db.insert(requests).values(value).returning();
    res.status(201).json({ ...row, quoteCount: 0, quoteAmounts: [], quotes: [] });
  });
  router.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed")
      return res.status(400).json({ message: "The JSON body is invalid." });
    if (err.type === "entity.too.large")
      return res.status(413).json({ message: "The request is too large." });
    console.error(err);
    res
      .status(500)
      .json({
        message: "Unable to access the request board. Please try again.",
      });
  });
  return router;
}
