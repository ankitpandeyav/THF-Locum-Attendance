import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { supabase } from "@/lib/supabase";

interface AppSettingRow {
  key: string;
  value: unknown;
  description: string | null;
}

export function SettingsPage() {
  const qc = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const { data: settings = [], isLoading } = useQuery({
    queryKey: ["app-settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("app_settings").select("*").order("key");
      if (error) throw error;
      return (data ?? []) as AppSettingRow[];
    },
  });

  const saveMutation = useMutation({
    mutationFn: async ({ key, raw }: { key: string; raw: string }) => {
      let parsed: unknown = raw;
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = raw;
      }
      const { error } = await supabase.from("app_settings").update({ value: parsed }).eq("key", key);
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      qc.invalidateQueries({ queryKey: ["app-settings"] });
      setMsg(`Updated ${vars.key}.`);
      setErr(null);
    },
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">System Settings</h1>
        <p className="text-sm text-slate-500">Global organization settings, GPS accuracy threshold, and offline verification rules</p>
      </div>

      {msg && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">{msg}</div>}
      {err && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700">{err}</div>}

      <div className="thf-card divide-y divide-slate-100">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading settings…</div>
        ) : (
          settings.map((s) => {
            const val = drafts[s.key] ?? JSON.stringify(s.value);
            return (
              <div key={s.key} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="max-w-lg">
                  <p className="font-mono text-xs font-semibold text-thf-blue">{s.key}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{s.description}</p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    className="thf-input w-48 font-mono text-xs"
                    value={val}
                    onChange={(e) => setDrafts({ ...drafts, [s.key]: e.target.value })}
                  />
                  <button
                    type="button"
                    className="thf-btn-primary py-2"
                    onClick={() => saveMutation.mutate({ key: s.key, raw: val })}
                  >
                    <Save className="h-4 w-4" />
                    Save
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
