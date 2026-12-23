import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Activity, Lock, ShieldCheck, User } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

export function LoginPage() {
  const { signInWithIdentifier } = useAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const result = await signInWithIdentifier(identifier, password);
    setSubmitting(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    navigate("/");
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-thf-surface p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-thf-blue text-white shadow-sm">
            <Activity className="h-8 w-8" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
            The Hans Foundation
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Locum Staff Attendance Management Portal
          </p>
        </div>

        <div className="thf-card p-6 sm:p-8">
          <h2 className="text-lg font-semibold text-slate-900">Sign in to your account</h2>
          <p className="mt-1 text-xs text-slate-500">
            Admin, Project Manager, and Coordinator Dashboard
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="identifier" className="thf-label">
                Locum ID or Email
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="identifier"
                  type="text"
                  autoComplete="username"
                  placeholder="THF-LC-0001 or admin@..."
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="thf-input pl-9"
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="thf-label">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="thf-input pl-9"
                  required
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <button type="submit" disabled={submitting} className="thf-btn-primary w-full py-2.5">
              {submitting ? "Signing in..." : "Sign In"}
            </button>
          </form>

          <div className="mt-6 flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
            <ShieldCheck className="h-4 w-4 shrink-0 text-thf-blue" />
            Protected by Supabase Authentication & PostgreSQL Row Level Security.
          </div>
        </div>
      </div>
    </div>
  );
}
