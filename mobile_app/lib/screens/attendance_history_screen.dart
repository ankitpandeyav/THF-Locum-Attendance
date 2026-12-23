import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class AttendanceHistoryScreen extends StatelessWidget {
  const AttendanceHistoryScreen({super.key});

  Future<List<Map<String, dynamic>>> _load() async {
    final res = await Supabase.instance.client
        .from('v_attendance_report')
        .select('*')
        .order('attendance_date', ascending: false)
        .limit(60);
    return List<Map<String, dynamic>>.from(res as List);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Attendance History')),
      body: FutureBuilder<List<Map<String, dynamic>>>(
        future: _load(),
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          final items = snap.data ?? [];
          if (items.isEmpty) {
            return const Center(child: Text('No attendance records yet.'));
          }
          return ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: items.length,
            itemBuilder: (_, i) {
              final r = items[i];
              return Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: ListTile(
                  title: Text('${r['attendance_date']} • ${r['village_name'] ?? '—'}'),
                  subtitle: Text('Hours: ${r['working_hours'] ?? '—'} | Status: ${(r['attendance_status'] ?? '').toString().toUpperCase()}'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => context.push('/attendance/${r['attendance_id']}'),
                ),
              );
            },
          );
        },
      ),
    );
  }
}
