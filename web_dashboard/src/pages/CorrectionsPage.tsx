import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plus, ShieldAlert, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { Modal } from "@/components/Modal";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDate, formatRoleLabel, formatTime } from "@/utils/format";
import type { AttendanceCorrection, DutyAssignment, StaffProfile } from "@/types/database";

export function CorrectionsPage() {
  const { context, user, hasRole } = useAuth();
  const isAdmin = hasRole("super_admin", "admin");
  const isPM = hasRole("project_manager");
  const isPC = hasRole("project_coordinator");
  const qc = useQueryClient();

  const [openCreate, setOpenCreate] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<AttendanceCorrection | null>(null);
  const [remarks, setRemarks] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    assignment_id: "",
    correction_type: "missing_out" as AttendanceCorrection["correction_type"],
    proposed_in_at: "",
    proposed_out_at: "",
    reason: "",
  });

  const { data: corrections = [], isLoading } = useQuery({
    queryKey: ["corrections"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attendance_corrections")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as AttendanceCorrection[];
    },
  });

  const { data: assignments = [] } = useQuery({
    queryKey: ["assignments-for-corr"],
    queryFn: async () => (await supabase.from("duty_assignments").select("*").order("assignment_date", { ascending: false }).limit(150)).data as DutyAssignment[] ?? [],
  });

  const { data: staff = [] } = useQuery({
    queryKey: ["staff"],
    queryFn: async () => (await supabase.from("staff").select("*")).data as StaffProfile[] ?? [],
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      const asgn = assignments.find((a) => a.id === form.assignment_id);
      if (!asgn) throw new Error("Please select an assignment");
      const { data: att } = await supabase
        .from("attendance")
        .select("id, original_in_at, original_out_at")
        .eq("assignment_id", asgn.id)
        .maybeSingle();

      const { error } = await supabase.from("attendance_corrections").insert({
        attendance_id: att?.id ?? null,
        assignment_id: asgn.id,
        staff_id: asgn.staff_id,
        project_id: asgn.project_id,
        attendance_date: asgn.assignment_date,
        correction_type: form.correction_type,
        original_in_at: att?.original_in_at ?? null,
        proposed_in_at: form.proposed_in_at ? new Date(form.proposed_in_at).toISOString() : null,
        original_out_at: att?.original_out_at ?? null,
        proposed_out_at: form.proposed_out_at ? new Date(form.proposed_out_at).toISOString() : null,
        reason: form.reason.trim(),
        requested_by: user?.id,
        requested_by_role: context?.primary_role ?? "project_coordinator",
        assigned_pm_user_id: asgn.assigned_pm_user_id,
        status: "pending",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["corrections"] });
      setOpenCreate(false);
      setErr(null);
      setMsg("Correction request submitted and routed to the assigned Project Manager for approval.");
      setForm({ assignment_id: "", correction_type: "missing_out", proposed_in_at: "", proposed_out_at: "", reason: "" });
    },
    onError: (e: Error) => setErr(e.message),
  });

  const reviewMutation = useMutation({
    mutationFn: async (decision: "approved" | "rejected" | "admin_override") => {
      if (!reviewTarget) return;
      const { error } = await supabase.rpc("review_attendance_correction", {
        p_correction_id: reviewTarget.id,
        p_decision: decision,
        p_remarks: remarks,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["corrections"] });
      setReviewTarget(null);
      setRemarks("");
      setMsg("Correction decision recorded with audit trail.");
    },
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Corrections & Approval Workflow</h1>
          <p className="text-sm text-slate-500">
            PCs submit corrections; assigned PMs approve/reject. Self-approval is blocked server-side in PostgreSQL.
          </p>
        </div>
        <button type="button" className="thf-btn-primary" onClick={() => { setOpenCreate(true); setErr(null); }}>
          <Plus className="h-4 w-4" />
          Submit Correction
        </button>
      </div>

      {isPC && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-800">
          As a <strong>Project Coordinator</strong>, your correction requests require approval from the assigned Project Manager. Original attendance evidence is always preserved.
        </div>
      )}
      {msg && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">{msg}</div>}

      <div className="thf-card overflow-x-auto">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading correction requests…</div>
        ) : (
          <table className="w-full">
            <thead>
              <tr>
                <th className="thf-th">Date</th>
                <th className="thf-th">Staff</th>
                <th className="thf-th">Type</th>
                <th className="thf-th">Proposed IN / OUT</th>
                <th className="thf-th">Requested By</th>
                <th className="thf-th">Status</th>
                <th className="thf-th">Action</th>
              </tr>
            </thead>
            <tbody>
              {corrections.map((c) => {
                const st = staff.find((s) => s.id === c.staff_id);
                const canReviewThis =
                  c.status === "pending" && (isAdmin || (isPM && c.requested_by !== user?.id));
                return (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="thf-td">{formatDate(c.attendance_date)}</td>
                    <td className="thf-td">
                      <span className="font-mono text-xs font-semibold text-thf-blue">{st?.locum_id ?? "—"}</span>
                      <div className="text-xs text-slate-600">{st?.full_name ?? ""}</div>
                    </td>
                    <td className="thf-td capitalize">{c.correction_type.replace("_", " ")}</td>
                    <td className="thf-td text-xs">{formatTime(c.proposed_in_at)} → {formatTime(c.proposed_out_at)}</td>
                    <td className="thf-td text-xs">{formatRoleLabel(c.requested_by_role)}</td>
                    <td className="thf-td"><StatusBadge status={c.status} /></td>
                    <td className="thf-td">
                      {canReviewThis ? (
                        <button type="button" className="text-xs font-semibold text-thf-blue hover:underline" onClick={() => { setReviewTarget(c); setRemarks(""); setErr(null); }}>
                          Review
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">{c.review_remarks ?? "—"}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Submit Correction Modal */}
      <Modal open={openCreate} onClose={() => setOpenCreate(false)} title="Submit Attendance Correction Request">
        <form onSubmit={(e) => { e.preventDefault(); setErr(null); submitMutation.mutate(); }} className="space-y-4">
          <div>
            <label className="thf-label">Assignment</label>
            <select className="thf-input" value={form.assignment_id} onChange={(e) => setForm({ ...form, assignment_id: e.target.value })} required>
              <option value="">Select assignment</option>
              {assignments.map((a) => {
                const st = staff.find((s) => s.id === a.staff_id);
                return <option key={a.id} value={a.id}>{formatDate(a.assignment_date)} — {st?.locum_id ?? "Locum"} ({st?.full_name ?? ""})</option>;
              })}
            </select>
          </div>
          <div>
            <label className="thf-label">Correction Type</label>
            <select className="thf-input" value={form.correction_type} onChange={(e) => setForm({ ...form, correction_type: e.target.value as AttendanceCorrection["correction_type"] })}>
              <option value="missing_in">Missing Clock IN</option>
              <option value="missing_out">Missing Clock OUT</option>
              <option value="incorrect_in">Incorrect Clock IN</option>
              <option value="incorrect_out">Incorrect Clock OUT</option>
              <option value="missing_both">Both IN and OUT Missing</option>
              <option value="other">Other Exception</option>
            </select>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="thf-label">Proposed IN Time</label>
              <input type="datetime-local" className="thf-input" value={form.proposed_in_at} onChange={(e) => setForm({ ...form, proposed_in_at: e.target.value })} />
            </div>
            <div>
              <label className="thf-label">Proposed OUT Time</label>
              <input type="datetime-local" className="thf-input" value={form.proposed_out_at} onChange={(e) => setForm({ ...form, proposed_out_at: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="thf-label">Reason (mandatory)</label>
            <textarea className="thf-input" rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required />
          </div>
          {err && <p className="text-xs font-medium text-red-600">{err}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="thf-btn-secondary" onClick={() => setOpenCreate(false)}>Cancel</button>
            <button type="submit" className="thf-btn-primary" disabled={submitMutation.isPending}>Submit Request</button>
          </div>
        </form>
      </Modal>

      {/* Review Modal */}
      <Modal open={!!reviewTarget} onClose={() => setReviewTarget(null)} title="Review Correction Request" subtitle="Original evidence remains preserved; approved times update effective_* columns only.">
        {reviewTarget && (
          <div className="space-y-4">
            <div className="rounded-lg bg-slate-50 p-3 text-xs">
              <p><strong>Reason:</strong> {reviewTarget.reason}</p>
              <p className="mt-1"><strong>Proposed IN:</strong> {formatTime(reviewTarget.proposed_in_at)} | <strong>Proposed OUT:</strong> {formatTime(reviewTarget.proposed_out_at)}</p>
            </div>
            <div>
              <label className="thf-label">Decision Remarks (mandatory)</label>
              <textarea className="thf-input" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} required />
            </div>
            {err && <p className="text-xs font-medium text-red-600">{err}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="thf-btn-danger" disabled={!remarks.trim() || reviewMutation.isPending} onClick={() => reviewMutation.mutate("rejected")}>
                <X className="h-4 w-4" /> Reject
              </button>
              {isAdmin && (
                <button type="button" className="inline-flex items-center gap-1 rounded-lg bg-purple-700 px-4 py-2 text-sm font-medium text-white hover:bg-purple-800 disabled:opacity-50" disabled={!remarks.trim() || reviewMutation.isPending} onClick={() => reviewMutation.mutate("admin_override")}>
                  <ShieldAlert className="h-4 w-4" /> Admin Override
                </button>
              )}
              {reviewTarget.requested_by !== user?.id && (
                <button type="button" className="thf-btn-success" disabled={!remarks.trim() || reviewMutation.isPending} onClick={() => reviewMutation.mutate("approved")}>
                  <Check className="h-4 w-4" /> Approve
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
