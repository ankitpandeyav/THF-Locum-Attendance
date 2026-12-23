import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { DashboardLayout } from "@/layouts/DashboardLayout";
import { LoginPage } from "@/pages/LoginPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { ProjectsPage } from "@/pages/ProjectsPage";
import { StaffPage } from "@/pages/StaffPage";
import { LocationsPage } from "@/pages/LocationsPage";
import { VehiclesPage } from "@/pages/VehiclesPage";
import { AssignmentsPage } from "@/pages/AssignmentsPage";
import { AttendancePage } from "@/pages/AttendancePage";
import { CorrectionsPage } from "@/pages/CorrectionsPage";
import { ReportsPage } from "@/pages/ReportsPage";
import { NotificationsPage } from "@/pages/NotificationsPage";
import { AuditLogsPage } from "@/pages/AuditLogsPage";
import { SettingsPage } from "@/pages/SettingsPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1 },
  },
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { session, context, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-thf-surface text-sm font-medium text-slate-600">
        Loading THF Attendance Portal…
      </div>
    );
  }
  if (!session) return <Navigate to="/login" replace />;
  if (context?.primary_role === "locum_staff") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-thf-surface p-6">
        <div className="thf-card max-w-md p-6 text-center">
          <h1 className="text-lg font-bold text-slate-900">Mobile App Required</h1>
          <p className="mt-2 text-sm text-slate-600">
            Locum staff accounts use the THF Locum Attendance mobile app (Android / iOS) to mark selfie & GPS attendance.
          </p>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <DashboardLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="projects" element={<ProjectsPage />} />
              <Route path="staff" element={<StaffPage />} />
              <Route path="locations" element={<LocationsPage />} />
              <Route path="vehicles" element={<VehiclesPage />} />
              <Route path="assignments" element={<AssignmentsPage />} />
              <Route path="attendance" element={<AttendancePage />} />
              <Route path="corrections" element={<CorrectionsPage />} />
              <Route path="reports" element={<ReportsPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="audit-logs" element={<AuditLogsPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
