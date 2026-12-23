class StaffInfo {
  final String id;
  final String locumId;
  final String fullName;
  final String? email;
  final String? mobileNumber;
  final String designation;
  final String? programme;
  final String? projectId;
  final String accountStatus;
  final bool mustChangePassword;

  const StaffInfo({
    required this.id,
    required this.locumId,
    required this.fullName,
    this.email,
    this.mobileNumber,
    required this.designation,
    this.programme,
    this.projectId,
    required this.accountStatus,
    required this.mustChangePassword,
  });

  factory StaffInfo.fromJson(Map<String, dynamic> json) => StaffInfo(
        id: json['id'] as String,
        locumId: json['locum_id'] as String,
        fullName: json['full_name'] as String,
        email: json['email'] as String?,
        mobileNumber: json['mobile_number'] as String?,
        designation: (json['designation'] as String?) ?? 'Locum Staff',
        programme: json['programme'] as String?,
        projectId: json['project_id'] as String?,
        accountStatus: (json['account_status'] as String?) ?? 'active',
        mustChangePassword: (json['must_change_password'] as bool?) ?? false,
      );
}

class DutyAssignmentModel {
  final String id;
  final String staffId;
  final String projectId;
  final String assignmentDate;
  final String? districtName;
  final String? blockName;
  final String? villageName;
  final double? villageLat;
  final double? villageLng;
  final int geofenceRadiusM;
  final String? vehicleNumber;
  final String expectedInTime;
  final String expectedOutTime;
  final String status;
  final String? remarks;

  const DutyAssignmentModel({
    required this.id,
    required this.staffId,
    required this.projectId,
    required this.assignmentDate,
    this.districtName,
    this.blockName,
    this.villageName,
    this.villageLat,
    this.villageLng,
    this.geofenceRadiusM = 200,
    this.vehicleNumber,
    required this.expectedInTime,
    required this.expectedOutTime,
    required this.status,
    this.remarks,
  });
}

class OfflineAttendanceEvent {
  final String eventUuid;
  final String assignmentId;
  final String staffId;
  final String eventType; // clock_in | clock_out
  final String deviceIdentifierHash;
  final String deviceCapturedAt;
  final double? latitude;
  final double? longitude;
  final double? gpsAccuracyM;
  final String localPhotoPath;
  final String syncStatus; // pending | synced | failed
  final int retryCount;
  final String? lastError;

  const OfflineAttendanceEvent({
    required this.eventUuid,
    required this.assignmentId,
    required this.staffId,
    required this.eventType,
    required this.deviceIdentifierHash,
    required this.deviceCapturedAt,
    this.latitude,
    this.longitude,
    this.gpsAccuracyM,
    required this.localPhotoPath,
    required this.syncStatus,
    this.retryCount = 0,
    this.lastError,
  });

  Map<String, dynamic> toMap() => {
        'event_uuid': eventUuid,
        'assignment_id': assignmentId,
        'staff_id': staffId,
        'event_type': eventType,
        'device_identifier_hash': deviceIdentifierHash,
        'device_captured_at': deviceCapturedAt,
        'latitude': latitude,
        'longitude': longitude,
        'gps_accuracy_m': gpsAccuracyM,
        'local_photo_path': localPhotoPath,
        'sync_status': syncStatus,
        'retry_count': retryCount,
        'last_error': lastError,
      };

  factory OfflineAttendanceEvent.fromMap(Map<String, dynamic> map) =>
      OfflineAttendanceEvent(
        eventUuid: map['event_uuid'] as String,
        assignmentId: map['assignment_id'] as String,
        staffId: map['staff_id'] as String,
        eventType: map['event_type'] as String,
        deviceIdentifierHash: map['device_identifier_hash'] as String,
        deviceCapturedAt: map['device_captured_at'] as String,
        latitude: (map['latitude'] as num?)?.toDouble(),
        longitude: (map['longitude'] as num?)?.toDouble(),
        gpsAccuracyM: (map['gps_accuracy_m'] as num?)?.toDouble(),
        localPhotoPath: map['local_photo_path'] as String,
        syncStatus: map['sync_status'] as String,
        retryCount: (map['retry_count'] as int?) ?? 0,
        lastError: map['last_error'] as String?,
      );
}
