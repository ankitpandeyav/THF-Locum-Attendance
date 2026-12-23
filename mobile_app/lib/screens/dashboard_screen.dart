import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../core/theme.dart';
import '../providers/app_providers.dart';

class DashboardScreen extends ConsumerStatefulWidget {
  const DashboardScreen({super.key});

  @override
  ConsumerState<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends ConsumerState<DashboardScreen> {
  Map<String, dynamic>? _todayAssignment;
  Map<String, dynamic>? _todayAttendance;
  bool _loading = true;
  bool _syncing = false;

  @override
  void initState() {
    super.initState();
    _loadToday();
    Connectivity().onConnectivityChanged.listen((results) {
      if (results.any((r) => r != ConnectivityResult.none)) {
        _runSync();
      }
    });
  }

  Future<void> _loadToday() async {
    setState(() => _loading = true);
    final client = Supabase.instance.client;
    final today = DateFormat('yyyy-MM-dd').format(DateTime.now());

    try {
      final res = await client
          .from('duty_assignments')
          .select('*, mmu_vehicles(registration_number), village:village_id(location_name, latitude, longitude, geofence_radius_m), block:block_id(location_name), district:district_id(location_name)')
          .eq('assignment_date', today)
          .inFilter('status', ['published', 'completed'])
          .limit(1)
          .maybeSingle();

      Map<String, dynamic>? att;
      if (res != null) {
        att = await client
            .from('attendance')
            .select('*')
            .eq('assignment_id', res['id'])
            .maybeSingle();
      }

      if (mounted) {
        setState(() {
          _todayAssignment = res;
          _todayAttendance = att;
        });
      }
    } catch (_) {
      // Offline mode gracefully keeps UI accessible
    } finally {
      if (mounted) setState(() => _loading = false);
      ref.invalidate(pendingSyncCountProvider);
    }
  }

  Future<void> _runSync() async {
    if (_syncing) return;
    setState(() => _syncing = true);
    try {
      final synced = await ref.read(syncServiceProvider).syncPendingEvents();
      if (synced > 0 && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Synced $synced offline attendance event(s).')),
        );
        await _loadToday();
      }
    } finally {
      if (mounted) setState(() => _syncing = false);
      ref.invalidate(pendingSyncCountProvider);
    }
  }

