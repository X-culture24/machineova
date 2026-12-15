import 'package:flutter/material.dart';

import 'offline/prefetch.dart';
import 'offline/sync.dart';
import 'screens/login.dart';
import 'screens/onboarding.dart';
import 'screens/splash.dart';
import 'screens/shell.dart';
import 'session.dart';
import 'theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  session.restore();
  runApp(const CheckinApp());
}

class CheckinApp extends StatefulWidget {
  const CheckinApp({super.key});
  @override
  State<CheckinApp> createState() => _CheckinAppState();
}

class _CheckinAppState extends State<CheckinApp> with WidgetsBindingObserver {
  bool? _onboarded;
  bool _splashDone = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    Onboarding.isDone().then((v) => setState(() => _onboarded = v));
    Future.delayed(splashDuration, () {
      if (mounted) setState(() => _splashDone = true);
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  /// Back in the foreground (often back in coverage): push queued records, refresh offline data.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && session.me != null) {
      inactivity.markUsed(); // counts as use for the inactivity wipe
      outbox.flush();
      prefetchForOffline();
    }
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Checkin',
      debugShowCheckedModeBanner: false,
      theme: buildTheme(),
      home: ListenableBuilder(
        listenable: session,
        builder: (context, _) {
          if (!_splashDone || session.restoring || _onboarded == null) return const SplashScreen();
          if (session.me == null) {
            if (_onboarded == false) return OnboardingScreen(onDone: () => setState(() => _onboarded = true));
            return const LoginScreen();
          }
          return const Shell();
        },
      ),
    );
  }
}
