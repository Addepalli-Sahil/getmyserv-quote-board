import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { openDatabase } from "../server/db.mjs";
import { api } from "../server/api.mjs";

let database, server, base, customer, worker;
const json = { "Content-Type": "application/json" };
async function register(role, email) {
  const response = await fetch(new URL("/api/register", base), {
    method: "POST",
    headers: json,
    body: JSON.stringify({ email, role, password: "sample-password" }),
  });
  assert.equal(response.status, 200);
  return response.headers.get("set-cookie").split(";")[0];
}
before(async () => {
  database = await openDatabase();
  const app = express();
  app.use("/api", api(database.db));
  server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  base = "http://127.0.0.1:" + server.address().port + "/api/requests";
  customer = await register("customer", "buyer@example.com");
  worker = await register("worker", "provider@example.com");
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await database?.close();
});
function list(url) { return fetch(url,{headers:{cookie:customer}}); }
function post(body) {
  return fetch(base, {
    method: "POST",
    headers: { ...json, cookie: customer },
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
  assert.deepEqual((await (await list(base)).json())[0], row);
});
test("rejects wrong fields and excess precision without inserting a row", async () => {
  const beforeRows = await (await list(base)).json();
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
  assert.equal((await (await list(base)).json()).length, beforeRows.length);
});
test("filters categories and counts actual linked quotes", async () => {
  const rows = await (await list(base + "?category=Cleaning")).json();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].category, "Cleaning");
  assert.equal(rows[0].quoteCount, 0);
  assert.deepEqual(rows[0].quoteAmounts, []);
  assert.equal((await list(base + "?category=unknown")).status, 400);
});

test("corrects the budget while preserving quotes, then deletes the request", async () => {
  const row = await (
    await post({
      title: "Studio cleaning",
      category: "Cleaning",
      city: "Dubai",
      budget: 500,
    })
  ).json();
  await fetch(base + "/" + row.id + "/quotes", {
    method: "POST",
    headers: { ...json, cookie: worker },
    body: JSON.stringify({ amount: 575 }),
  });
  const url = base + "/" + row.id;
  const patch = (budget) =>
    fetch(url, {
      method: "PATCH",
      headers: { ...json, cookie: customer },
      body: JSON.stringify({ budget }),
    });
  assert.equal((await patch("-1")).status, 422);
  assert.equal((await patch("750")).status, 200);
  const [changed] = await (await list(base + "?category=Cleaning")).json();
  assert.equal(changed.budget, "750.00");
  assert.deepEqual(changed.quoteAmounts, ["575.00"]);
  assert.equal(
    (await fetch(url, { method: "DELETE", headers: { cookie: customer } }))
      .status,
    204,
  );
  assert.equal(
    (await (await list(base)).json()).some((item) => item.id === row.id),
    false,
  );
  assert.equal(
    (await fetch(url, { method: "DELETE", headers: { cookie: customer } }))
      .status,
    404,
  );
});

test("workers can quote below, at, or above the customer offer", async () => {
  const job = await (
    await post({
      title: "Move a fridge",
      category: "Moving",
      city: "Dubai",
      budget: 300,
    })
  ).json();
  const quote = (amount) =>
    fetch(base + "/" + job.id + "/quotes", {
      method: "POST",
      headers: { ...json, cookie: worker },
      body: JSON.stringify({ amount }),
    });
  assert.equal((await quote(0)).status, 422);
  assert.equal((await quote(250)).status, 201);
  assert.equal((await quote(300)).status, 201);
  assert.equal((await quote(350)).status, 201);
  const [updated] = await (await list(base + "?category=Moving")).json();
  assert.deepEqual(updated.quoteAmounts, [
    ...job.quoteAmounts,
    "250.00",
    "300.00",
    "350.00",
  ]);
});

test("deletes one of two equal offers and preserves the request", async () => {
  const job = await (
    await post({
      title: "Move boxes",
      category: "Moving",
      budget: "300",
      city: "Dubai",
    })
  ).json();
  const submit = () =>
    fetch(base + "/" + job.id + "/quotes", {
      method: "POST",
      headers: { ...json, cookie: worker },
      body: JSON.stringify({ amount: 250 }),
    });
  const first = await (await submit()).json();
  const second = await (await submit()).json();
  const remove = (id) =>
    fetch(new URL("/api/quotes/" + id, base), {
      method: "DELETE",
      headers: { cookie: worker },
    });
  assert.equal((await remove(first.id)).status, 204);
  const saved = (await (await list(base)).json()).find(
    (row) => row.id === job.id,
  );
  assert.deepEqual(saved.quotes, [
    {
      id: second.id,
      amount: "250.00",
      workerId: second.workerId,
      accepted: false,
    },
  ]);
  assert.equal(saved.quoteCount, 1);
  assert.equal((await remove(first.id)).status, 404);
});

