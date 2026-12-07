"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { apiClient } from "@/lib/api";

type AccountActionFormProps = {
  purpose: "activation" | "password_reset";
};

export default function AccountActionForm({ purpose }: AccountActionFormProps) {
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    setToken(fragment.get("token") || "");
    window.history.replaceState({}, document.title, window.location.pathname);
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const passwordBytes = new TextEncoder().encode(password).length;
    if (passwordBytes < 14 || passwordBytes > 72) {
      setError("Password must be 14-72 UTF-8 bytes.");
      return;
    }
    if (password !== confirmation) {
      setError("Passwords do not match.");
      return;
    }
    if (!token) {
      setError("This link is invalid or has expired. Request a new one.");
      return;
    }

    setLoading(true);
    try {
      if (purpose === "activation") {
        await apiClient.activateAccount(token, password);
      } else {
        await apiClient.resetPassword(token, password);
      }
      setToken("");
      setComplete(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to update the account password.");
    } finally {
      setLoading(false);
    }
  };

  const heading = purpose === "activation" ? "Activate your WorkFlex account" : "Reset your password";

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-100 p-4">
      <section className="w-full max-w-md rounded-xl bg-white p-8 shadow-lg">
        <h1 className="mb-6 text-2xl font-bold text-gray-900">{heading}</h1>
        {complete ? (
          <div className="space-y-4">
            <p className="text-green-700">
              {purpose === "activation" ? "Your account is active." : "Your password has been updated."}
            </p>
            <Link className="inline-block rounded bg-amber-500 px-4 py-2 font-semibold text-white" href="/login">
              Continue to sign in
            </Link>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={submit}>
            <label className="block text-sm font-medium text-gray-700">
              New password
              <input
                autoComplete="new-password"
                className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-gray-900"
                onChange={event => setPassword(event.target.value)}
                required
                type="password"
                value={password}
              />
            </label>
            <label className="block text-sm font-medium text-gray-700">
              Confirm password
              <input
                autoComplete="new-password"
                className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-gray-900"
                onChange={event => setConfirmation(event.target.value)}
                required
                type="password"
                value={confirmation}
              />
            </label>
            <p className="text-xs text-gray-600">Use 14-72 UTF-8 bytes. The link can only be used once.</p>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button
              className="w-full rounded bg-amber-500 px-4 py-2 font-semibold text-white disabled:opacity-50"
              disabled={loading}
              type="submit"
            >
              {loading ? "Saving..." : purpose === "activation" ? "Activate account" : "Reset password"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
