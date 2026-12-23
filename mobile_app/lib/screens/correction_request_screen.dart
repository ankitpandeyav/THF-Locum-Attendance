import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../providers/app_providers.dart';

class CorrectionRequestScreen extends ConsumerStatefulWidget {
  const CorrectionRequestScreen({super.key});

  @override
  ConsumerState<CorrectionRequestScreen> createState() => _CorrectionRequestScreenState();
}

class _CorrectionRequestScreenState extends ConsumerState<CorrectionRequestScreen> {
  final _reasonCtrl = TextEditingController();
  String? _assignmentId;
  String _type = 'missing_out';
  List<Map<String, dynamic>> _assignments = [];
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    _loadAssignments();
  }

  Future<void> _loadAssignments() async {
    final res = await Supabase.instance.client
        .from('duty_assignments')
        .select('id, assignment_date, project_id, staff_id, assigned_pm_user_id')
        .order('assignment_date', ascending: false)
        .limit(30);
    if (mounted) {
      setState(() => _assignments = List<Map<String, dynamic>>.from(res as List));
    }
  }

  Future<void> _submit() async {
    if (_assignmentId == null || _reasonCtrl.text.trim().isEmpty) return;
    setState(() => _submitting = true);
    try {
      final asgn = _assignments.firstWhere((a) => a['id'] == _assignmentId);
      final user = Supabase.instance.client.auth.currentUser!;
      final att = await Supabase.instance.client
          .from('attendance')
          .select('id, original_in_at, original_out_at')
          .eq('assignment_id', asgn['id'])
          .maybeSingle();

      await Supabase.instance.client.from('attendance_corrections').insert({
        'attendance_id': att?['id'],
        'assignment_id': asgn['id'],
        'staff_id': asgn['staff_id'],
        'project_id': asgn['project_id'],
        'attendance_date': asgn['assignment_date'],
        'correction_type': _type,
        'original_in_at': att?['original_in_at'],
        'original_out_at': att?['original_out_at'],
        'reason': _reasonCtrl.text.trim(),
        'requested_by': user.id,
        'requested_by_role': 'locum_staff',
        'assigned_pm_user_id': asgn['assigned_pm_user_id'],
        'status': 'pending',
      });

      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Correction request sent to your Project Manager.')),
      );
      context.pop();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Error: $e')));
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
      ref.invalidate(currentStaffProvider);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Request Attendance Correction')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  DropdownButtonFormField<String>(
                    value: _assignmentId,
                    decoration: const InputDecoration(labelText: 'Duty Assignment Date'),
                    items: _assignments
                        .map((a) => DropdownMenuItem(value: a['id'] as String, child: Text('${a['assignment_date']}')))
                        .toList(),
                    onChanged: (v) => setState(() => _assignmentId = v),
                  ),
                  const SizedBox(height: 14),
                  DropdownButtonFormField<String>(
                    value: _type,
                    decoration: const InputDecoration(labelText: 'Correction Type'),
                    items: const [
                      DropdownMenuItem(value: 'missing_in', child: Text('Missing Clock IN')),
                      DropdownMenuItem(value: 'missing_out', child: Text('Missing Clock OUT')),
                      DropdownMenuItem(value: 'incorrect_in', child: Text('Incorrect Clock IN')),
                      DropdownMenuItem(value: 'incorrect_out', child: Text('Incorrect Clock OUT')),
                      DropdownMenuItem(value: 'missing_both', child: Text('Both Missing')),
                      DropdownMenuItem(value: 'other', child: Text('Other Exception')),
                    ],
                    onChanged: (v) => setState(() => _type = v ?? 'missing_out'),
                  ),
                  const SizedBox(height: 14),
                  TextField(
                    controller: _reasonCtrl,
                    maxLines: 4,
                    decoration: const InputDecoration(
                      labelText: 'Reason / Explanation',
                      hintText: 'Explain the issue clearly for your Project Manager.',
                    ),
                  ),
                  const SizedBox(height: 20),
                  ElevatedButton(
                    onPressed: _submitting ? null : _submit,
                    child: const Text('Submit Correction Request'),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
