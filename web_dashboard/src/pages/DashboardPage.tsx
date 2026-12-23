import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ClipboardEdit,
  FolderKanban,
  Truck,
  UserCheck,
  Users,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { KpiCard } from "@/components/KpiCard";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDate, formatRoleLabel, formatTime } from "@/utils/format";
import type { AttendanceReportRow } from "@/types/database";

export function DashboardPage() {
  const { context } = useAuth();
  const today = new Date().toISOString().slice(0, 10);

  const { data: stats, isLoading } = useQuery({
    queryKey: ["dashboard-kpis", today, context?.user_id],
    queryFn: async () => {
      const [
        staffAll,
        staffActive,
        projectsRes,
        vehiclesRes,
        assignmentsToday,
        attendanceTodayApproved,
        exceptionsPending,
        correctionsPending,
        recentAttendance,
      ] = await Promise.all([
        supabase.from("staff").select("id", { count: "exact", head: true }),
        supabase.from("staff").select("id", { count: "exact", head: true }).eq("account_status", "active"),
        supabase.from("projects").select("id", { count: "exact", head: true }),
        supabase.from("mmu_vehicles").select("id", { count: "exact", head: true }).eq("status", "active"),
        supabase.from("duty_assignments").select("id", { count: "exact", head: true }).eq("assignment_date", today).neq("status", "cancelled"),
        supabase.from("attendance").select("id", { count: "exact", head: true }).eq("attendance_date", today).eq("attendance_status", "approved"),
        supabase.from("attendance").select("id", { count: "exact", head: true }).eq("attendance_status", "exception"),
        supabase.from("attendance_corrections").select("id", { count: "exact", head: true }).eq("status", "pending"),
        supabase.from("v_attendance_report").select("*").order("attendance_date", { ascending: false }).limit(8),
      ]);

      return {
        totalStaff: staffAll.count ?? 0,
        activeStaff: staffActive.count ?? 0,
        totalProjects: projectsRes.count ?? 0,
        activeVehicles: vehiclesRes.count ?? 0,
        todaysAssignments: assignmentsToday.count ?? 0,
        todaysApproved: attendanceTodayApproved.count ?? 0,
        pendingExceptions: exceptionsPending.count ?? 0,
        pendingCorrections: correctionsPending.count ?? 0,
        recentAttendance: (recentAttendance.data ?? []) as AttendanceReportRow[],
      };
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          {formatRoleLabel(context?.primary_role)} Dashboard
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Live operational overview for {new Date().toLocaleDateString("en-IN", { dateStyle: "long" })}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total Locum Staff"
          value={isLoading ? "…" : stats?.totalStaff ?? 0}
          icon={<Users className="h-5 w-5" />}
          tone="blue"
        />
        <KpiCard
          label="Active Staff"
          value={isLoading ? "…" : stats?.activeStaff ?? 0}
          icon={<UserCheck className="h-5 w-5" />}
          tone="green"
        />
        <KpiCard
          label="Projects"
          value={isLoading ? "…" : stats?.totalProjects ?? 0}
          icon={<FolderKanban className="h-5 w-5" />}
          tone="blue"
        />
        <KpiCard
          label="Active MMU Vehicles"
          value={isLoading ? "…" : stats?.activeVehicles ?? 0}
          icon={<Truck className="h-5 w-5" />}
          tone="slate"
        />
        <KpiCard
          label="Today's Assignments"
          value={isLoading ? "…" : stats?.todaysAssignments ?? 0}
          icon={<CalendarDays className="h-5 w-5" />}
          tone="blue"
        />
        <KpiCard
          label="Today's Approved"
          value={isLoading ? "…" : stats?.todaysApproved ?? 0}
          icon={<CheckCircle2 className="h-5 w-5" />}
          tone="green"
        />
        <KpiCard
          label="Pending Exceptions"
          value={isLoading ? "…" : stats?.pendingExceptions ?? 0}
          icon={<AlertTriangle className="h-5 w-5" />}
          tone="amber"
        />
        <KpiCard
          label="Pending Corrections"
          value={isLoading ? "…" : stats?.pendingCorrections ?? 0}
          icon={<ClipboardEdit className="h-5 w-5" />}
          tone="red"
        />
      </div>

      <div className="thf-card overflow-hidden">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">Recent Attendance Activity</h2>
          <p className="text-xs text-slate-500">Latest attendance records visible under your role permissions</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="thf-th">Locum ID</th>
                <th className="thf-th">Staff Name</th>
                <th className="thf-th">Project</th>
                <th className="thf-th">Date</th>
                <th className="thf-th">IN</th>
                <th className="thf-th">OUT</th>
                <th className="thf-th">GPS</th>
                <th className="thf-th">Status</th>
              </tr>
            </thead>
            <tbody>
              {(stats?.recentAttendance ?? []).length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">
                    No attendance records yet. Create assignments and mark attendance from the mobile app.
                  </td>
                </tr>
              ) : (
                stats?.recentAttendance.map((row) => (
                  <tr key={row.attendance_id} className="hover:bg-slate-50">
                    <td className="thf-td font-mono text-xs font-semibold text-thf-blue">{row.locum_id}</td>
                    <td className="thf-td font-medium text-slate-900">{row.staff_name}</td>
                    <td className="thf-td">{row.project_name}</td>
                    <td className="thf-td">{formatDate(row.attendance_date)}</td>
                    <td className="thf-td">{formatTime(row.effective_in_at)}</td>
                    <td className="thf-td">{formatTime(row.effective_out_at)}</td>
                    <td className="thf-td">
                      <StatusBadge status={row.original_in_gps_status} />
                    </td>
                    <td className="thf-td">
                      <StatusBadge status={row.attendance_status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
