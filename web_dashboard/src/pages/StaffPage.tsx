import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Plus, Search, Smartphone, Trash2, Upload } from "lucide-react";
import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { Modal } from "@/components/Modal";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState } from "@/components/EmptyState";
import type { LocationNode, Project, StaffProfile } from "@/types/database";

export function StaffPage() {
  const { hasRole, session } = useAuth();
  const isAdmin = hasRole("super_admin", "admin");
  const isSuperAdmin = hasRole("super_admin");
  const qc = useQueryClient();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [openCreate, setOpenCreate] = useState(false);
  const [resetTarget, setResetTarget] = useState<StaffProfile | null>(null);
  const [deviceTarget, setDeviceTarget] = useState<StaffProfile | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StaffProfile | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [tempPwd, setTempPwd] = useState("");
  const [reason, setReason] = useState("");

  const [form, setForm] = useState({
    full_name: "",
    email: "",
    mobile_number: "",
    designation: "Locum Staff",
    programme: "MMU",
    role: "locum_staff",
    project_id: "",
    district_id: "",
    temporary_password: "",
  });

  const { data: staff = [], isLoading } = useQuery({
    queryKey: ["staff"],
    queryFn: async () => {
      const { data, error } = await supabase.from("staff").select("*").order("locum_id");
      if (error) throw error;
      return (data ?? []) as StaffProfile[];
    },
  });

  const { data: projects = [] } = useQuery({
    queryKey: ["projects"],
    queryFn: async () => {
      const { data } = await supabase.from("projects").select("*").order("project_name");
      return (data ?? []) as Project[];
    },
  });

  const { data: districts = [] } = useQuery({
    queryKey: ["locations-districts"],
    queryFn: async () => {
      const { data } = await supabase.from("locations").select("*").eq("location_type", "district").order("location_name");
      return (data ?? []) as LocationNode[];
    },
  });

  const filtered = staff.filter((s) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      s.full_name.toLowerCase().includes(q) ||
      s.locum_id.toLowerCase().includes(q) ||
      (s.email ?? "").toLowerCase().includes(q);
    const matchesStatus = statusFilter === "all" || s.account_status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const provisionMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/admin-provision-user`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
          apikey: SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({
          ...form,
          project_id: form.project_id || null,
          district_id: form.district_id || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? "Failed to provision staff account");
      return json;
    },
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["staff"] });
      setOpenCreate(false);
      setActionMsg(`Provisioned ${data?.staff?.locum_id ?? "new user"} successfully.`);
      setActionErr(null);
      setForm({ full_name: "", email: "", mobile_number: "", designation: "Locum Staff", programme: "MMU", role: "locum_staff", project_id: "", district_id: "", temporary_password: "" });
    },
    onError: (err: Error) => setActionErr(err.message),
  });

  const toggleStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const { error } = await supabase.from("staff").update({ account_status: status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["staff"] }),
    onError: (err: Error) => setActionErr(err.message),
  });

  const resetPasswordMutation = useMutation({
    mutationFn: async () => {
      if (!resetTarget) return;
      const res = await fetch(`${SUPABASE_URL}/functions/v1/admin-reset-password`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
          apikey: SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({
          staff_id: resetTarget.id,
          temporary_password: tempPwd,
          reason: reason || "Admin credential reset",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error ?? "Failed to reset password");
    },
    onSuccess: () => {
      setActionMsg(`Temporary password updated for ${resetTarget?.locum_id}.`);
      setResetTarget(null);
      setTempPwd("");
      setReason("");
    },
    onError: (err: Error) => setActionErr(err.message),
  });

  const replaceDeviceMutation = useMutation({
    mutationFn: async () => {
      if (!deviceTarget) return;
      const { error } = await supabase.rpc("replace_staff_device", {
        p_staff_id: deviceTarget.id,
        p_reason: reason,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setActionMsg(`Registered device revoked for ${deviceTarget?.locum_id}. Next login will register their replacement device.`);
      setDeviceTarget(null);
      setReason("");
    },
    onError: (err: Error) => setActionErr(err.message),
  });

  const deleteStaffMutation = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from("staff").delete().eq("id", id).select("id");
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error(
          "Delete blocked by database permissions (0 rows deleted). Run migration 0005 in Supabase SQL Editor and ensure you are signed in as Super Admin / Admin.",
        );
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["staff"] });
      setActionMsg(`Deleted staff record ${deleteTarget?.locum_id ?? ""}.`);
      setDeleteTarget(null);
      setActionErr(null);
    },
    onError: (err: Error) =>
      setActionErr(
        err.message.includes("foreign key") || err.message.includes("violates")
          ? "Cannot delete this staff member because historical assignments or attendance exist. Deactivate them instead."
          : err.message,
      ),
  });

  async function handleBulkImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { parseExcelRows } = await import("@/services/excelReports");
      const rows = await parseExcelRows(file);
      let imported = 0;
      for (const r of rows) {
        if (!r.full_name || !r.email || !r.temporary_password) continue;
        const res = await fetch(`${SUPABASE_URL}/functions/v1/admin-provision-user`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session?.access_token}`,
            apikey: SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({
            full_name: r.full_name,
            email: r.email,
            mobile_number: r.mobile_number || null,
            designation: r.designation || "Locum Staff",
            programme: r.programme || "MMU",
            role: r.role || "locum_staff",
            temporary_password: r.temporary_password,
          }),
        });
        if (res.ok) imported += 1;
      }
      qc.invalidateQueries({ queryKey: ["staff"] });
      setActionMsg(`Bulk import complete: ${imported} of ${rows.length} staff accounts created.`);
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Excel import failed");
    }
    e.target.value = "";
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Staff & User Management</h1>
          <p className="text-sm text-slate-500">Manage Locum Staff (auto THF-LC-XXXX), Coordinators, Managers, and Devices</p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            <label className="thf-btn-secondary cursor-pointer">
              <Upload className="h-4 w-4" />
              Import Excel
              <input type="file" accept=".xlsx" className="hidden" onChange={handleBulkImport} />
            </label>
            <button type="button" className="thf-btn-primary" onClick={() => setOpenCreate(true)}>
              <Plus className="h-4 w-4" />
              Add User / Locum
            </button>
          </div>
        )}
      </div>

      {actionMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {actionMsg}
        </div>
      )}
      {actionErr && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          {actionErr}
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input className="thf-input pl-9" placeholder="Search by Locum ID, name, or email…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="thf-input w-44" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="suspended">Suspended</option>
        </select>
      </div>

      <div className="thf-card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading staff…</div>
        ) : filtered.length === 0 ? (
          <EmptyState title="No matching staff records" description="Adjust your search or add a new staff member." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="thf-th">Locum ID</th>
                  <th className="thf-th">Full Name</th>
                  <th className="thf-th">Designation</th>
                  <th className="thf-th">Mobile</th>
                  <th className="thf-th">Project</th>
                  <th className="thf-th">Status</th>
                  {isAdmin && <th className="thf-th">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => {
                  const proj = projects.find((p) => p.id === s.project_id);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="thf-td font-mono text-xs font-semibold text-thf-blue">{s.locum_id}</td>
                      <td className="thf-td font-medium text-slate-900">{s.full_name}</td>
                      <td className="thf-td">{s.designation}</td>
                      <td className="thf-td">{s.mobile_number ?? "—"}</td>
                      <td className="thf-td">{proj?.project_name ?? "—"}</td>
                      <td className="thf-td"><StatusBadge status={s.account_status} /></td>
                      {isAdmin && (
                        <td className="thf-td">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              title="Reset password"
                              onClick={() => { setResetTarget(s); setActionErr(null); }}
                              className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Reset registered device"
                              onClick={() => { setDeviceTarget(s); setActionErr(null); }}
                              className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                            >
                              <Smartphone className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              className="text-xs font-semibold text-thf-blue hover:underline"
                              onClick={() =>
                                toggleStatusMutation.mutate({
                                  id: s.id,
                                  status: s.account_status === "active" ? "inactive" : "active",
                                })
                              }
                            >
                              {s.account_status === "active" ? "Deactivate" : "Activate"}
                            </button>
                            <button
                              type="button"
                              title="Delete staff"
                              onClick={() => { setDeleteTarget(s); setActionErr(null); }}
                              className="rounded-md border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create User Modal */}
      <Modal open={openCreate} onClose={() => setOpenCreate(false)} title="Provision Staff / User Account" subtitle="Locum ID (THF-LC-XXXX) is generated automatically by PostgreSQL.">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setActionErr(null);
            provisionMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="thf-label">Full Name</label>
              <input className="thf-input" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
            </div>
            <div>
              <label className="thf-label">Role</label>
              <select className="thf-input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                <option value="locum_staff">Locum Staff</option>
                <option value="project_coordinator">Project Coordinator</option>
                <option value="project_manager">Project Manager</option>
                {isSuperAdmin && <option value="admin">Admin</option>}
                {isSuperAdmin && <option value="super_admin">Super Admin</option>}
              </select>
            </div>
            <div>
              <label className="thf-label">Email</label>
              <input type="email" className="thf-input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </div>
            <div>
              <label className="thf-label">Mobile Number</label>
              <input className="thf-input" value={form.mobile_number} onChange={(e) => setForm({ ...form, mobile_number: e.target.value })} />
            </div>
            <div>
              <label className="thf-label">Designation</label>
              <input className="thf-input" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
            </div>
            <div>
              <label className="thf-label">Temporary Password</label>
              <input type="password" minLength={8} className="thf-input" value={form.temporary_password} onChange={(e) => setForm({ ...form, temporary_password: e.target.value })} required />
            </div>
            <div>
              <label className="thf-label">Project</label>
              <select className="thf-input" value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })}>
                <option value="">Select project</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.project_name}</option>)}
              </select>
            </div>
            <div>
              <label className="thf-label">District</label>
              <select className="thf-input" value={form.district_id} onChange={(e) => setForm({ ...form, district_id: e.target.value })}>
                <option value="">Select district</option>
                {districts.map((d) => <option key={d.id} value={d.id}>{d.location_name}</option>)}
              </select>
            </div>
          </div>
          {actionErr && <p className="text-xs font-medium text-red-600">{actionErr}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="thf-btn-secondary" onClick={() => setOpenCreate(false)}>Cancel</button>
            <button type="submit" className="thf-btn-primary" disabled={provisionMutation.isPending}>
              {provisionMutation.isPending ? "Provisioning…" : "Create Account"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal open={!!resetTarget} onClose={() => setResetTarget(null)} title={`Reset Password — ${resetTarget?.locum_id}`}>
        <form onSubmit={(e) => { e.preventDefault(); resetPasswordMutation.mutate(); }} className="space-y-4">
          <div>
            <label className="thf-label">New Temporary Password (min 8 chars)</label>
            <input type="password" minLength={8} className="thf-input" value={tempPwd} onChange={(e) => setTempPwd(e.target.value)} required />
          </div>
          <div>
            <label className="thf-label">Reason</label>
            <input className="thf-input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Staff forgot credentials" required />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="thf-btn-secondary" onClick={() => setResetTarget(null)}>Cancel</button>
            <button type="submit" className="thf-btn-primary" disabled={resetPasswordMutation.isPending}>Reset Password</button>
          </div>
        </form>
      </Modal>

      {/* Device Replacement Modal */}
      <Modal open={!!deviceTarget} onClose={() => setDeviceTarget(null)} title={`Replace Device — ${deviceTarget?.locum_id}`} subtitle="Revokes the currently bound device while preserving audit history.">
        <form onSubmit={(e) => { e.preventDefault(); replaceDeviceMutation.mutate(); }} className="space-y-4">
          <div>
            <label className="thf-label">Authorization Reason</label>
            <textarea className="thf-input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Verified identity; old phone damaged/lost." required />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="thf-btn-secondary" onClick={() => setDeviceTarget(null)}>Cancel</button>
            <button type="submit" className="thf-btn-danger" disabled={replaceDeviceMutation.isPending}>Revoke & Allow Re-registration</button>
          </div>
        </form>
      </Modal>

      {/* Delete Staff Modal */}
      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title={`Delete Staff — ${deleteTarget?.locum_id}`}>
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Are you sure you want to permanently delete <strong>{deleteTarget?.full_name}</strong>? Staff with historical attendance cannot be deleted (deactivate instead).
          </p>
          {actionErr && <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs font-medium text-red-700">{actionErr}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="thf-btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
            <button type="button" className="thf-btn-danger" disabled={deleteStaffMutation.isPending} onClick={() => deleteTarget && deleteStaffMutation.mutate(deleteTarget.id)}>
              {deleteStaffMutation.isPending ? "Deleting…" : "Delete Staff"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
