import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import '../models/models.dart';
import '../services/auth_service.dart';
import '../services/device_service.dart';
import '../services/offline_queue_service.dart';
import '../services/sync_service.dart';

final supabaseClientProvider = Provider<SupabaseClient>(
  (_) => Supabase.instance.client,
);

final deviceServiceProvider = Provider<DeviceService>((_) => DeviceService());

final offlineQueueProvider = Provider<OfflineQueueService>(
  (_) => OfflineQueueService(),
);

final syncServiceProvider = Provider<SyncService>(
  (ref) => SyncService(
    client: ref.watch(supabaseClientProvider),
    queue: ref.watch(offlineQueueProvider),
  ),
);

final authServiceProvider = Provider<AuthService>(
  (ref) => AuthService(
    client: ref.watch(supabaseClientProvider),
    deviceService: ref.watch(deviceServiceProvider),
  ),
);

final currentStaffProvider = FutureProvider<StaffInfo?>((ref) async {
  return ref.watch(authServiceProvider).fetchCurrentStaff();
});

final pendingSyncCountProvider = FutureProvider<int>((ref) async {
  return ref.watch(offlineQueueProvider).pendingCount();
});
