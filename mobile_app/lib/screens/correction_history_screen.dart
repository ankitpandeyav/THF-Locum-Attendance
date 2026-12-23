import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class CorrectionHistoryScreen extends StatelessWidget {
  const CorrectionHistoryScreen({super.key});

  Future<List<Map<String, dynamic>>> _load() async {
    final res = await Supabase.instance.client
        .from('attendance_corrections')
        .select('*')
        .order('created_at', ascending: false);
    return List<Map<String, dynamic>>.from(res as List);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Correction History')),
      body: FutureBuilder<List<Map<String, dynamic>>>(
        future: _load(),
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }
          final items = snap.data ?? [];
          if (items.isEmpty) {
            return const Center(child: Text('No correction requests submitted.'));
          }
          return ListView.builder(
            padding: const EdgeInsets.all(16),
            itemCount: items.length,
            itemBuilder: (_, i) {
              final c = items[i];
              return Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: ListTile(
                  title: Text('${c['attendance_date']} • ${(c['correction_type'] as String).replaceAll('_', ' ')}'),
                  subtitle: Text('Status: ${(c['status'] as String).toUpperCase()}\n${c['review_remarks'] ?? c['reason']}'),
                  isThreeLine: true,
                ),
              );
            },
          );
        },
      ),
    );
  }
}
