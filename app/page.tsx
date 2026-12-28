"use client";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import categories from "../shared/categories.json";
import RequestActions from "./request-actions";

type Entry = {
  id: number;
  title: string;
  category: string;
  budget: string;
  city: string;
  quoteCount: number;
  quotes: {id:number; amount:string}[];
};
type Fields = Record<string, string>;
const currency = new Intl.NumberFormat("en-AE", { maximumFractionDigits: 2 });
const symbols: Record<string, string> = {
  Design: "✳",
  Cleaning: "✧",
  Technology: "⌘",
  Maintenance: "⛭",
  Events: "✺",
  Moving: "⇄",
};
export default function Board() {
  const [rows, setRows] = useState<Entry[]>([]);
  const [filter, setFilter] = useState("");
  const [revision, refresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [errors, setErrors] = useState<Fields>({});
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const titleInput = useRef<HTMLInputElement>(null);
  async function removeQuote(id:number, amount:string, title:string) {
    if (!window.confirm("Delete the AED " + amount + " quote for “" + title + "”?")) return;
    try {
      const response = await fetch("/api/quotes/" + id, {method:"DELETE"});
      if (!response.ok && response.status !== 404) throw new Error();
      refresh(n => n + 1);
    } catch {
      window.alert("Could not delete the quote. Please try again.");
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setListError("");
    fetch(
      "/api/requests" +
        (filter ? "?category=" + encodeURIComponent(filter) : ""),
      { signal: controller.signal, cache: "no-store" },
    )
      .then(async (r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((data) => {
        if (!controller.signal.aborted) setRows(data);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setListError("Could not load requests.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filter, revision]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setErrors({});
    setStatus("");
    setSaving(true);
    try {
      const response = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      const result = await response.json();
      if (!response.ok) {
        setErrors(result.errors || {});
        setStatus(result.message || "Please try again.");
        const field = form.elements.namedItem(
          Object.keys(result.errors || {})[0],
        );
        if (field instanceof HTMLElement) field.focus();
        return;
      }
      form.reset();
      setFilter("");
      refresh((n) => n + 1);
      setStatus("Request posted to the board.");
    } catch {
      setStatus("Unable to post your request. Please try again.");
    } finally {
      setSaving(false);
    }
  }
  function fieldProps(key: string) {
    return {
      name: key,
      "aria-invalid": !!errors[key],
      "aria-describedby": errors[key] ? key + "-error" : undefined,
    };
  }
  function error(key: string) {
    return (
      errors[key] && (
        <small className="error" id={key + "-error"}>
          {errors[key]}
        </small>
      )
    );
  }
  return (
    <>
      <header>
        <div className="wrap nav">
          <a className="brand" href="#board">
            <b className="logo" aria-hidden="true">
              Q
            </b>
            Quote Desk
          </a>
          <span className="region">
            <i /> UAE workspace
          </span>
        </div>
      </header>
      <main className="wrap" id="board">
        <section className="hero">
          <div>
            <h1>
              Request board<span>.</span>
            </h1>
            <p>Find local service requests or post one of your own.</p>
          </div>
          <button
            className="jump"
            onClick={() => {
              setFocusMode(true);
              titleInput.current?.focus();
            }}
          >
            New request <span>↗</span>
          </button>
        </section>
        <div className="columns">
          <section aria-label="Request list">
            <div className="listhead">
              <h2>Requests</h2>
              <select
                aria-label="Filter by category"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div aria-live="polite" aria-busy={loading}>
              {loading ? (
                <p>Loading requests…</p>
              ) : listError ? (
                <p>
                  {listError}{" "}
                  <button onClick={() => refresh((n) => n + 1)}>Retry</button>
                </p>
              ) : rows.length === 0 ? (
                <p>No requests in this category yet.</p>
              ) : (
                rows.map((row) => (
                  <article key={row.id}>
                    <div
                      className={"icon " + row.category.toLowerCase()}
                      aria-hidden="true"
                    >
                      {symbols[row.category]}
                    </div>
                    <div className="details">
                      <span className="category">{row.category}</span>
                      <h3>{row.title}</h3>
                      <div className="meta">
                        <span>{row.city}</span>
                        <i />{" "}
                        {row.quoteCount === 0 ? (
                          <span>No quotes yet</span>
                        ) : (
                          <details className="quotes">
                            <summary>View {row.quoteCount} {row.quoteCount === 1 ? "quote" : "quotes"}</summary>
                            <ul>
                              {row.quotes.map((quote, index) => (
                                <li key={quote.id}>Worker quote {index + 1} · AED {currency.format(Number(quote.amount))}{" "}
                                  <button className="remove-quote" onClick={() => removeQuote(quote.id, quote.amount, row.title)}>Delete quote</button>
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </div>
                    </div>
                    <strong className="amount">
                      <span className="budget-label">Customer offer</span>
                      <small>AED</small> {currency.format(Number(row.budget))}
                    </strong>
                    <RequestActions id={row.id} budget={row.budget} title={row.title}
                      onSaved={() => refresh(n => n + 1)} />
                  </article>
                ))
              )}
            </div>
          </section>
          <aside>
            <div className="formhead">
              <span aria-hidden="true" className="plus">
                ＋
              </span>
              <h2>Post a request</h2>
            </div>
            <form
              noValidate
              onSubmit={submit}
              onChange={() => {
                if (status) setStatus("");
              }}
            >
              <label>
                Request title
                <input
                  ref={titleInput}
                  {...fieldProps("title")}
                  placeholder="e.g. Design a restaurant menu"
                  maxLength={100}
                  onBlur={() => setFocusMode(false)}
                  className={focusMode ? "highlight" : ""}
                />
                {error("title")}
              </label>
              <label>
                Category
                <select {...fieldProps("category")} defaultValue="">
                  <option value="" disabled>
                    Select a category
                  </option>
                  {categories.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                {error("category")}
              </label>
              <label>
                Your offered budget (AED)
                <input
                  {...fieldProps("budget")}
                  inputMode="decimal"
                  placeholder="e.g. 2500"
                />
                {error("budget")}
              </label>
              <label>
                City
                <input
                  {...fieldProps("city")}
                  placeholder="e.g. Dubai"
                  maxLength={60}
                />
                {error("city")}
              </label>
              <button className="submit" disabled={saving}>
                {saving ? "Posting…" : "Post request"}{" "}
                <span aria-hidden="true">→</span>
              </button>
              {status && (
                <p role="status" className="status">
                  {status}
                </p>
              )}
            </form>
          </aside>
        </div>
      </main>
    </>
  );
}
