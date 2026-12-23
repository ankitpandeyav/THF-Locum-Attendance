import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:supabase_flutter/supabase_flutter.dart';

import '../core/config.dart';
import '../models/models.dart';
import 'device_service.dart';

class AuthResult {
  final bool ok;
  final String? error;
  final bool mustChangePassword;
  final bool deviceBlocked;

  const AuthResult({
    required this.ok,
    this.error,
    this.mustChangePassword = false,
    this.deviceBlocked = false,
  });
}

class AuthService {
  final SupabaseClient client;
  final DeviceService deviceService;

  AuthService({required this.client, required this.deviceService});

  Future<AuthResult> signInWithLocumId(String locumId, String password) async {
    final uri = Uri.parse('${AppConfig.supabaseUrl}/functions/v1/locum-login');
    final res = await http.post(
      uri,
      headers: {
        'Content-Type': 'application/json',
        'apikey': AppConfig.supabasePublishableKey,
      },
      body: jsonEncode({
        'locum_id': locumId.trim().toUpperCase(),
        'password': password,
      }),
    );

    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode != 200 || body['session'] == null) {
      return AuthResult(
        ok: false,
        error: (body['error'] as String?) ?? 'Invalid Locum ID or password.',
      );
    }

    final sessionMap = body['session'] as Map<String, dynamic>;
    await client.auth.setSession(sessionMap['refresh_token'] as String);

    // One-device binding verification
    final identity = await deviceService.getIdentity();
    final deviceRes = await client.rpc('register_or_verify_device', params: {
      'p_device_identifier_hash': identity.identifierHash,
      'p_platform': identity.platform,
      'p_device_model': identity.model,
      'p_os_version': identity.osVersion,
      'p_app_version': identity.appVersion,
    });

    final deviceMap = Map<String, dynamic>.from(deviceRes as Map);
    if (deviceMap['ok'] != true) {
      return AuthResult(
        ok: false,
        deviceBlocked: true,
        error: (deviceMap['message'] as String?) ??
            'This account is registered to another device. Contact Admin.',
      );
    }

    final profile = body['profile'] as Map<String, dynamic>?;
    return AuthResult(
      ok: true,
      mustChangePassword: (profile?['must_change_password'] as bool?) ?? false,
    );
  }

  Future<StaffInfo?> fetchCurrentStaff() async {
    final res = await client.rpc('get_my_context');
    if (res == null) return null;
    final map = Map<String, dynamic>.from(res as Map);
    final staffJson = map['staff'];
    if (staffJson == null) return null;
    return StaffInfo.fromJson(Map<String, dynamic>.from(staffJson as Map));
  }

  Future<void> changePassword(String newPassword) async {
    await client.auth.updateUser(UserAttributes(password: newPassword));
    final staff = await fetchCurrentStaff();
    if (staff != null) {
      await client
          .from('staff')
          .update({'must_change_password': false})
          .eq('id', staff.id);
    }
  }

  Future<void> signOut() async {
    await client.auth.signOut();
  }
}
