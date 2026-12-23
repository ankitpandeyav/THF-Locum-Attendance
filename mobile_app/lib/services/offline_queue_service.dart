import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:sqflite_sqlcipher/sqflite.dart';

import '../models/models.dart';

class OfflineQueueService {
  static const _secureStorage = FlutterSecureStorage();
  static const _dbKeyName = 'thf_sqlite_cipher_key';
  static Database? _db;

  Future<String> _getOrCreateDbPassword() async {
    String? key = await _secureStorage.read(key: _dbKeyName);
    if (key == null || key.isEmpty) {
      final rnd = Random.secure();
      final bytes = List<int>.generate(32, (_) => rnd.nextInt(256));
      key = base64UrlEncode(bytes);
      await _secureStorage.write(key: _dbKeyName, value: key);
    }
    return key;
  }

  Future<Database> _getDb() async {
    if (_db != null && _db!.isOpen) return _db!;
    final dir = await getApplicationDocumentsDirectory();
    final dbPath = p.join(dir.path, 'thf_offline_attendance.db');
    final password = await _getOrCreateDbPassword();

    _db = await openDatabase(
      dbPath,
      password: password,
      version: 1,
      onCreate: (db, _) async {
        await db.execute('''
          CREATE TABLE offline_events (
            event_uuid TEXT PRIMARY KEY,
            assignment_id TEXT NOT NULL,
            staff_id TEXT NOT NULL,
            event_type TEXT NOT NULL,
            device_identifier_hash TEXT NOT NULL,
            device_captured_at TEXT NOT NULL,
            latitude REAL,
            longitude REAL,
            gps_accuracy_m REAL,
            local_photo_path TEXT NOT NULL,
            sync_status TEXT NOT NULL,
            retry_count INTEGER NOT NULL DEFAULT 0,
            last_error TEXT
          )
        ''');
      },
    );
    return _db!;
  }

  Future<void> enqueue(OfflineAttendanceEvent event) async {
    final db = await _getDb();
    await db.insert(
      'offline_events',
      event.toMap(),
      conflictAlgorithm: ConflictAlgorithm.ignore,
    );
  }

  Future<List<OfflineAttendanceEvent>> getPendingEvents() async {
    final db = await _getDb();
    final rows = await db.query(
      'offline_events',
      where: 'sync_status IN (?, ?)',
      whereArgs: ['pending', 'failed'],
      orderBy: 'device_captured_at ASC',
    );
    return rows.map(OfflineAttendanceEvent.fromMap).toList();
  }

  Future<int> pendingCount() async {
    final db = await _getDb();
    final res = await db.rawQuery(
      "SELECT COUNT(*) as c FROM offline_events WHERE sync_status IN ('pending','failed')",
    );
    return (res.first['c'] as int?) ?? 0;
  }

  /// Marks synced ONLY after server confirms upload + DB record creation.
  /// Deletes local photo copy only at that safe point.
  Future<void> markSyncedAndCleanupPhoto(String eventUuid, String photoPath) async {
    final db = await _getDb();
    await db.update(
      'offline_events',
      {'sync_status': 'synced', 'last_error': null},
      where: 'event_uuid = ?',
      whereArgs: [eventUuid],
    );
    try {
      final f = File(photoPath);
      if (await f.exists()) {
        await f.delete();
      }
    } catch (_) {
      // Safe to leave for next cleanup cycle
    }
  }

  Future<void> markFailed(String eventUuid, String error) async {
    final db = await _getDb();
    await db.rawUpdate(
      '''
      UPDATE offline_events
      SET sync_status = 'failed',
          retry_count = retry_count + 1,
          last_error = ?
      WHERE event_uuid = ?
      ''',
      [error, eventUuid],
    );
  }
}
