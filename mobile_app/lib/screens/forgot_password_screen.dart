import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class ForgotPasswordScreen extends StatefulWidget {
  const ForgotPasswordScreen({super.key});

  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  final _emailCtrl = TextEditingController();
  bool _sending = false;
  String? _status;

  @override
  void dispose() {
    _emailCtrl.dispose();
    super.dispose();
  }

  Future<void> _sendReset() async {
    setState(() {
      _sending = true;
      _status = null;
    });
    try {
      await Supabase.instance.client.auth.resetPasswordForEmail(_emailCtrl.text.trim());
    } catch (_) {
      // Keep generic message to prevent account enumeration
    } finally {
      if (mounted) {
        setState(() {
          _sending = false;
          _status = 'If this email is registered, a password reset link has been sent.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Forgot Password')),
      body: Padding(
        padding: const EdgeInsets.all(20),
        child: Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text('Enter your registered email address or contact your Admin for a temporary password reset.'),
                const SizedBox(height: 16),
                TextField(
                  controller: _emailCtrl,
                  keyboardType: TextInputType.emailAddress,
                  decoration: const InputDecoration(labelText: 'Registered Email'),
                ),
                const SizedBox(height: 16),
                ElevatedButton(
                  onPressed: _sending ? null : _sendReset,
                  child: const Text('Send Reset Link'),
                ),
                if (_status != null) ...[
                  const SizedBox(height: 12),
                  Text(_status!, style: const TextStyle(fontSize: 12, color: Colors.green)),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
