import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:device_info_plus/device_info_plus.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:package_info_plus/package_info_plus.dart';

class DeviceIdentity {
  final String identifierHash;
  final String platform;
  final String model;
  final String osVersion;
  final String appVersion;

  const DeviceIdentity({
    required this.identifierHash,
    required this.platform,
    required this.model,
    required this.osVersion,
    required this.appVersion,
  });
}

class DeviceService {
  static const _storage = FlutterSecureStorage();
  static const _installSecretKey = 'thf_device_install_secret';

  Future<DeviceIdentity> getIdentity() async {
    String? secret = await _storage.read(key: _installSecretKey);
    if (secret == null || secret.isEmpty) {
      final rnd = Random.secure();
      final bytes = List<int>.generate(32, (_) => rnd.nextInt(256));
      secret = base64UrlEncode(bytes);
      await _storage.write(key: _installSecretKey, value: secret);
    }

    final deviceInfo = DeviceInfoPlugin();
    final pkgInfo = await PackageInfo.fromPlatform();
    String platform = 'android';
    String model = 'Unknown';
    String osVersion = '';
    String rawHw = '';

    if (Platform.isAndroid) {
      final info = await deviceInfo.androidInfo;
      platform = 'android';
      model = '${info.manufacturer} ${info.model}';
      osVersion = 'Android ${info.version.release}';
      rawHw = '${info.id}|${info.fingerprint}|${info.hardware}';
    } else if (Platform.isIOS) {
      final info = await deviceInfo.iosInfo;
      platform = 'ios';
      model = info.utsname.machine;
      osVersion = 'iOS ${info.systemVersion}';
      rawHw = info.identifierForVendor ?? '';
    } else {
      platform = 'web';
      model = 'Desktop';
    }

    final digest = sha256.convert(utf8.encode('$secret|$rawHw')).toString();
    return DeviceIdentity(
      identifierHash: digest,
      platform: platform,
      model: model,
      osVersion: osVersion,
      appVersion: pkgInfo.version,
    );
  }
}
