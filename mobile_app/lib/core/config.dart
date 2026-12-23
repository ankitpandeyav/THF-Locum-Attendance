class AppConfig {
  static const String supabaseUrl = String.fromEnvironment(
    'SUPABASE_URL',
    defaultValue: 'https://YOUR_PROJECT_REF.supabase.co',
  );

  static const String supabasePublishableKey = String.fromEnvironment(
    'SUPABASE_PUBLISHABLE_KEY',
    defaultValue: '',
  );

  static const String selfieBucket = 'attendance-selfies';
  static const double defaultGeofenceMeters = 200.0;
  static const double maxGpsAccuracyMeters = 100.0;
}
