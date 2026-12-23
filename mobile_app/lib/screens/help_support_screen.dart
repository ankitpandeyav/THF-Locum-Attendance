import 'package:flutter/material.dart';

class HelpSupportScreen extends StatelessWidget {
  const HelpSupportScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Help & Support')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: const [
          Card(
            child: ListTile(
              leading: Icon(Icons.gps_fixed),
              title: Text('GPS Outside Geofence?'),
              subtitle: Text('Stand in an open area near your assigned MMU village. If rural GPS remains weak, your attendance is safely recorded as an exception for PM review.'),
            ),
          ),
          Card(
            child: ListTile(
              leading: Icon(Icons.cloud_off),
              title: Text('No Internet Connection?'),
              subtitle: Text('Your selfie and GPS are encrypted and stored locally on this phone. They sync automatically once connectivity returns.'),
            ),
          ),
          Card(
            child: ListTile(
              leading: Icon(Icons.smartphone),
              title: Text('Changed Your Phone?'),
              subtitle: Text('Each Locum ID is bound to one active device. Contact your Project Coordinator or THF Admin to authorize a device replacement.'),
            ),
          ),
          Card(
            child: ListTile(
              leading: Icon(Icons.edit_calendar),
              title: Text('Missed Clock IN or OUT?'),
              subtitle: Text('Submit a Correction Request from the Dashboard. Your assigned Project Manager will review and approve it.'),
            ),
          ),
        ],
      ),
    );
  }
}
