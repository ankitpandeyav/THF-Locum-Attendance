import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { Modal } from "@/components/Modal";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState } from "@/components/EmptyState";
import { formatDate } from "@/utils/format";
import type { LocationNode, Project, StaffProfile } from "@/types/database";

export function ProjectsPage() {
  const { hasRole, user } = useAuth();
  const isAdmin = hasRole("super_admin", "admin");
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    project_code: "",
    project_name: "",
    description: "",
    district_id: "",
    project_manager_user_id: "",
    status: "active",
  });

  const { data: projects = [], isLoading } = useQuery({
    queryKey: ["projects"],
    queryFn: async () => {
      const { data, error } = await supabase.from("projects").select("*").order("created_at", { ascending: false });
      if (error) throw error;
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

  const { data: managers = [] } = useQuery({
    queryKey: ["staff-pms"],
    queryFn: async () => {
      const { data } = await supabase.from("staff").select("*").eq("account_status", "active").order("full_name");
      return (data ?? []) as StaffProfile[];
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("projects").insert({
        project_code: form.project_code.trim().toUpperCase(),
        project_name: form.project_name.trim(),
        description: form.description.trim() || null,
        district_id: form.district_id || null,
        project_manager_user_id: form.project_manager_user_id || null,
        status: form.status,
        created_by: user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      setOpen(false);
      setForm({ project_code: "", project_name: "", description: "", district_id: "", project_manager_user_id: "", status: "active" });
      setFormError(null);
    },
    onError: (err: Error) => setFormError(err.message),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Projects</h1>
          <p className="text-sm text-slate-500">Manage THF projects, assigned districts, and Project Managers</p>
        </div>
        {isAdmin && (
          <button type="button" className="thf-btn-primary" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" />
            New Project
          </button>
        )}
      </div>

      <div className="thf-card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading projects…</div>
        ) : projects.length === 0 ? (
          <EmptyState title="No projects found" description="Create your first project to begin assigning staff and MMU vehicles." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="thf-th">Code</th>
                  <th className="thf-th">Project Name</th>
                  <th className="thf-th">District</th>
                  <th className="thf-th">Status</th>
                  <th className="thf-th">Created</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p) => {
                  const dist = districts.find((d) => d.id === p.district_id);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="thf-td font-mono text-xs font-semibold text-thf-blue">{p.project_code}</td>
                      <td className="thf-td font-medium text-slate-900">{p.project_name}</td>
                      <td className="thf-td">{dist?.location_name ?? "—"}</td>
                      <td className="thf-td"><StatusBadge status={p.status} /></td>
                      <td className="thf-td">{formatDate(p.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Create Project">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setFormError(null);
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="thf-label">Project Code</label>
            <input className="thf-input" placeholder="THF-PRJ-01" value={form.project_code} onChange={(e) => setForm({ ...form, project_code: e.target.value })} required />
          </div>
          <div>
            <label className="thf-label">Project Name</label>
            <input className="thf-input" placeholder="MMU Primary Healthcare" value={form.project_name} onChange={(e) => setForm({ ...form, project_name: e.target.value })} required />
          </div>
          <div>
            <label className="thf-label">Description</label>
            <textarea className="thf-input" rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="thf-label">District</label>
              <select className="thf-input" value={form.district_id} onChange={(e) => setForm({ ...form, district_id: e.target.value })}>
                <option value="">Select district</option>
                {districts.map((d) => <option key={d.id} value={d.id}>{d.location_name}</option>)}
              </select>
            </div>
            <div>
              <label className="thf-label">Project Manager</label>
              <select className="thf-input" value={form.project_manager_user_id} onChange={(e) => setForm({ ...form, project_manager_user_id: e.target.value })}>
                <option value="">Assign later</option>
                {managers.filter((m) => m.user_id).map((m) => (
                  <option key={m.id} value={m.user_id!}>{m.full_name} ({m.locum_id})</option>
                ))}
              </select>
            </div>
          </div>
          {formError && <p className="text-xs font-medium text-red-600">{formError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="thf-btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="thf-btn-primary" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? "Saving…" : "Create Project"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