  @override
  Widget build(BuildContext context) {
    final staffAsync = ref.watch(currentStaffProvider);
    final pendingAsync = ref.watch(pendingSyncCountProvider);
    final hasIn = _todayAttendance?['original_in_at'] != null;
    final hasOut = _todayAttendance?['original_out_at'] != null;

    return Scaffold(
      appBar: AppBar(
        title: const Text('THF Dashboard'),
        actions: [
          IconButton(
            tooltip: 'Sync offline events',
            icon: _syncing
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.sync),
            onPressed: _runSync,
          ),
          IconButton(
            tooltip: 'Notifications',
            icon: const Icon(Icons.notifications_outlined),
            onPressed: () => context.push('/notifications'),
          ),
          IconButton(
            tooltip: 'Profile',
            icon: const Icon(Icons.person_outline),
            onPressed: () => context.push('/profile'),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _loadToday,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Staff header card
            staffAsync.when(
              data: (staff) => Card(
                color: ThfColors.primary,
                child: Padding(
                  padding: const EdgeInsets.all(18),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        staff?.fullName ?? 'Locum Staff',
                        style: const TextStyle(color: Colors.white, fontSize: 19, fontWeight: FontWeight.bold),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${staff?.locumId ?? ''} • ${staff?.designation ?? ''}',
                        style: const TextStyle(color: Colors.white70, fontSize: 13),
                      ),
                    ],
                  ),
                ),
              ),
              loading: () => const LinearProgressIndicator(),
              error: (_, __) => const SizedBox.shrink(),
            ),
            const SizedBox(height: 12),

            // Pending offline queue banner
            pendingAsync.when(
              data: (count) => count > 0
                  ? Card(
                      color: Colors.amber.shade50,
                      child: ListTile(
                        leading: const Icon(Icons.cloud_off, color: ThfColors.warning),
                        title: Text('$count offline event(s) pending sync', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                        trailing: TextButton(onPressed: _runSync, child: const Text('Sync')),
                      ),
                    )
                  : const SizedBox.shrink(),
              loading: () => const SizedBox.shrink(),
              error: (_, __) => const SizedBox.shrink(),
            ),
            const SizedBox(height: 12),

            // Today's Assignment Card (Attendance buttons shown ONLY with valid assignment!)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: _loading
                    ? const Center(child: Padding(padding: EdgeInsets.all(20), child: CircularProgressIndicator()))
                    : _todayAssignment == null
                        ? const Column(
                            children: [
                              Icon(Icons.event_busy, size: 40, color: ThfColors.textSecondary),
                              SizedBox(height: 8),
                              Text('No Published Assignment Today', style: TextStyle(fontWeight: FontWeight.w600)),
                              SizedBox(height: 4),
                              Text(
                                'Clock IN / OUT buttons appear only when you have a published duty assignment for today.',
                                textAlign: TextAlign.center,
                                style: TextStyle(fontSize: 12, color: ThfColors.textSecondary),
                              ),
                            ],
                          )
                        : Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  const Text("Today's Duty Assignment", style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
                                  Chip(
                                    label: Text(
                                      (_todayAttendance?['attendance_status'] ?? 'Not Started').toString().toUpperCase(),
                                      style: const TextStyle(fontSize: 10, fontWeight: FontWeight.bold),
                                    ),
                                  ),
                                ],
                              ),
                              const Divider(),
                              Text('MMU Vehicle: ${_todayAssignment!['mmu_vehicles']?['registration_number'] ?? '—'}'),
                              Text('District: ${_todayAssignment!['district']?['location_name'] ?? '—'}'),
                              Text('Block: ${_todayAssignment!['block']?['location_name'] ?? '—'}'),
                              Text('Village: ${_todayAssignment!['village']?['location_name'] ?? '—'}'),
                              Text('Shift: ${_todayAssignment!['expected_in_time']} – ${_todayAssignment!['expected_out_time']}'),
                              const SizedBox(height: 16),
                              if (!hasIn)
                                ElevatedButton.icon(
                                  style: ElevatedButton.styleFrom(backgroundColor: ThfColors.success),
                                  icon: const Icon(Icons.login),
                                  label: const Text('MARK ATTENDANCE IN'),
                                  onPressed: () async {
                                    await context.push('/clock/clock_in', extra: {
                                      'assignment_id': _todayAssignment!['id'],
                                      'village_lat': _todayAssignment!['village']?['latitude'],
                                      'village_lng': _todayAssignment!['village']?['longitude'],
                                      'geofence_radius_m': _todayAssignment!['village']?['geofence_radius_m'] ?? 200,
                                    });
                                    await _loadToday();
                                  },
                                )
                              else if (!hasOut)
                                ElevatedButton.icon(
                                  style: ElevatedButton.styleFrom(backgroundColor: ThfColors.danger),
                                  icon: const Icon(Icons.logout),
                                  label: const Text('MARK ATTENDANCE OUT'),
                                  onPressed: () async {
                                    await context.push('/clock/clock_out', extra: {
                                      'assignment_id': _todayAssignment!['id'],
                                      'village_lat': _todayAssignment!['village']?['latitude'],
                                      'village_lng': _todayAssignment!['village']?['longitude'],
                                      'geofence_radius_m': _todayAssignment!['village']?['geofence_radius_m'] ?? 200,
                                    });
                                    await _loadToday();
                                  },
                                )
                              else
                                const Text(
                                  'Attendance completed for today.',
                                  style: TextStyle(color: ThfColors.success, fontWeight: FontWeight.w600),
                                ),
                            ],
                          ),
              ),
            ),
            const SizedBox(height: 16),

            // Quick Links
            GridView.count(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              crossAxisCount: 2,
              crossAxisSpacing: 12,
              mainAxisSpacing: 12,
              childAspectRatio: 1.5,
              children: [
                _QuickTile(icon: Icons.assignment_outlined, label: "Today's Duty", onTap: () => context.push('/today-assignment')),
                _QuickTile(icon: Icons.history, label: 'History', onTap: () => context.push('/history')),
                _QuickTile(icon: Icons.edit_calendar_outlined, label: 'Request Correction', onTap: () => context.push('/correction-request')),
                _QuickTile(icon: Icons.fact_check_outlined, label: 'Correction Status', onTap: () => context.push('/correction-history')),
                _QuickTile(icon: Icons.help_outline, label: 'Help & Support', onTap: () => context.push('/help')),
                _QuickTile(icon: Icons.person_outline, label: 'My Profile', onTap: () => context.push('/profile')),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _QuickTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  const _QuickTile({required this.icon, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onTap,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, color: ThfColors.primary, size: 28),
            const SizedBox(height: 8),
            Text(label, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
          ],
        ),
      ),
    );
  }
}
