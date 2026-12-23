import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../screens/attendance_details_screen.dart';
import '../screens/attendance_history_screen.dart';
import '../screens/change_password_screen.dart';
import '../screens/clock_attendance_screen.dart';
import '../screens/correction_history_screen.dart';
import '../screens/correction_request_screen.dart';
import '../screens/dashboard_screen.dart';
import '../screens/forgot_password_screen.dart';
import '../screens/help_support_screen.dart';
import '../screens/login_screen.dart';
import '../screens/notifications_screen.dart';
import '../screens/profile_screen.dart';
import '../screens/splash_screen.dart';
import '../screens/today_assignment_screen.dart';

final appRouter = GoRouter(
  initialLocation: '/splash',
  routes: [
    GoRoute(path: '/splash', builder: (_, __) => const SplashScreen()),
    GoRoute(path: '/login', builder: (_, __) => const LoginScreen()),
    GoRoute(path: '/forgot-password', builder: (_, __) => const ForgotPasswordScreen()),
    GoRoute(path: '/change-password', builder: (_, __) => const ChangePasswordScreen()),
    GoRoute(path: '/dashboard', builder: (_, __) => const DashboardScreen()),
    GoRoute(path: '/today-assignment', builder: (_, __) => const TodayAssignmentScreen()),
    GoRoute(
      path: '/clock/:mode',
      builder: (_, state) {
        final mode = state.pathParameters['mode'] ?? 'clock_in';
        final extra = state.extra as Map<String, dynamic>?;
        return ClockAttendanceScreen(
          eventType: mode,
          assignmentId: extra?['assignment_id'] as String? ?? '',
          villageLat: (extra?['village_lat'] as num?)?.toDouble(),
          villageLng: (extra?['village_lng'] as num?)?.toDouble(),
          geofenceRadiusM: (extra?['geofence_radius_m'] as int?) ?? 200,
        );
      },
    ),
    GoRoute(path: '/history', builder: (_, __) => const AttendanceHistoryScreen()),
    GoRoute(
      path: '/attendance/:id',
      builder: (_, state) => AttendanceDetailsScreen(
        attendanceId: state.pathParameters['id'] ?? '',
      ),
    ),
    GoRoute(path: '/correction-request', builder: (_, __) => const CorrectionRequestScreen()),
    GoRoute(path: '/correction-history', builder: (_, __) => const CorrectionHistoryScreen()),
    GoRoute(path: '/notifications', builder: (_, __) => const NotificationsScreen()),
    GoRoute(path: '/profile', builder: (_, __) => const ProfileScreen()),
    GoRoute(path: '/help', builder: (_, __) => const HelpSupportScreen()),
  ],
  errorBuilder: (_, state) => Scaffold(
    body: Center(child: Text('Route not found: ${state.uri}')),
  ),
);
