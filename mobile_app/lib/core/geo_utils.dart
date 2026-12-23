import 'dart:math';

class GeoUtils {
  static double haversineMeters(
    double lat1,
    double lon1,
    double lat2,
    double lon2,
  ) {
    const earthRadius = 6371000.0;
    final dLat = _toRadians(lat2 - lat1);
    final dLon = _toRadians(lon2 - lon1);
    final a = sin(dLat / 2) * sin(dLat / 2) +
        cos(_toRadians(lat1)) *
            cos(_toRadians(lat2)) *
            sin(dLon / 2) *
            sin(dLon / 2);
    final c = 2 * atan2(sqrt(a), sqrt(max(0.0, 1.0 - a)));
    return double.parse((earthRadius * c).toStringAsFixed(2));
  }

  static double _toRadians(double deg) => deg * pi / 180.0;

  static String classifyGps({
    required double? distanceMeters,
    required double? accuracyMeters,
    double geofenceRadius = 200.0,
    double maxAccuracy = 100.0,
  }) {
    if (distanceMeters == null) return 'unavailable';
    if (accuracyMeters != null && accuracyMeters > maxAccuracy) {
      return 'poor_accuracy';
    }
    return distanceMeters <= geofenceRadius ? 'valid' : 'outside_geofence';
  }
}
