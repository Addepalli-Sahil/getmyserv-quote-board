"use client";
import { useState } from "react";

export default function RequestActions({
  worker,
  id,
  budget,
  title,
  onSaved,
}: {
  worker: boolean;
  id: number;
  budget: string;
  title: string;
  onSaved: () => void;
}) {
  const [mode, setMode] = useState<"edit" | "quote" | "delete" | null>(null);
  const [amount, setAmount] = useState(budget);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    setBusy(true);
    setError("");
    try {
      const options =
        mode === "delete"
          ? { method: "DELETE" }
          : {
              method: mode === "quote" ? "POST" : "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(
                mode === "quote" ? { amount } : { budget: amount },
              ),
            };
      const response = await fetch(
        "/api/requests/" + id + (mode === "quote" ? "/quotes" : ""),
        options,
      );
      if (!response.ok) throw new Error((await response.json()).message);
      setMode(null);
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="request-actions">
      {mode === null ? (
        <>
          {worker ? (
            <button
              onClick={() => {
                setAmount(budget);
                setMode("quote");
              }}
            >
              Quote this job
            </button>
          ) : (
            <>
              <button
                onClick={() => {
                  setAmount(budget);
                  setMode("edit");
                }}
              >
                Edit budget
              </button>
              <button className="danger" onClick={() => setMode("delete")}>
                Delete
              </button>
            </>
          )}
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {mode !== "delete" ? (
            <label>
              {mode === "quote" ? "Your quote (AED)" : "New budget (AED)"}
              <input
                autoFocus
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
          ) : (
            <p>Delete “{title}” and all its quotes? This is permanent.</p>
          )}
          <button className={mode === "delete" ? "danger" : ""} disabled={busy}>
            {mode === "delete"
              ? "Delete request"
              : mode === "quote"
                ? "Submit quote"
                : "Save budget"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setMode(null);
              setError("");
            }}
          >
            Cancel
          </button>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
