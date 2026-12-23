import 'package:flutter_test/flutter_test.dart';
import 'package:thf_locum_attendance/core/geo_utils.dart';

void main() {
  group('GeoUtils', () {
    test('returns 0m for identical coordinates', () {
      expect(GeoUtils.haversineMeters(26.8467, 80.9462, 26.8467, 80.9462), 0);
    });

    test('computes ~111m for 0.001 degree latitude offset', () {
      final d = GeoUtils.haversineMeters(26.8467, 80.9462, 26.8477, 80.9462);
      expect(d, greaterThan(105));
      expect(d, lessThan(118));
    });

    test('validates inside 200m geofence with good accuracy', () {
      expect(
        GeoUtils.classifyGps(distanceMeters: 120, accuracyMeters: 15),
        'valid',
      );
    });

    test('flags outside geofence', () {
      expect(
        GeoUtils.classifyGps(distanceMeters: 350, accuracyMeters: 10),
        'outside_geofence',
      );
    });

    test('flags poor GPS accuracy', () {
      expect(
        GeoUtils.classifyGps(distanceMeters: 30, accuracyMeters: 150),
        'poor_accuracy',
      );
    });
  });
}
