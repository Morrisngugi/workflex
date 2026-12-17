"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { apiClient } from "@/lib/api";

export default function ResetPasswordPage() {
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const url = new URL(window.location.href);
    setToken(url.searchParams.get("token") || "");
    if (url.searchParams.has("token")) {
      window.history.replaceState({}, "", url.pathname);
    }
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!token) {
      setError("This reset link is invalid or expired. Request a new one.");
      return;
    }
    if (password !== confirmation) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const response = await apiClient.resetPassword(token, password);
      setMessage(response.message);
      setToken("");
      setPassword("");
      setConfirmation("");
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : "Password reset failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-[#0a0a0a] via-[#211800] to-[#333333] p-4">
      <section className="w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl">
        <div className="mb-6 text-center">
          <img src="/logo.png" alt="WorkFlex" className="mx-auto mb-5 h-20 w-20 object-contain" />
          <h1 className="text-2xl font-bold text-gray-900">Set a new password</h1>
          <p className="mt-2 text-sm text-gray-600">Choose a secure password for your WorkFlex account.</p>
        </div>
        {message && <p role="status" className="mb-4 rounded bg-green-50 p-3 text-sm text-green-800">{message}</p>}
        {error && <p role="alert" className="mb-4 rounded bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {token ? (
          <form onSubmit={submit} className="space-y-4">
            <label className="block text-sm font-medium text-gray-700">
              New password
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={128}
                value={password}
                onChange={event => setPassword(event.target.value)}
                className="mt-1 w-full rounded border border-gray-300 p-3"
              />
            </label>
            <p className="text-xs text-gray-500">Use 8–128 characters with uppercase, lowercase, a number, and one of !@#$%^&*.</p>
            <label className="block text-sm font-medium text-gray-700">
              Confirm password
              <input
                type="password"
                autoComplete="new-password"
                required
                value={confirmation}
                onChange={event => setConfirmation(event.target.value)}
                className="mt-1 w-full rounded border border-gray-300 p-3"
              />
            </label>
            <button type="submit" disabled={loading} className="w-full rounded bg-blue-700 p-3 font-semibold text-white disabled:opacity-60">
              {loading ? "Updating password..." : "Update password"}
            </button>
          </form>
        ) : !message ? (
          <p className="text-sm text-gray-700">This reset link is invalid or expired. Request a new link from the sign-in page.</p>
        ) : null}
        <p className="mt-6 text-center text-sm"><Link href="/login" className="text-blue-700 hover:underline">Return to sign in</Link></p>
      </section>
    </main>
  );
}
