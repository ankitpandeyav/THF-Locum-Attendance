import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, ShieldCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatDateTime, formatRoleLabel } from "@/utils/format";
import type { AuditLog } from "@/types/database";

export function AuditLogsPage() {
  const [search, setSearch] = useState("");

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ["audit-logs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as AuditLog[];
    },
  });

  const filtered = logs.filter((l) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      l.action.toLowerCase().includes(q) ||
      l.entity_table.toLowerCase().includes(q) ||
      (l.reason ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Audit Logs</h1>
          <p className="text-sm text-slate-500">Immutable append-only history of security, attendance, assignment, and approval actions</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
          <ShieldCheck className="h-3.5 w-3.5" />
          Append-only Protected
        </span>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input className="thf-input pl-9" placeholder="Filter by action, table, or reason…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="thf-card overflow-x-auto">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading audit logs…</div>
        ) : (
          <table className="w-full">
            <thead>
              <tr>
                <th className="thf-th">Timestamp</th>
                <th className="thf-th">Action</th>
                <th className="thf-th">Entity</th>
                <th className="thf-th">Actor Role</th>
                <th className="thf-th">Reason</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="thf-td text-xs">{formatDateTime(l.created_at)}</td>
                  <td className="thf-td font-mono text-xs font-semibold text-thf-blue">{l.action}</td>
                  <td className="thf-td font-mono text-xs">{l.entity_table}</td>
                  <td className="thf-td text-xs">{formatRoleLabel(l.actor_role)}</td>
                  <td className="thf-td max-w-xs truncate text-xs">{l.reason ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
