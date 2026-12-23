import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity,
  Bell,
  CalendarDays,
  CheckCircle2,
  ClipboardEdit,
  FileSpreadsheet,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Settings,
  ShieldCheck,
  Truck,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { formatRoleLabel } from "@/utils/format";
import { cn } from "@/utils/cn";
import type { AppRole } from "@/types/database";

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: AppRole[];
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, roles: ["super_admin", "admin", "project_manager", "project_coordinator"] },
  { to: "/projects", label: "Projects", icon: FolderKanban, roles: ["super_admin", "admin", "project_manager"] },
  { to: "/staff", label: "Staff & Users", icon: Users, roles: ["super_admin", "admin", "project_manager", "project_coordinator"] },
  { to: "/locations", label: "Locations", icon: MapPin, roles: ["super_admin", "admin"] },
  { to: "/vehicles", label: "MMU Vehicles", icon: Truck, roles: ["super_admin", "admin", "project_manager"] },
  { to: "/assignments", label: "Assignments", icon: CalendarDays, roles: ["super_admin", "admin", "project_manager", "project_coordinator"] },
  { to: "/attendance", label: "Attendance & Exceptions", icon: CheckCircle2, roles: ["super_admin", "admin", "project_manager", "project_coordinator"] },
  { to: "/corrections", label: "Corrections & Approvals", icon: ClipboardEdit, roles: ["super_admin", "admin", "project_manager", "project_coordinator"] },
  { to: "/reports", label: "Excel Reports", icon: FileSpreadsheet, roles: ["super_admin", "admin", "project_manager", "project_coordinator"] },
  { to: "/notifications", label: "Notifications", icon: Bell, roles: ["super_admin", "admin", "project_manager", "project_coordinator"] },
  { to: "/audit-logs", label: "Audit Logs", icon: ShieldCheck, roles: ["super_admin", "admin", "project_manager"] },
  { to: "/settings", label: "System Settings", icon: Settings, roles: ["super_admin", "admin"] },
];

export function DashboardLayout() {
  const { context, signOut } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const primaryRole = context?.primary_role;
  const visibleItems = NAV_ITEMS.filter(
    (item) => primaryRole && item.roles.includes(primaryRole),
  );

  async function handleSignOut() {
    await signOut();
    navigate("/login");
  }

  return (
    <div className="flex min-h-screen bg-thf-surface">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0",
          sidebarOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-thf-blue text-white">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold leading-tight text-slate-900">THF Attendance</p>
              <p className="text-[11px] font-medium text-slate-500">The Hans Foundation</p>
            </div>
          </div>
          <button
            type="button"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition",
                    isActive
                      ? "bg-thf-blue-light text-thf-blue"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="mb-3 rounded-lg bg-slate-50 px-3 py-2">
            <p className="truncate text-xs font-semibold text-slate-900">
              {context?.staff?.full_name ?? "THF User"}
            </p>
            <p className="truncate text-[11px] text-slate-500">
              {formatRoleLabel(primaryRole)}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-semibold text-slate-700">
              Locum Staff Attendance Management System
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden rounded-full bg-thf-blue-light px-3 py-1 text-xs font-semibold text-thf-blue sm:inline-flex">
              {formatRoleLabel(primaryRole)}
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
