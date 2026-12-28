"use client";
import { useState, type FormEvent } from "react";

export type Account = {
  id: number;
  role: "customer" | "worker";
  email: string;
};

export default function Portal() {
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(register ? "/api/register" : "/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          Object.fromEntries(new FormData(event.currentTarget)),
        ),
      });
      if (!response.ok) {
        setError((await response.json()).message);
        return;
      }
      window.location.reload();
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <aside id="portal">
      <h2>{register ? "Create account" : "Sign in"}</h2>
      <p>Post a job as a customer or find work as a service provider.</p>
      <form onSubmit={submit}>
        {register && (
          <label>
            Account type
            <select name="role">
              <option value="customer">Customer - post jobs</option>
              <option value="worker">Worker - find jobs</option>
            </select>
          </label>
        )}
        <label>
          Email
          <input
            type="email"
            name="email"
            autoComplete="email"
            required
            placeholder="name@example.com"
          />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            required
            minLength={10}
            maxLength={128}
            placeholder="At least 10 characters"
            autoComplete={register ? "new-password" : "current-password"}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="submit" disabled={busy}>
          {busy ? "Please wait..." : register ? "Create account" : "Sign in"}
        </button>
        <button
          type="button"
          className="switch"
          disabled={busy}
          onClick={() => {
            setRegister(!register);
            setError("");
          }}
        >
          {register
            ? "Already registered? Sign in"
            : "New here? Create account"}
        </button>
      </form>
    </aside>
  );
}
