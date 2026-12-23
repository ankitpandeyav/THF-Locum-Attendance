import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Upload } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { Modal } from "@/components/Modal";
import { StatusBadge } from "@/components/StatusBadge";
import type { LocationNode, Project } from "@/types/database";

export function LocationsPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole("super_admin", "admin");
  const qc = useQueryClient();
  const [typeFilter, setTypeFilter] = useState("all");
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LocationNode | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState({
    location_code: "",
    location_name: "",
    location_type: "village" as LocationNode["location_type"],
    parent_location_id: "",
    project_id: "",
  });

  const { data: locations = [], isLoading } = useQuery({
    queryKey: ["locations"],
    queryFn: async () => {
      const { data, error } = await supabase.from("locations").select("*").order("location_type").order("location_name");
      if (error) throw error;
      return (data ?? []) as LocationNode[];
    },
  });

  const { data: projects = [] } = useQuery({
    queryKey: ["projects"],
    queryFn: async () => {
      const { data } = await supabase.from("projects").select("*").order("project_name");
      return (data ?? []) as Project[];
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("locations").insert({
        location_code: form.location_code.trim().toUpperCase(),
        location_name: form.location_name.trim(),
        location_type: form.location_type,
        parent_location_id: form.parent_location_id || null,
        project_id: form.project_id || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["locations"] });
      setOpen(false);
      setErr(null);
      setMsg("Location added successfully.");
      setForm({ location_code: "", location_name: "", location_type: "village", parent_location_id: "", project_id: "" });
    },
    onError: (e: Error) => setErr(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.from("locations").delete().eq("id", id).select("id");
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error(
          "Delete blocked by database permissions (0 rows deleted). Run migration 0005 in Supabase SQL Editor and ensure you are signed in as Super Admin / Admin.",
        );
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["locations"] });
      setMsg(`Deleted location ${deleteTarget?.location_name ?? ""}.`);
      setDeleteTarget(null);
      setErr(null);
    },
    onError: (e: Error) =>
      setErr(
        e.message.includes("foreign key") || e.message.includes("violates")
          ? "Cannot delete this location because child locations or assignments depend on it."
          : e.message,
      ),
  });

  async function handleBulkImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { parseExcelRows } = await import("@/services/excelReports");
      const rows = await parseExcelRows(file);
      let ok = 0;
      for (const r of rows) {
        if (!r.location_code || !r.location_name || !r.location_type) continue;
        const { error } = await supabase.from("locations").insert({
          location_code: r.location_code.toUpperCase(),
          location_name: r.location_name,
          location_type: r.location_type.toLowerCase(),
        });
        if (!error) ok += 1;
      }
      qc.invalidateQueries({ queryKey: ["locations"] });
      setMsg(`Imported ${ok} of ${rows.length} locations (duplicates skipped).`);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : "Bulk import failed");
    }
    e.target.value = "";
  }

  const filtered = typeFilter === "all" ? locations : locations.filter((l) => l.location_type === typeFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Locations</h1>
          <p className="text-sm text-slate-500">State → District → Block → Village hierarchy (GPS coordinates are auto-captured during Locum attendance)</p>
        </div>
        {isAdmin && (
          <div className="flex gap-2">
            <label className="thf-btn-secondary cursor-pointer">
              <Upload className="h-4 w-4" />
              Import Excel
              <input type="file" accept=".xlsx" className="hidden" onChange={handleBulkImport} />
            </label>
            <button type="button" className="thf-btn-primary" onClick={() => { setOpen(true); setErr(null); }}>
              <Plus className="h-4 w-4" />
              Add Location
            </button>
          </div>
        )}
      </div>

      {msg && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">{msg}</div>}
      {err && !open && !deleteTarget && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700">{err}</div>}

      <div className="flex flex-wrap gap-2">
        {["all", "state", "district", "block", "village"].map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTypeFilter(t)}
            className={typeFilter === t ? "thf-btn-primary py-1.5 text-xs" : "thf-btn-secondary py-1.5 text-xs"}
          >
            {t.toUpperCase()}
          </button>
        ))}
      </div>

      <div className="thf-card overflow-x-auto">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading locations…</div>
        ) : (
          <table className="w-full">
            <thead>
              <tr>
                <th className="thf-th">Code</th>
                <th className="thf-th">Name</th>
                <th className="thf-th">Type</th>
                <th className="thf-th">Parent</th>
                <th className="thf-th">Status</th>
                {isAdmin && <th className="thf-th">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.map((loc) => {
                const parent = locations.find((p) => p.id === loc.parent_location_id);
                return (
                  <tr key={loc.id} className="hover:bg-slate-50">
                    <td className="thf-td font-mono text-xs font-semibold text-thf-blue">{loc.location_code}</td>
                    <td className="thf-td font-medium text-slate-900">{loc.location_name}</td>
                    <td className="thf-td capitalize">{loc.location_type}</td>
                    <td className="thf-td text-xs">{parent?.location_name ?? "—"}</td>
                    <td className="thf-td"><StatusBadge status={loc.is_active ? "active" : "inactive"} /></td>
                    {isAdmin && (
                      <td className="thf-td">
                        <button
                          type="button"
                          title="Delete location"
                          onClick={() => { setDeleteTarget(loc); setErr(null); }}
                          className="rounded-md border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Add Location" subtitle="No latitude/longitude required — GPS is auto-captured when staff mark attendance.">
        <form onSubmit={(e) => { e.preventDefault(); setErr(null); createMutation.mutate(); }} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="thf-label">Location Code</label>
              <input className="thf-input" placeholder="UP-V0101" value={form.location_code} onChange={(e) => setForm({ ...form, location_code: e.target.value })} required />
            </div>
            <div>
              <label className="thf-label">Type</label>
              <select className="thf-input" value={form.location_type} onChange={(e) => setForm({ ...form, location_type: e.target.value as LocationNode["location_type"] })}>
                <option value="state">State</option>
                <option value="district">District</option>
                <option value="block">Block</option>
                <option value="village">Village</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="thf-label">Location Name</label>
              <input className="thf-input" value={form.location_name} onChange={(e) => setForm({ ...form, location_name: e.target.value })} required />
            </div>
            <div>
              <label className="thf-label">Parent Location</label>
              <select className="thf-input" value={form.parent_location_id} onChange={(e) => setForm({ ...form, parent_location_id: e.target.value })}>
                <option value="">None (top-level)</option>
                {locations.map((l) => <option key={l.id} value={l.id}>{l.location_name} ({l.location_type})</option>)}
              </select>
            </div>
            <div>
              <label className="thf-label">Project</label>
              <select className="thf-input" value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })}>
                <option value="">Shared</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.project_name}</option>)}
              </select>
            </div>
          </div>
          {err && <p className="text-xs font-medium text-red-600">{err}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="thf-btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="thf-btn-primary" disabled={createMutation.isPending}>Save Location</button>
          </div>
        </form>
      </Modal>

      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)} title={`Delete Location — ${deleteTarget?.location_code}`}>
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Are you sure you want to permanently delete <strong>{deleteTarget?.location_name}</strong>?
          </p>
          {err && <p className="rounded-lg border border-red-200 bg-red-50 p-2 text-xs font-medium text-red-700">{err}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="thf-btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
            <button type="button" className="thf-btn-danger" disabled={deleteMutation.isPending} onClick={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}>
              {deleteMutation.isPending ? "Deleting…" : "Delete Location"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