test("only the owner can award a job and only the worker can withdraw their own open quote", async () => {
  const other = await register("customer", "second@example.com");
  const rival = await register("worker", "another@example.com");
  const job = await (
    await post({
      title: "Hang a mirror",
      city: "Dubai",
      budget: 200,
      category: "Maintenance",
    })
  ).json();
  const url = base + "/" + job.id;
  const bid = (cookie) =>
    fetch(url + "/quotes", {
      method: "POST",
      headers: { ...json, cookie },
      body: JSON.stringify({ amount: 225 }),
    });
  assert.equal((await bid(customer)).status, 403);
  const offer = await (await bid(worker)).json();
  const approve = (cookie) =>
    fetch(url + "/accept", {
      method: "POST",
      headers: { ...json, cookie },
      body: JSON.stringify({ quoteId: offer.id }),
    });
  const withdraw = (cookie) =>
    fetch(new URL("/api/quotes/" + offer.id, base), {
      method: "DELETE",
      headers: { cookie },
    });
  assert.equal((await withdraw(rival)).status, 404);
  assert.equal((await approve(other)).status, 409);
  assert.equal(
    (await fetch(url, { method: "DELETE", headers: { cookie: other } })).status,
    404,
  );
  assert.equal((await approve(customer)).status, 204);
  assert.equal((await bid(rival)).status, 409);
  assert.equal((await withdraw(worker)).status, 404);
  assert.equal(
    (await fetch(url, { method: "DELETE", headers: { cookie: customer } }))
      .status,
    404,
  );
  const saved = (await (await list(base)).json()).find(
    (item) => item.id === job.id,
  );
  assert.equal(saved.quotes[0].accepted, true);
  assert.equal((await fetch(base)).status,401);
  for (const cookie of [other,rival,worker]) {
    const rows=await (await fetch(base,{headers:{cookie}})).json();
    const visible=rows.find(row=>row.id===job.id);
    assert.equal(visible.quotes.length,cookie===worker?1:0);
    assert.equal(visible.quoteAmounts.length,visible.quotes.length);
  }
});

test("login checks credentials and logout invalidates the session", async () => {
  assert.equal((await fetch(base, { method: "POST" })).status, 401);
  const login = (password) =>
    fetch(new URL("/api/login", base), {
      method: "POST",
      headers: json,
      body: JSON.stringify({ email: "buyer@example.com", password }),
    });
  assert.equal((await login("wrong-password")).status, 401);
  const response = await login("sample-password");
  assert.equal(response.status, 200);
  const headers = { cookie: response.headers.get("set-cookie").split(";")[0] };
  const session = async () =>
    (await fetch(new URL("/api/session", base), { headers })).json();
  assert.equal((await session()).role, "customer");
  await fetch(new URL("/api/logout", base), { method: "POST", headers });
  assert.equal(await session(), null);
});

test("eight-character passwords work for registration and login", async () => {
  const submit = (route, password) => fetch(new URL("/api/" + route, base), {
    method: "POST", headers: json,
    body: JSON.stringify({ email: "boundary@example.test", role: "worker", password }),
  });
  assert.equal((await submit("register", "1234567")).status, 422);
  assert.equal((await submit("register", "12345678")).status, 200);
  assert.equal((await submit("login", "12345678")).status, 200);
});

test("workers can quote a pre-existing job and other workers cannot see the bid", async () => {
  const list = async cookie => (await fetch(base, { headers: { cookie } })).json();
  const job = (await list(worker)).find(row => row.customerId === null);
  const bid = await fetch(base + "/" + job.id + "/quotes", {
    method: "POST", headers: {...json, cookie: worker}, body: JSON.stringify({amount: 330})
  });
  assert.equal(bid.status, 201);
  const quote = await bid.json();
  assert.ok((await list(worker)).find(row => row.id === job.id).quotes.some(q => q.id === quote.id));
  const rival = await register("worker","privacy-worker@example.test");
  assert.deepEqual((await list(rival)).find(row => row.id === job.id).quotes, []);
});
