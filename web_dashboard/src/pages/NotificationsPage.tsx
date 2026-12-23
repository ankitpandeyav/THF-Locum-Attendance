import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { EmptyState } from "@/components/EmptyState";
import { formatDateTime } from "@/utils/format";
import type { AppNotification } from "@/types/database";

export function NotificationsPage() {
  const qc = useQueryClient();

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["notifications"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as AppNotification[];
    },
  });

  const markReadMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("notifications")
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Notifications</h1>
        <p className="text-sm text-slate-500">In-app alerts (no sensitive GPS coordinates or raw PII included)</p>
      </div>

      <div className="thf-card divide-y divide-slate-100">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading notifications…</div>
        ) : items.length === 0 ? (
          <EmptyState title="You're all caught up" description="No notifications yet." />
        ) : (
          items.map((n) => (
            <div key={n.id} className={`flex items-start justify-between gap-4 p-4 ${n.is_read ? "bg-white" : "bg-blue-50/50"}`}>
              <div className="flex items-start gap-3">
                <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${n.is_read ? "bg-slate-100 text-slate-400" : "bg-thf-blue text-white"}`}>
                  <Bell className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                  <p className="mt-0.5 text-xs text-slate-600">{n.body}</p>
                  <p className="mt-1 text-[11px] text-slate-400">{formatDateTime(n.created_at)}</p>
                </div>
              </div>
              {!n.is_read && (
                <button
                  type="button"
                  onClick={() => markReadMutation.mutate(n.id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
