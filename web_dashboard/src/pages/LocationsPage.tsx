import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Upload } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Modal } from "@/components/Modal";
import { StatusBadge } from "@/components/StatusBadge";
import { parseExcelRows } from "@/services/excelReports";
import type { LocationNode, Project } from "@/types/database";

export function LocationsPage() {
  const qc = useQueryClient();
  const [typeFilter, setTypeFilter] = useState("all");
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState({
    location_code: "",
    location_name: "",
    location_type: "village" as LocationNode["location_type"],
    parent_location_id: "",
    project_id: "",
    latitude: "",
    longitude: "",
    geofence_radius_m: "200",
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
        latitude: form.latitude ? Number(form.latitude) : null,
        longitude: form.longitude ? Number(form.longitude) : null,
        geofence_radius_m: Number(form.geofence_radius_m) || 200,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["locations"] });
      setOpen(false);
      setErr(null);
      setMsg("Location added successfully.");
      setForm({ location_code: "", location_name: "", location_type: "village", parent_location_id: "", project_id: "", latitude: "", longitude: "", geofence_radius_m: "200" });
    },
    onError: (e: Error) => setErr(e.message),
  });

  async function handleBulkImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await parseExcelRows(file);
      let ok = 0;
      for (const r of rows) {
        if (!r.location_code || !r.location_name || !r.location_type) continue;
        const { error } = await supabase.from("locations").insert({
          location_code: r.location_code.toUpperCase(),
          location_name: r.location_name,
          location_type: r.location_type.toLowerCase(),
          latitude: r.latitude ? Number(r.latitude) : null,
          longitude: r.longitude ? Number(r.longitude) : null,
          geofence_radius_m: r.geofence_radius_m ? Number(r.geofence_radius_m) : 200,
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
          <h1 className="text-2xl font-bold text-slate-900">Locations & Geofences</h1>
          <p className="text-sm text-slate-500">State → District → Block → Village hierarchy (default 200 m radius)</p>
        </div>
        <div className="flex gap-2">
          <label className="thf-btn-secondary cursor-pointer">
            <Upload className="h-4 w-4" />
            Import Excel
            <input type="file" accept=".xlsx" className="hidden" onChange={handleBulkImport} />
          </label>
          <button type="button" className="thf-btn-primary" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" />
            Add Location
          </button>
        </div>
      </div>

      {msg && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">{msg}</div>}
      {err && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700">{err}</div>}

      <div className="flex gap-2">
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
                <th className="thf-th">Coordinates</th>
                <th className="thf-th">Radius (m)</th>
                <th className="thf-th">Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((loc) => (
                <tr key={loc.id} className="hover:bg-slate-50">
                  <td className="thf-td font-mono text-xs font-semibold text-thf-blue">{loc.location_code}</td>
                  <td className="thf-td font-medium text-slate-900">{loc.location_name}</td>
                  <td className="thf-td capitalize">{loc.location_type}</td>
                  <td className="thf-td font-mono text-xs">
                    {loc.latitude != null && loc.longitude != null ? `${loc.latitude}, ${loc.longitude}` : "—"}
                  </td>
                  <td className="thf-td">{loc.geofence_radius_m} m</td>
                  <td className="thf-td"><StatusBadge status={loc.is_active ? "active" : "inactive"} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Add Location">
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
            <div>
              <label className="thf-label">Latitude</label>
              <input type="number" step="0.0000001" className="thf-input" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} />
            </div>
            <div>
              <label className="thf-label">Longitude</label>
              <input type="number" step="0.0000001" className="thf-input" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} />
            </div>
            <div>
              <label className="thf-label">Geofence Radius (m)</label>
              <input type="number" min={25} max={5000} className="thf-input" value={form.geofence_radius_m} onChange={(e) => setForm({ ...form, geofence_radius_m: e.target.value })} />
            </div>
          </div>
          {err && <p className="text-xs font-medium text-red-600">{err}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="thf-btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="thf-btn-primary" disabled={createMutation.isPending}>Save Location</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
