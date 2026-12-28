import { installAccounts } from "./accounts.mjs";
import express from "express";
import { and, count, desc, eq, getTableColumns, sql } from "drizzle-orm";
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
  installAccounts(router, db);
  router.post("/requests/:id/accept", async (req, res) => {
    const jobId = Number(req.params.id);
    const quoteId = req.body?.quoteId;
    if (!Number.isInteger(quoteId) || quoteId < 1 || quoteId > 2147483647)
      return res.status(422).json({ message: "Select a valid quote." });
    const accepted = await db.transaction(async (tx) => {
      const [job] = await tx
        .select()
        .from(requests)
        .where(
          and(eq(requests.id, jobId), eq(requests.customerId, req.account.id)),
        )
        .for("update");
      if (!job) return false;
      const [winner] = await tx
        .select()
        .from(quotes)
        .where(and(eq(quotes.requestId, jobId), eq(quotes.accepted, true)));
      if (winner) return winner.id === quoteId;
      const [quote] = await tx
        .update(quotes)
        .set({ accepted: true })
        .where(and(eq(quotes.requestId, jobId), eq(quotes.id, quoteId)))
        .returning();
      return !!quote;
    });
    if (!accepted)
      return res
        .status(409)
        .json({ message: "This quote is unavailable. Refresh the board." });
    res.sendStatus(204);
  });
  router.delete("/quotes/:id", async (req, res) => {
    const [removed] = await db
      .delete(quotes)
      .where(
        and(
          eq(quotes.id, Number(req.params.id)),
          eq(quotes.workerId, req.account.id),
          eq(quotes.accepted, false),
        ),
      )
      .returning({ id: quotes.id });
    if (!removed)
      return res.status(404).json({ message: "Quote no longer exists." });
    res.sendStatus(204);
  });
  router.param("id", (req, res, next, id) => {
    if (!/^[1-9]\d*$/.test(id) || Number(id) > 2147483647)
      return res.status(400).json({ message: "Invalid ID." });
    next();
  });
  router.post("/requests/:id/quotes", async (req, res) => {
    const { value, errors } = validate({ budget: req.body?.amount });
    if (errors.budget) return res.status(422).json({ message: errors.budget });
    const id = Number(req.params.id);
    const result = await db.transaction(async (tx) => {
      const [request] = await tx
        .select()
        .from(requests)
        .where(eq(requests.id, id))
        .for("update");
      if (!request)
        return { status: 404, body: { message: "Request no longer exists." } };
      const [winner] = await tx
        .select()
        .from(quotes)
        .where(and(eq(quotes.requestId, id), eq(quotes.accepted, true)));
      if (winner || !request.customerId)
        return {
          status: 409,
          body: { message: "This job is closed or sample-only." },
        };
      const [quote] = await tx
        .insert(quotes)
        .values({
          workerId: req.account.id,
          requestId: id,
          amount: value.budget,
        })
        .returning();
      return { status: 201, body: quote };
    });
    res.status(result.status).json(result.body);
  });
  router.patch("/requests/:id", async (req, res) => {
    const { value, errors } = validate(req.body);
    if (errors.budget) return res.status(422).json({ message: errors.budget });
    const [row] = await db
      .update(requests)
      .set({ budget: value.budget })
      .where(
        and(
          eq(requests.id, Number(req.params.id)),
          eq(requests.customerId, req.account.id),
          sql`NOT EXISTS (SELECT 1 FROM quotes WHERE request_id = ${requests.id} AND accepted)`,
        ),
      )
      .returning();
    if (!row)
      return res.status(404).json({ message: "Request no longer exists." });
    res.json(row);
  });
  router.delete("/requests/:id", async (req, res) => {
    const id = Number(req.params.id);
    const deleted = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: requests.id })
        .from(requests)
        .where(
          and(eq(requests.id, id), eq(requests.customerId, req.account.id)),
        )
        .for("update");
      if (!row) return false;
      const [winner] = await tx
        .select()
        .from(quotes)
        .where(and(eq(quotes.requestId, id), eq(quotes.accepted, true)));
      if (winner) return false;
      await tx.delete(quotes).where(eq(quotes.requestId, id));
      await tx.delete(requests).where(eq(requests.id, id));
      return true;
    });
    if (!deleted)
      return res.status(404).json({ message: "Request no longer exists." });
    res.sendStatus(204);
  });
  router.get("/requests", async (req, res) => {
    if (!req.account) return res.status(401).json({message:"Sign in to view jobs."});
    const category = req.query.category;
    if (category !== undefined && !categories.includes(category))
      return res.status(400).json({ message: "Choose a valid category." });
    const rows = await db
      .select({
        ...getTableColumns(requests),
        awarded: sql`coalesce(bool_or(${quotes.accepted}), false)`,
        quotes: sql`coalesce(json_agg(json_build_object('id', ${quotes.id}, 'amount', ${quotes.amount}::text, 'workerId', ${quotes.workerId}, 'accepted', ${quotes.accepted}) order by ${quotes.id})
          filter (where ${quotes.id} is not null and (requests.customer_id = ${req.account.id} or quotes.worker_id = ${req.account.id})), '[]'::json)`,
      })
      .from(requests)
      .leftJoin(quotes, eq(quotes.requestId, requests.id))
      .where(category ? eq(requests.category, category) : undefined)
      .groupBy(requests.id)
      .orderBy(desc(requests.createdAt), desc(requests.id));
    res.json(
      rows.map((row) => ({
        ...row,
        quoteCount: row.quotes.length,
        quoteAmounts: row.quotes.map((quote) => quote.amount),
      })),
    );
  });
  router.post("/requests", async (req, res) => {
    const { value, errors } = validate(req.body);
    if (Object.keys(errors).length)
      return res
        .status(422)
        .json({ message: "Check the highlighted fields.", errors });
    const [row] = await db
      .insert(requests)
      .values({ ...value, customerId: req.account.id })
      .returning();
    res
      .status(201)
      .json({ ...row, awarded: false, quoteCount: 0, quoteAmounts: [], quotes: [] });
  });
  router.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed")
      return res.status(400).json({ message: "The JSON body is invalid." });
    if (err.type === "entity.too.large")
      return res.status(413).json({ message: "The request is too large." });
    console.error(err);
    res.status(500).json({
      message: "Unable to access the request board. Please try again.",
    });
  });
  return router;
}
