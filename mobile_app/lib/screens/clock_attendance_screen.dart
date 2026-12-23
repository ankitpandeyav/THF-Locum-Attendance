import 'dart:io';

import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:geolocator/geolocator.dart';
import 'package:go_router/go_router.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:uuid/uuid.dart';

import '../core/geo_utils.dart';
import '../core/theme.dart';
import '../models/models.dart';
import '../providers/app_providers.dart';

/// Live front-camera selfie capture + GPS + accuracy + online/offline submission.
/// Gallery images are NEVER permitted.
class ClockAttendanceScreen extends ConsumerStatefulWidget {
  final String eventType; // 'clock_in' | 'clock_out'
  final String assignmentId;
  final double? villageLat;
  final double? villageLng;
  final int geofenceRadiusM;

  const ClockAttendanceScreen({
    super.key,
    required this.eventType,
    required this.assignmentId,
    this.villageLat,
    this.villageLng,
    this.geofenceRadiusM = 200,
  });

  @override
  ConsumerState<ClockAttendanceScreen> createState() => _ClockAttendanceScreenState();
}

class _ClockAttendanceScreenState extends ConsumerState<ClockAttendanceScreen> {
  CameraController? _cameraController;
  bool _initializing = true;
  bool _submitting = false;
  Position? _position;
  double? _distanceMeters;
  String? _statusMessage;

  @override
  void initState() {
    super.initState();
    _initCameraAndGps();
  }

  Future<void> _initCameraAndGps() async {
    try {
      final cameras = await availableCameras();
      final frontCam = cameras.firstWhere(
        (c) => c.lensDirection == CameraLensDirection.front,
        orElse: () => cameras.first,
      );
      _cameraController = CameraController(frontCam, ResolutionPreset.medium, enableAudio: false);
      await _cameraController!.initialize();

      await _captureGps();
    } catch (e) {
      _statusMessage = 'Camera or GPS permission required: $e';
    } finally {
      if (mounted) setState(() => _initializing = false);
    }
  }

  Future<void> _captureGps() async {
    final perm = await Geolocator.checkPermission();
    LocationPermission granted = perm;
    if (perm == LocationPermission.denied) {
      granted = await Geolocator.requestPermission();
    }
    if (granted == LocationPermission.denied || granted == LocationPermission.deniedForever) {
      setState(() => _statusMessage = 'GPS permission denied — event will be flagged for review.');
      return;
    }

    final pos = await Geolocator.getCurrentPosition(
      locationSettings: const LocationSettings(accuracy: LocationAccuracy.high),
    );
    double? dist;
    if (widget.villageLat != null && widget.villageLng != null) {
      dist = GeoUtils.haversineMeters(
        widget.villageLat!,
        widget.villageLng!,
        pos.latitude,
        pos.longitude,
      );
    }
    setState(() {
      _position = pos;
      _distanceMeters = dist;
    });
  }

  Future<void> _captureAndSubmit() async {
    if (_cameraController == null || !_cameraController!.value.isInitialized) return;
    setState(() {
      _submitting = true;
      _statusMessage = null;
    });

    try {
      final staff = await ref.read(authServiceProvider).fetchCurrentStaff();
      if (staff == null) throw Exception('Staff profile unavailable');

      final identity = await ref.read(deviceServiceProvider).getIdentity();
      final shot = await _cameraController!.takePicture();

      // Persist selfie locally inside app documents folder (retained until server confirms sync)
      final docsDir = await getApplicationDocumentsDirectory();
      final eventUuid = const Uuid().v4();
      final savedPath = p.join(docsDir.path, 'selfies', '${widget.eventType}_$eventUuid.jpg');
      await Directory(p.dirname(savedPath)).create(recursive: true);
      await File(shot.path).copy(savedPath);

      final event = OfflineAttendanceEvent(
        eventUuid: eventUuid,
        assignmentId: widget.assignmentId,
        staffId: staff.id,
        eventType: widget.eventType,
        deviceIdentifierHash: identity.identifierHash,
        deviceCapturedAt: DateTime.now().toUtc().toIso8601String(),
        latitude: _position?.latitude,
        longitude: _position?.longitude,
        gpsAccuracyM: _position?.accuracy,
        localPhotoPath: savedPath,
        syncStatus: 'pending',
      );

      final syncService = ref.read(syncServiceProvider);
      final queue = ref.read(offlineQueueProvider);

      if (await syncService.hasNetwork()) {
        try {
          final res = await syncService.uploadAndSubmit(
            event: event,
            isOfflineSubmission: false,
          );
          // Delete local copy only after server confirms success
          final localFile = File(savedPath);
          if (await localFile.exists()) await localFile.delete();
          if (!mounted) return;
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(
              content: Text(
                '${widget.eventType == 'clock_in' ? 'Clock IN' : 'Clock OUT'} saved (${res['attendance_status']}).',
              ),
            ),
          );
          context.pop();
          return;
        } catch (_) {
          // Fall back safely to encrypted offline queue
        }
      }

      await queue.enqueue(event);
      ref.invalidate(pendingSyncCountProvider);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Saved offline securely. Will auto-sync when internet returns.'),
        ),
      );
      context.pop();
    } catch (e) {
      if (mounted) setState(() => _statusMessage = 'Submission error: $e');
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  void dispose() {
    _cameraController?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isClockIn = widget.eventType == 'clock_in';
    final gpsClass = GeoUtils.classifyGps(
      distanceMeters: _distanceMeters,
      accuracyMeters: _position?.accuracy,
      geofenceRadius: widget.geofenceRadiusM.toDouble(),
    );

    return Scaffold(
      appBar: AppBar(title: Text(isClockIn ? 'Clock IN — Live Selfie' : 'Clock OUT — Live Selfie')),
      body: _initializing
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                Expanded(
                  child: _cameraController != null && _cameraController!.value.isInitialized
                      ? CameraPreview(_cameraController!)
                      : const Center(child: Text('Front camera unavailable')),
                ),
                Container(
                  width: double.infinity,
                  color: Colors.white,
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            _position == null
                                ? 'GPS: Unavailable'
                                : 'GPS Accuracy: ${_position!.accuracy.toStringAsFixed(0)} m',
                            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                          ),
                          Chip(
                            label: Text(
                              gpsClass.toUpperCase().replaceAll('_', ' '),
                              style: const TextStyle(fontSize: 10, color: Colors.white),
                            ),
                            backgroundColor: gpsClass == 'valid' ? ThfColors.success : ThfColors.warning,
                          ),
                        ],
                      ),
                      if (_distanceMeters != null)
                        Text(
                          'Distance from village: ${_distanceMeters!.toStringAsFixed(0)} m (radius ${widget.geofenceRadiusM} m)',
                          style: const TextStyle(fontSize: 12, color: ThfColors.textSecondary),
                        ),
                      if (_statusMessage != null) ...[
                        const SizedBox(height: 6),
                        Text(_statusMessage!, style: const TextStyle(color: ThfColors.danger, fontSize: 12)),
                      ],
                      const SizedBox(height: 12),
                      ElevatedButton.icon(
                        style: ElevatedButton.styleFrom(
                          backgroundColor: isClockIn ? ThfColors.success : ThfColors.danger,
                        ),
                        onPressed: _submitting ? null : _captureAndSubmit,
                        icon: _submitting
                            ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                            : const Icon(Icons.camera_alt),
                        label: Text(isClockIn ? 'Capture Selfie & Clock IN' : 'Capture Selfie & Clock OUT'),
                      ),
                    ],
                  ),
                ),
              ],
            ),
    );
  }
}
