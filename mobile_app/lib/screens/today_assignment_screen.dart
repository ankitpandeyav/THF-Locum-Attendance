import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class TodayAssignmentScreen extends StatelessWidget {
  const TodayAssignmentScreen({super.key});

  Future<List<Map<String, dynamic>>> _load() async {
    final today = DateFormat('yyyy-MM-dd').format(DateTime.now());
    final res = await Supabase.instance.client
        .from('duty_assignments')
        .select('*, mmu_vehicles(registration_number), village:village_id(location_name), block:block_id(location_name), district:district_id(location_name)')
        .gte('assignment_date', today)
        .neq('status', 'cancelled')
        .order('assignment_date')
        .limit(10);
    return List<Map<String, dynamic>>.from(res as List);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My Assignments')),
      body: FutureBuilder<List<Map<String, dynamic>>>(
        future: _load(),
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          final items = snap.data ?? [];
          if (items.isEmpty) {
            return const Center(child: Text('No upcoming assignments found.'));
          }
          return ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: items.length,
            itemBuilder: (_, i) {
              final a = items[i];
              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('${a['assignment_date']} • ${(a['status'] as String).toUpperCase()}', style: const TextStyle(fontWeight: FontWeight.bold)),
                      const SizedBox(height: 6),
                      Text('Vehicle: ${a['mmu_vehicles']?['registration_number'] ?? '—'}'),
                      Text('Location: ${a['village']?['location_name'] ?? '—'}, ${a['block']?['location_name'] ?? '—'}, ${a['district']?['location_name'] ?? '—'}'),
                      Text('Shift: ${a['expected_in_time']} – ${a['expected_out_time']}'),
                    ],
                  ),
                ),
              );
            },
          );
        },
      ),
    );
  }
}
