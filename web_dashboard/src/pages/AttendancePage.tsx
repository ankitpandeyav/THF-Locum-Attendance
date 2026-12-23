import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Eye, MapPin, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { Modal } from "@/components/Modal";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDate, formatTime } from "@/utils/format";
import type { AttendanceReportRow } from "@/types/database";

function formatCoords(lat: number | null | undefined, lng: number | null | undefined): string {
  if (lat == null || lng == null) return "—";
  return `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
}

export function AttendancePage() {
  const { hasRole } = useAuth();
  const canReview = hasRole("super_admin", "admin", "project_manager");
  const qc = useQueryClient();

  const [statusFilter, setStatusFilter] = useState("all");
  const [selected, setSelected] = useState<AttendanceReportRow | null>(null);
  const [selfieUrls, setSelfieUrls] = useState<{ inUrl: string | null; outUrl: string | null }>({ inUrl: null, outUrl: null });
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [remarks, setRemarks] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["attendance-report"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("v_attendance_report")
        .select("*")
        .order("attendance_date", { ascending: false })
        .limit(300);
      if (error) throw error;
      return (data ?? []) as AttendanceReportRow[];
    },
  });

  // Load private signed selfie thumbnails for visible rows
  useEffect(() => {
    let active = true;
    async function loadThumbs() {
      const paths = rows
        .slice(0, 60)
        .map((r) => ({ id: r.attendance_id, path: r.original_in_selfie_path }))
        .filter((x): x is { id: string; path: string } => !!x.path);

      if (paths.length === 0) return;
      const results: Record<string, string> = {};
      await Promise.all(
        paths.map(async ({ id, path }) => {
          const { data } = await supabase.storage
            .from("attendance-selfies")
            .createSignedUrl(path, 300);
          if (data?.signedUrl) results[id] = data.signedUrl;
        }),
      );
      if (active) setThumbs(results);
    }
    loadThumbs();
    return () => {
      active = false;
    };
  }, [rows]);

  async function inspectAttendance(row: AttendanceReportRow) {
    setSelected(row);
    setRemarks("");
    setErr(null);
    setSelfieUrls({ inUrl: null, outUrl: null });

    const inPath = row.original_in_selfie_path;
    const outPath = row.original_out_selfie_path;

    const [inRes, outRes] = await Promise.all([
      inPath ? supabase.storage.from("attendance-selfies").createSignedUrl(inPath, 300) : null,
      outPath ? supabase.storage.from("attendance-selfies").createSignedUrl(outPath, 300) : null,
    ]);
    setSelfieUrls({
      inUrl: inRes?.data?.signedUrl ?? null,
      outUrl: outRes?.data?.signedUrl ?? null,
    });
  }

  const reviewMutation = useMutation({
    mutationFn: async ({ decision }: { decision: "approved" | "rejected" }) => {
      if (!selected) return;
      const { error } = await supabase.rpc("review_attendance_exception", {
        p_attendance_id: selected.attendance_id,
        p_decision: decision,
        p_remarks: remarks,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["attendance-report"] });
      setSelected(null);
    },
    onError: (e: Error) => setErr(e.message),
  });

  const filtered = statusFilter === "all" ? rows : rows.filter((r) => r.attendance_status === statusFilter);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Attendance Report</h1>
        <p className="text-sm text-slate-500">Auto-captured GPS Lat/Long and live selfie evidence recorded during Locum Clock IN / OUT</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {["all", "approved", "exception", "in_progress", "rejected"].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={statusFilter === st ? "thf-btn-primary py-1.5 text-xs" : "thf-btn-secondary py-1.5 text-xs"}
          >
            {st.replace("_", " ").toUpperCase()}
          </button>
        ))}
      </div>

      <div className="thf-card overflow-x-auto">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading attendance…</div>
        ) : (
          <table className="w-full">
            <thead>
              <tr>
                <th className="thf-th">Selfie</th>
                <th className="thf-th">Date</th>
                <th className="thf-th">Locum</th>
                <th className="thf-th">Village</th>
                <th className="thf-th">IN / OUT</th>
                <th className="thf-th">Hours</th>
                <th className="thf-th">IN GPS (Lat, Lng)</th>
                <th className="thf-th">OUT GPS (Lat, Lng)</th>
                <th className="thf-th">Status</th>
                <th className="thf-th">Details</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.attendance_id} className="hover:bg-slate-50">
                  <td className="thf-td">
                    {thumbs[r.attendance_id] ? (
                      <img
                        src={thumbs[r.attendance_id]}
                        alt={`${r.locum_id} selfie`}
                        className="h-10 w-10 cursor-pointer rounded-lg border border-slate-200 object-cover"
                        onClick={() => inspectAttendance(r)}
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-[10px] text-slate-400">
                        N/A
                      </div>
                    )}
                  </td>
                  <td className="thf-td">{formatDate(r.attendance_date)}</td>
                  <td className="thf-td">
                    <span className="font-mono text-xs font-semibold text-thf-blue">{r.locum_id}</span>
                    <div className="text-xs text-slate-600">{r.staff_name}</div>
                  </td>
                  <td className="thf-td">{r.village_name ?? "—"}</td>
                  <td className="thf-td text-xs">{formatTime(r.effective_in_at)} → {formatTime(r.effective_out_at)}</td>
                  <td className="thf-td">{r.working_hours ?? "—"}</td>
                  <td className="thf-td font-mono text-[11px]">
                    {r.original_in_lat != null && r.original_in_lng != null ? (
                      <a
                        href={`https://maps.google.com/?q=${r.original_in_lat},${r.original_in_lng}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-thf-blue hover:underline"
                      >
                        <MapPin className="h-3 w-3 shrink-0" />
                        {formatCoords(r.original_in_lat, r.original_in_lng)}
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="thf-td font-mono text-[11px]">
                    {r.original_out_lat != null && r.original_out_lng != null ? (
                      <a
                        href={`https://maps.google.com/?q=${r.original_out_lat},${r.original_out_lng}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-thf-blue hover:underline"
                      >
                        <MapPin className="h-3 w-3 shrink-0" />
                        {formatCoords(r.original_out_lat, r.original_out_lng)}
                      </a>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="thf-td"><StatusBadge status={r.attendance_status} /></td>
                  <td className="thf-td">
                    <button type="button" onClick={() => inspectAttendance(r)} className="inline-flex items-center gap-1 text-xs font-semibold text-thf-blue hover:underline">
                      <Eye className="h-3.5 w-3.5" />
                      View
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={!!selected} onClose={() => setSelected(null)} title={`Attendance Evidence — ${selected?.locum_id}`} maxWidthClass="max-w-2xl">
        {selected && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
              <div><span className="text-slate-500">Staff:</span> <strong>{selected.staff_name}</strong></div>
              <div><span className="text-slate-500">Date:</span> <strong>{formatDate(selected.attendance_date)}</strong></div>
              <div><span className="text-slate-500">Village:</span> <strong>{selected.village_name ?? "—"}</strong></div>
              <div><span className="text-slate-500">Vehicle:</span> <strong>{selected.mmu_vehicle_number ?? "—"}</strong></div>
              <div>
                <span className="text-slate-500">IN GPS:</span>{" "}
                <strong className="font-mono">{formatCoords(selected.original_in_lat, selected.original_in_lng)}</strong>
              </div>
              <div>
                <span className="text-slate-500">OUT GPS:</span>{" "}
                <strong className="font-mono">{formatCoords(selected.original_out_lat, selected.original_out_lng)}</strong>
              </div>
            </div>

            {selected.exception_reasons?.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <strong>Flags:</strong> {selected.exception_reasons.join(", ")}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="mb-2 text-xs font-semibold text-slate-600">Clock IN Selfie</p>
                {selfieUrls.inUrl ? (
                  <img src={selfieUrls.inUrl} alt="Clock IN selfie" className="h-56 w-full rounded-lg object-cover" />
                ) : (
                  <div className="flex h-40 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-400">No selfie uploaded</div>
                )}
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="mb-2 text-xs font-semibold text-slate-600">Clock OUT Selfie</p>
                {selfieUrls.outUrl ? (
                  <img src={selfieUrls.outUrl} alt="Clock OUT selfie" className="h-56 w-full rounded-lg object-cover" />
                ) : (
                  <div className="flex h-40 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-400">No selfie uploaded</div>
                )}
              </div>
            </div>

            {canReview && selected.attendance_status === "exception" && (
              <div className="space-y-3 border-t border-slate-200 pt-4">
                <label className="thf-label">Manager Review Remarks (mandatory)</label>
                <textarea className="thf-input" rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Verify exception or reason for rejection…" />
                {err && <p className="text-xs font-medium text-red-600">{err}</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" className="thf-btn-danger" disabled={!remarks.trim() || reviewMutation.isPending} onClick={() => reviewMutation.mutate({ decision: "rejected" })}>
                    <X className="h-4 w-4" /> Reject
                  </button>
                  <button type="button" className="thf-btn-success" disabled={!remarks.trim() || reviewMutation.isPending} onClick={() => reviewMutation.mutate({ decision: "approved" })}>
                    <Check className="h-4 w-4" /> Approve
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
