import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class AttendanceDetailsScreen extends StatelessWidget {
  final String attendanceId;

  const AttendanceDetailsScreen({super.key, required this.attendanceId});

  Future<Map<String, dynamic>?> _load() async {
    return Supabase.instance.client
        .from('v_attendance_report')
        .select('*')
        .eq('attendance_id', attendanceId)
        .maybeSingle();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Attendance Details')),
      body: FutureBuilder<Map<String, dynamic>?>(
        future: _load(),
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          final d = snap.data;
          if (d == null) return const Center(child: Text('Record not found.'));
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Date: ${d['attendance_date']}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                      const Divider(),
                      Text('Project: ${d['project_name'] ?? '—'}'),
                      Text('District: ${d['district_name'] ?? '—'}'),
                      Text('Block: ${d['block_name'] ?? '—'}'),
                      Text('Village: ${d['village_name'] ?? '—'}'),
                      Text('Vehicle: ${d['mmu_vehicle_number'] ?? '—'}'),
                      Text('Effective IN: ${d['effective_in_at'] ?? '—'}'),
                      Text('Effective OUT: ${d['effective_out_at'] ?? '—'}'),
                      Text('Working Hours: ${d['working_hours'] ?? '—'}'),
                      Text('GPS IN Status: ${d['original_in_gps_status'] ?? '—'} (${d['original_in_distance_m'] ?? '—'} m)'),
                      Text('GPS OUT Status: ${d['original_out_gps_status'] ?? '—'} (${d['original_out_distance_m'] ?? '—'} m)'),
                      Text('Offline Submission: ${d['is_offline_submitted'] == true ? 'Yes' : 'No'}'),
                      Text('Status: ${(d['attendance_status'] ?? '').toString().toUpperCase()}'),
                      if (d['review_remarks'] != null) Text('Manager Remarks: ${d['review_remarks']}'),
                    ],
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
