import { describe, expect, it } from "vitest";
import { classifyGpsStatus, haversineMeters } from "./geo";

describe("Haversine & GPS Validation", () => {
  it("returns 0 metres for identical coordinates", () => {
    expect(haversineMeters(26.8467, 80.9462, 26.8467, 80.9462)).toBe(0);
  });

  it("computes ~111m for 0.001 degree latitude offset", () => {
    const d = haversineMeters(26.8467, 80.9462, 26.8477, 80.9462);
    expect(d).toBeGreaterThan(105);
    expect(d).toBeLessThan(118);
  });

  it("classifies valid GPS within 200m and good accuracy", () => {
    expect(classifyGpsStatus(150, 15, 200, 100)).toBe("valid");
  });

  it("flags GPS outside 200m geofence", () => {
    expect(classifyGpsStatus(250, 15, 200, 100)).toBe("outside_geofence");
  });

  it("flags poor GPS accuracy", () => {
    expect(classifyGpsStatus(50, 180, 200, 100)).toBe("poor_accuracy");
  });

  it("flags unavailable GPS when distance is null", () => {
    expect(classifyGpsStatus(null, null)).toBe("unavailable");
  });
});
