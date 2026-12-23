export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return Math.round(R * c * 100) / 100;
}

export function classifyGpsStatus(
  distanceMeters: number | null,
  accuracyMeters: number | null,
  geofenceRadiusMeters = 200,
  maxAccuracyMeters = 100,
): "valid" | "outside_geofence" | "poor_accuracy" | "unavailable" {
  if (distanceMeters === null) return "unavailable";
  if (accuracyMeters !== null && accuracyMeters > maxAccuracyMeters) return "poor_accuracy";
  return distanceMeters <= geofenceRadiusMeters ? "valid" : "outside_geofence";
}
