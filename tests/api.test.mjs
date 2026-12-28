import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { openDatabase } from "../server/db.mjs";
import { api } from "../server/api.mjs";

let database, server, base;
before(async () => {
  database = await openDatabase();
  const app = express();
  app.use("/api", api(database.db));
  server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  base = "http://127.0.0.1:" + server.address().port + "/api/requests";
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await database?.close();
});
function post(body) {
  return fetch(base, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
test("creates a request, trims text and lists the new entry first with zero quotes", async () => {
  const response = await post({
    title: "  Sample signage  ",
    category: "Design",
    budget: "450.75",
    city: " Dubai ",
  });
  assert.equal(response.status, 201);
  const row = await response.json();
  assert.equal(row.title, "Sample signage");
  assert.equal(row.city, "Dubai");
  assert.equal(row.budget, "450.75");
  assert.equal(row.quoteCount, 0);
  assert.deepEqual(row.quoteAmounts, []);
  assert.deepEqual((await (await fetch(base)).json())[0], row);
});
test("rejects wrong fields and excess precision without inserting a row", async () => {
  const beforeRows = await (await fetch(base)).json();
  const response = await post({
    title: " ",
    category: "Unknown",
    city: "",
    budget: "1.234",
  });
  assert.equal(response.status, 422);
  assert.deepEqual(Object.keys((await response.json()).errors).sort(), [
    "budget",
    "category",
    "city",
    "title",
  ]);
  assert.equal((await (await fetch(base)).json()).length, beforeRows.length);
});
test("filters categories and counts actual linked quotes", async () => {
  const rows = await (await fetch(base + "?category=Cleaning")).json();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].category, "Cleaning");
  assert.equal(rows[0].quoteCount, 2);
  assert.deepEqual(rows[0].quoteAmounts, ["560.00", "650.00"]);
  assert.equal((await fetch(base + "?category=unknown")).status, 400);
});

test("corrects the budget while preserving quotes, then deletes the request", async () => {
  const [row] = await (await fetch(base + "?category=Cleaning")).json();
  const url = base + "/" + row.id;
  const patch = budget => fetch(url, {method:"PATCH", headers:{"Content-Type":"application/json"}, body:JSON.stringify({budget})});
  assert.equal((await patch("-1")).status,422);
  assert.equal((await patch("750")).status,200);
  const [changed] = await (await fetch(base + "?category=Cleaning")).json();
  assert.equal(changed.budget,"750.00");
  assert.deepEqual(changed.quoteAmounts,row.quoteAmounts);
  assert.equal((await fetch(url,{method:"DELETE"})).status,204);
  assert.deepEqual(await (await fetch(base + "?category=Cleaning")).json(),[]);
  assert.equal((await fetch(url,{method:"DELETE"})).status,404);
});

test("workers can quote below, at, or above the customer offer", async () => {
  const [job] = await (await fetch(base + "?category=Moving")).json();
  const quote = amount => fetch(base + "/" + job.id + "/quotes", {
    method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({amount})
  });
  assert.equal((await quote(0)).status,422);
  assert.equal((await quote(250)).status,201);
  assert.equal((await quote(300)).status,201);
  assert.equal((await quote(350)).status,201);
  const [updated] = await (await fetch(base + "?category=Moving")).json();
  assert.deepEqual(updated.quoteAmounts,[...job.quoteAmounts, "250.00", "300.00", "350.00"]);
});

test("deletes one of two equal offers and preserves the request", async () => {
  const job = await (await post({title:"Move boxes", category:"Moving", budget:"300", city:"Dubai"})).json();
  const submit = () => fetch(base + "/" + job.id + "/quotes", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({amount:250})});
  const first = await (await submit()).json();
  const second = await (await submit()).json();
  const remove = id => fetch(new URL("/api/quotes/" + id, base), {method:"DELETE"});
  assert.equal((await remove(first.id)).status,204);
  const saved = (await (await fetch(base)).json()).find(row => row.id === job.id);
  assert.deepEqual(saved.quotes,[{id:second.id,amount:"250.00"}]);
  assert.equal(saved.quoteCount,1);
  assert.equal((await remove(first.id)).status,404);
});
