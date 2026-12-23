import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { Modal } from "@/components/Modal";
import { StatusBadge } from "@/components/StatusBadge";
import type { LocationNode, MmuVehicle, Project } from "@/types/database";

export function VehiclesPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole("super_admin", "admin");
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MmuVehicle | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState({
    vehicle_code: "",
    registration_number: "",
    project_id: "",
    district_id: "",
    status: "active",
  });

  const { data: vehicles = [], isLoading } = useQuery({
    queryKey: ["mmu-vehicles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("mmu_vehicles").select("*").order("vehicle_code");
      if (error) throw error;
      return (data ?? []) as MmuVehicle[];
    },
  });

  const { data: projects = [] } = useQuery({
    queryKey: ["projects"],
    queryFn: async () => (await supabase.from("projects").select("*").order("project_name")).data as Project[] ?? [],
  });

  const { data: districts = [] } = useQuery({
    queryKey: ["locations-districts"],
    queryFn: async () => (await supabase.from("locations").select("*").eq("location_type", "district").order("location_name")).data as LocationNode[] ?? [],
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("mmu_vehicles").insert({
        vehicle_code: form.vehicle_code.trim().toUpperCase(),
        registration_number: form.registration_number.trim().toUpperCase(),
        project_id: form.project_id || null,
        district_id: form.district_id || null,
        status: form.status,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mmu-vehicles"] });
      setOpen(false);
      setErr(null);
      setMsg("MMU Vehicle added successfully.");
      setForm({ vehicle_code: "", registration_number: "", project_id: "", district_id: "", status: "active" });
    },
    onError: (e: Error) => setErr(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from("mmu_vehicles").delete().eq("id", id).select("id");
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error(
          "Delete blocked by database permissions (0 rows deleted). Run migration 0005 in Supabase SQL Editor and ensure you are signed in as Super Admin / Admin.",
        );
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["mmu-vehicles"] });
      setMsg(`Deleted vehicle ${deleteTarget?.registration_number ?? ""}.`);
      setDeleteTarget(null);
      setErr(null);
    },
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">MMU Vehicles</h1>
          <p className="text-sm text-slate-500">Flexible Mobile Medical Unit fleet — dynamically linked per daily assignment</p>
        </div>
        {isAdmin && (
          <button type="button" className="thf-btn-primary" onClick={() => { setOpen(true); setErr(null); }}>
            <Plus className="h-4 w-4" />
            Add Vehicle
          </button>
        )}
      </div>

      {msg && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">{msg}</div>}
      {err && !open && !deleteTarget && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700">{err}</div>}

      <div className="thf-card overflow-x-auto">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading vehicles…</div>
        ) : (
          <table className="w-full">
            <thead>
              <tr>
                <th className="thf-th">Vehicle Code</th>
                <th className="thf-th">Registration Number</th>
                <th className="thf-th">Project</th>
                <th className="thf-th">District</th>
                <th className="thf-th">Status</th>
                {isAdmin && <th className="thf-th">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {vehicles.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50">
                  <td className="thf-td font-mono text-xs font-semibold text-thf-blue">{v.vehicle_code}</td>
                  <td className="thf-td font-medium text-slate-900">{v.registration_number}</td>
                  <td className="thf-td">{projects.find((p) => p.id === v.project_id)?.project_name ?? "—"}</td>
                  <td className="thf-td">{districts.find((d) => d.id === v.district_id)?.location_name ?? "—"}</td>
                  <td className="thf-td"><StatusBadge status={v.status} /></td>
                  {isAdmin && (
                    <td className="thf-td">
                      <button
                        type="button"
                        title="Delete vehicle"
                        onClick={() => { setDeleteTarget(v); setErr(null); }}
                        className="rounded-md border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Add MMU Vehicle">
        <form onSubmit={(e) => { e.preventDefault(); setErr(null); createMutation.mutate(); }} className="space-y-4">
          <div>
            <label className="thf-label">Vehicle Code</label>
            <input className="thf-input" placeholder="MMU-001" value={form.vehicle_code} onChange={(e) => setForm({ ...form, vehicle_code: e.target.value })} required />
          </div>
          <div>
            <label className="thf-label">Registration Number</label>
            <input className="thf-input" placeholder="UP40-MMU-001" value={form.registration_number} onChange={(e) => setForm({ ...form, registration_number: e.target.value })} required />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
          {err && <p className="text-xs font-medium text-red-600">{err}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="thf-btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="thf-btn-primary" disabled={createMutation.isPending}>Save Vehicle</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title={`Delete Vehicle — ${deleteTarget?.registration_number}`}>
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Are you sure you want to permanently delete <strong>{deleteTarget?.registration_number}</strong>?
          </p>
          {err && <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs font-medium text-red-700">{err}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="thf-btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
            <button type="button" className="thf-btn-danger" disabled={deleteMutation.isPending} onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}>
              {deleteMutation.isPending ? "Deleting…" : "Delete Vehicle"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
