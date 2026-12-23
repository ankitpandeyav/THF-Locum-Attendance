import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { Modal } from "@/components/Modal";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState } from "@/components/EmptyState";
import { formatDate, formatTime } from "@/utils/format";
import type { DutyAssignment, LocationNode, MmuVehicle, Project, StaffProfile } from "@/types/database";

export function AssignmentsPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState({
    staff_id: "",
    project_id: "",
    assignment_date: new Date().toISOString().slice(0, 10),
    mmu_vehicle_id: "",
    district_id: "",
    block_id: "",
    village_id: "",
    expected_in_time: "09:00",
    expected_out_time: "17:00",
    status: "published" as DutyAssignment["status"],
    remarks: "",
  });

  const { data: assignments = [], isLoading } = useQuery({
    queryKey: ["assignments"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("duty_assignments")
        .select("*")
        .order("assignment_date", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as DutyAssignment[];
    },
  });

  const { data: staff = [] } = useQuery({
    queryKey: ["staff-active"],
    queryFn: async () => (await supabase.from("staff").select("*").eq("account_status", "active").order("locum_id")).data as StaffProfile[] ?? [],
  });

  const { data: projects = [] } = useQuery({
    queryKey: ["projects"],
    queryFn: async () => (await supabase.from("projects").select("*").order("project_name")).data as Project[] ?? [],
  });

  const { data: vehicles = [] } = useQuery({
    queryKey: ["mmu-vehicles"],
    queryFn: async () => (await supabase.from("mmu_vehicles").select("*").eq("status", "active").order("vehicle_code")).data as MmuVehicle[] ?? [],
  });

  const { data: locations = [] } = useQuery({
    queryKey: ["locations"],
    queryFn: async () => (await supabase.from("locations").select("*").eq("is_active", true).order("location_name")).data as LocationNode[] ?? [],
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const selectedStaff = staff.find((s) => s.id === form.staff_id);
      const selectedProject = projects.find((p) => p.id === (form.project_id || selectedStaff?.project_id));
      const { error } = await supabase.from("duty_assignments").insert({
        staff_id: form.staff_id,
        project_id: form.project_id || selectedStaff?.project_id,
        assignment_date: form.assignment_date,
        mmu_vehicle_id: form.mmu_vehicle_id || null,
        district_id: form.district_id || null,
        block_id: form.block_id || null,
        village_id: form.village_id || null,
        expected_in_time: `${form.expected_in_time}:00`,
        expected_out_time: `${form.expected_out_time}:00`,
        assigned_by: user?.id ?? null,
        assigned_pm_user_id: selectedStaff?.assigned_pm_user_id ?? selectedProject?.project_manager_user_id ?? null,
        assigned_pc_user_id: selectedStaff?.assigned_pc_user_id ?? user?.id ?? null,
        status: form.status,
        remarks: form.remarks.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["assignments"] });
      setOpen(false);
      setErr(null);
      setMsg("Duty assignment published directly and locum notified.");
    },
    onError: (e: Error) => setErr(e.message),
  });

  const cancelMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("duty_assignments")
        .update({ status: "cancelled", cancelled_by: user?.id ?? null, cancelled_at: new Date().toISOString(), cancelled_reason: "Cancelled via dashboard" })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["assignments"] }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Assignment Management</h1>
          <p className="text-sm text-slate-500">PMs and Coordinators publish date-wise assignments directly with overlap checks</p>
        </div>
        <button type="button" className="thf-btn-primary" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          Create Assignment
        </button>
      </div>

      {msg && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">{msg}</div>}

      <div className="thf-card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading assignments…</div>
        ) : assignments.length === 0 ? (
          <EmptyState title="No assignments created yet" description="Publish daily assignments for locum staff so they can mark attendance." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="thf-th">Date</th>
                  <th className="thf-th">Locum</th>
                  <th className="thf-th">Project</th>
                  <th className="thf-th">Village</th>
                  <th className="thf-th">MMU Vehicle</th>
                  <th className="thf-th">Shift</th>
                  <th className="thf-th">Status</th>
                  <th className="thf-th">Action</th>
                </tr>
              </thead>
              <tbody>
                {assignments.map((a) => {
                  const s = staff.find((st) => st.id === a.staff_id);
                  const p = projects.find((pr) => pr.id === a.project_id);
                  const v = vehicles.find((vh) => vh.id === a.mmu_vehicle_id);
                  const vil = locations.find((l) => l.id === a.village_id);
                  return (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="thf-td">{formatDate(a.assignment_date)}</td>
                      <td className="thf-td">
                        <span className="font-mono text-xs font-semibold text-thf-blue">{s?.locum_id ?? "—"}</span>
                        <span className="ml-2 text-slate-700">{s?.full_name ?? ""}</span>
                      </td>
                      <td className="thf-td">{p?.project_name ?? "—"}</td>
                      <td className="thf-td">{vil?.location_name ?? "—"}</td>
                      <td className="thf-td font-mono text-xs">{v?.registration_number ?? "—"}</td>
                      <td className="thf-td">{formatTime(a.expected_in_time)} – {formatTime(a.expected_out_time)}</td>
                      <td className="thf-td"><StatusBadge status={a.status} /></td>
                      <td className="thf-td">
                        {a.status === "published" || a.status === "draft" ? (
                          <button type="button" onClick={() => cancelMutation.mutate(a.id)} className="text-xs font-semibold text-red-600 hover:underline">
                            Cancel
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Create & Publish Duty Assignment">
        <form onSubmit={(e) => { e.preventDefault(); setErr(null); createMutation.mutate(); }} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="thf-label">Locum Staff</label>
              <select className="thf-input" value={form.staff_id} onChange={(e) => setForm({ ...form, staff_id: e.target.value })} required>
                <option value="">Select locum</option>
                {staff.map((s) => <option key={s.id} value={s.id}>{s.locum_id} — {s.full_name}</option>)}
              </select>
            </div>
            <div>
              <label className="thf-label">Project</label>
              <select className="thf-input" value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })} required>
                <option value="">Select project</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.project_name}</option>)}
              </select>
            </div>
            <div>
              <label className="thf-label">Assignment Date</label>
              <input type="date" className="thf-input" value={form.assignment_date} onChange={(e) => setForm({ ...form, assignment_date: e.target.value })} required />
            </div>
            <div>
              <label className="thf-label">MMU Vehicle</label>
              <select className="thf-input" value={form.mmu_vehicle_id} onChange={(e) => setForm({ ...form, mmu_vehicle_id: e.target.value })}>
                <option value="">Select vehicle</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.registration_number}</option>)}
              </select>
            </div>
            <div>
              <label className="thf-label">District</label>
              <select className="thf-input" value={form.district_id} onChange={(e) => setForm({ ...form, district_id: e.target.value })}>
                <option value="">Select district</option>
                {locations.filter((l) => l.location_type === "district").map((l) => <option key={l.id} value={l.id}>{l.location_name}</option>)}
              </select>
            </div>
            <div>
              <label className="thf-label">Block</label>
              <select className="thf-input" value={form.block_id} onChange={(e) => setForm({ ...form, block_id: e.target.value })}>
                <option value="">Select block</option>
                {locations.filter((l) => l.location_type === "block").map((l) => <option key={l.id} value={l.id}>{l.location_name}</option>)}
              </select>
            </div>
            <div>
              <label className="thf-label">Village (Geofence Target)</label>
              <select className="thf-input" value={form.village_id} onChange={(e) => setForm({ ...form, village_id: e.target.value })}>
                <option value="">Select village</option>
                {locations.filter((l) => l.location_type === "village").map((l) => <option key={l.id} value={l.id}>{l.location_name}</option>)}
              </select>
            </div>
            <div>
              <label className="thf-label">Status</label>
              <select className="thf-input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as DutyAssignment["status"] })}>
                <option value="published">Published (Immediate)</option>
                <option value="draft">Draft</option>
              </select>
            </div>
            <div>
              <label className="thf-label">Expected IN Time</label>
              <input type="time" className="thf-input" value={form.expected_in_time} onChange={(e) => setForm({ ...form, expected_in_time: e.target.value })} required />
            </div>
            <div>
              <label className="thf-label">Expected OUT Time</label>
              <input type="time" className="thf-input" value={form.expected_out_time} onChange={(e) => setForm({ ...form, expected_out_time: e.target.value })} required />
            </div>
          </div>
          <div>
            <label className="thf-label">Remarks</label>
            <input className="thf-input" value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
          </div>
          {err && <p className="text-xs font-medium text-red-600">{err}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="thf-btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="thf-btn-primary" disabled={createMutation.isPending}>Publish Assignment</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
