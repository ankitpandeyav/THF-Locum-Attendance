import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { monthName } from "@/utils/format";
import type {
  AttendanceCorrection,
  AttendanceReportRow,
  Project,
  StaffProfile,
} from "@/types/database";

export function ReportsPage() {
  const { user } = useAuth();
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [projectId, setProjectId] = useState("");
  const [staffId, setStaffId] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [exporting, setExporting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const { data: projects = [] } = useQuery({
    queryKey: ["projects"],
    queryFn: async () => (await supabase.from("projects").select("*").order("project_name")).data as Project[] ?? [],
  });

  const { data: staffList = [] } = useQuery({
    queryKey: ["staff"],
    queryFn: async () => (await supabase.from("staff").select("*").order("locum_id")).data as StaffProfile[] ?? [],
  });

  async function fetchPeriodData() {
    const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
    const endDay = new Date(year, month, 0).getDate();
    const endDate = `${year}-${String(month).padStart(2, "0")}-${String(endDay).padStart(2, "0")}`;

    let attQuery = supabase
      .from("v_attendance_report")
      .select("*")
      .gte("attendance_date", startDate)
      .lte("attendance_date", endDate)
      .order("attendance_date");

    let corrQuery = supabase
      .from("attendance_corrections")
      .select("*")
      .gte("attendance_date", startDate)
      .lte("attendance_date", endDate)
      .order("attendance_date");

    if (projectId) {
      attQuery = attQuery.eq("project_id", projectId);
      corrQuery = corrQuery.eq("project_id", projectId);
    }
    if (staffId) {
      attQuery = attQuery.eq("staff_id", staffId);
      corrQuery = corrQuery.eq("staff_id", staffId);
    }
    if (statusFilter) {
      attQuery = attQuery.eq("attendance_status", statusFilter);
    }

    const [attRes, corrRes] = await Promise.all([attQuery, corrQuery]);
    if (attRes.error) throw attRes.error;
    if (corrRes.error) throw corrRes.error;

    return {
      rows: (attRes.data ?? []) as AttendanceReportRow[],
      corrections: (corrRes.data ?? []) as AttendanceCorrection[],
    };
  }

  async function buildSignedSelfieMap(rows: AttendanceReportRow[]) {
    const map: Record<string, { inUrl?: string; outUrl?: string }> = {};
    await Promise.all(
      rows.map(async (r) => {
        const entry: { inUrl?: string; outUrl?: string } = {};
        if (r.original_in_selfie_path) {
          const { data } = await supabase.storage
            .from("attendance-selfies")
            .createSignedUrl(r.original_in_selfie_path, 60 * 60 * 24 * 7);
          if (data?.signedUrl) entry.inUrl = data.signedUrl;
        }
        if (r.original_out_selfie_path) {
          const { data } = await supabase.storage
            .from("attendance-selfies")
            .createSignedUrl(r.original_out_selfie_path, 60 * 60 * 24 * 7);
          if (data?.signedUrl) entry.outUrl = data.signedUrl;
        }
        map[r.attendance_id] = entry;
      }),
    );
    return map;
  }

  async function handleExportIndividual() {
    if (!staffId) {
      setErr("Please select a specific Locum Staff member for the Individual Locum Report.");
      return;
    }
    setExporting(true);
    setErr(null);
    setMsg(null);
    try {
      const [{ rows, corrections }, { exportIndividualLocumReport }] = await Promise.all([
        fetchPeriodData(),
        import("@/services/excelReports"),
      ]);
      const signedSelfies = await buildSignedSelfieMap(rows);
      const target = staffList.find((s) => s.id === staffId);
      const { fileName, rowCount } = await exportIndividualLocumReport({
        month,
        year,
        rows,
        corrections,
        locumIdLabel: target?.locum_id ?? "LOCUM",
        signedSelfies,
      });
      await supabase.from("report_exports").insert({
        requested_by: user?.id,
        report_type: "individual_locum",
        project_id: projectId || target?.project_id || null,
        staff_id: staffId,
        filters: { month, year, statusFilter },
        file_name: fileName,
        row_count: rowCount,
      });
      setMsg(`Downloaded ${fileName} (${rowCount} attendance rows).`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }

  async function handleExportConsolidated() {
    setExporting(true);
    setErr(null);
    setMsg(null);
    try {
      const [{ rows, corrections }, { exportConsolidatedProjectReport }] = await Promise.all([
        fetchPeriodData(),
        import("@/services/excelReports"),
      ]);
      const signedSelfies = await buildSignedSelfieMap(rows);
      const projectLabel = projects.find((p) => p.id === projectId)?.project_name ?? "All Authorized Projects";
      const { fileName, rowCount } = await exportConsolidatedProjectReport({
        month,
        year,
        projectLabel,
        rows,
        corrections,
        signedSelfies,
      });
      await supabase.from("report_exports").insert({
        requested_by: user?.id,
        report_type: "consolidated_project",
        project_id: projectId || null,
        filters: { month, year, statusFilter },
        file_name: fileName,
        row_count: rowCount,
      });
      setMsg(`Downloaded ${fileName} (${rowCount} attendance rows).`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Export failed");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Excel Reports (ExcelJS)</h1>
        <p className="text-sm text-slate-500">
          Only approved attendance counts as approved working days. Pending or rejected corrections are excluded from finalized totals.
        </p>
      </div>

      <div className="thf-card p-6">
        <h2 className="mb-4 text-sm font-semibold text-slate-900">Report Filters</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="thf-label">Month</label>
            <select className="thf-input" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>{monthName(m)}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="thf-label">Year</label>
            <input type="number" min={2024} max={2035} className="thf-input" value={year} onChange={(e) => setYear(Number(e.target.value))} />
          </div>
          <div>
            <label className="thf-label">Project</label>
            <select className="thf-input" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">All Accessible Projects</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.project_name}</option>)}
            </select>
          </div>
          <div>
            <label className="thf-label">Locum Staff (for Individual)</label>
            <select className="thf-input" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
              <option value="">Select staff…</option>
              {staffList.map((s) => <option key={s.id} value={s.id}>{s.locum_id} — {s.full_name}</option>)}
            </select>
          </div>
          <div>
            <label className="thf-label">Attendance Status</label>
            <select className="thf-input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              <option value="approved">Approved Only</option>
              <option value="exception">Exceptions Only</option>
              <option value="rejected">Rejected Only</option>
            </select>
          </div>
        </div>

        {msg && <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">{msg}</div>}
        {err && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700">{err}</div>}
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="thf-card flex flex-col justify-between p-6">
          <div>
            <div className="flex items-center gap-2 text-thf-blue">
              <FileSpreadsheet className="h-6 w-6" />
              <h3 className="text-base font-semibold text-slate-900">Individual Locum Report</h3>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              4 sheets: Monthly Summary, Daily Attendance, Correction History, and Exceptions.
            </p>
          </div>
          <button type="button" className="thf-btn-primary mt-6 w-full" disabled={exporting} onClick={handleExportIndividual}>
            <Download className="h-4 w-4" />
            {exporting ? "Generating…" : "Download Individual Report (.xlsx)"}
          </button>
        </div>

        <div className="thf-card flex flex-col justify-between p-6">
          <div>
            <div className="flex items-center gap-2 text-emerald-700">
              <FileSpreadsheet className="h-6 w-6" />
              <h3 className="text-base font-semibold text-slate-900">Consolidated Project Report</h3>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              6 sheets: Project Summary, Locum-wise Summary, Daily Attendance (with Lat/Long & Selfie URLs), Corrections, GPS Coordinates Log, and Approval Status.
            </p>
          </div>
          <button type="button" className="thf-btn-success mt-6 w-full" disabled={exporting} onClick={handleExportConsolidated}>
            <Download className="h-4 w-4" />
            {exporting ? "Generating…" : "Download Consolidated Report (.xlsx)"}
          </button>
        </div>
      </div>
    </div>
  );
}
