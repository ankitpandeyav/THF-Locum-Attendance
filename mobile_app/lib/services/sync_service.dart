import 'dart:io';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../core/config.dart';
import '../models/models.dart';
import 'offline_queue_service.dart';

class SyncService {
  final SupabaseClient client;
  final OfflineQueueService queue;

  SyncService({required this.client, required this.queue});

  Future<bool> hasNetwork() async {
    final results = await Connectivity().checkConnectivity();
    return results.any((r) => r != ConnectivityResult.none);
  }

  Future<Map<String, dynamic>> uploadAndSubmit({
    required OfflineAttendanceEvent event,
    required bool isOfflineSubmission,
  }) async {
    final file = File(event.localPhotoPath);
    if (!await file.exists()) {
      throw Exception('Local selfie file missing for event ${event.eventUuid}');
    }

    final storagePath =
        '${event.staffId}/${event.assignmentId}/${event.eventType}_${event.eventUuid}.jpg';

    await client.storage.from(AppConfig.selfieBucket).upload(
          storagePath,
          file,
          fileOptions: const FileOptions(
            contentType: 'image/jpeg',
            upsert: false,
          ),
        );

    final response = await client.rpc('submit_attendance_event', params: {
      'p_event_uuid': event.eventUuid,
      'p_assignment_id': event.assignmentId,
      'p_event_type': event.eventType,
      'p_device_identifier_hash': event.deviceIdentifierHash,
      'p_selfie_path': storagePath,
      'p_latitude': event.latitude,
      'p_longitude': event.longitude,
      'p_gps_accuracy_m': event.gpsAccuracyM,
      'p_device_captured_at': event.deviceCapturedAt,
      'p_is_offline': isOfflineSubmission,
    });

    return Map<String, dynamic>.from(response as Map);
  }

  Future<int> syncPendingEvents() async {
    if (!await hasNetwork()) return 0;
    final pending = await queue.getPendingEvents();
    int synced = 0;

    for (final evt in pending) {
      try {
        await uploadAndSubmit(event: evt, isOfflineSubmission: true);
        await queue.markSyncedAndCleanupPhoto(evt.eventUuid, evt.localPhotoPath);
        synced += 1;
      } catch (e) {
        // Handle duplicate selfie path safely if previous upload succeeded before RPC drop
        if (e.toString().contains('already exists')) {
          try {
            final storagePath =
                '${evt.staffId}/${evt.assignmentId}/${evt.eventType}_${evt.eventUuid}.jpg';
            await client.rpc('submit_attendance_event', params: {
              'p_event_uuid': evt.eventUuid,
              'p_assignment_id': evt.assignmentId,
              'p_event_type': evt.eventType,
              'p_device_identifier_hash': evt.deviceIdentifierHash,
              'p_selfie_path': storagePath,
              'p_latitude': evt.latitude,
              'p_longitude': evt.longitude,
              'p_gps_accuracy_m': evt.gpsAccuracyM,
              'p_device_captured_at': evt.deviceCapturedAt,
              'p_is_offline': true,
            });
            await queue.markSyncedAndCleanupPhoto(evt.eventUuid, evt.localPhotoPath);
            synced += 1;
            continue;
          } catch (_) {}
        }
        await queue.markFailed(evt.eventUuid, e.toString());
      }
    }
    return synced;
  }
}
