import 'package:flutter/material.dart';

import '../theme.dart';

/// How long the splash stays at launch, at least (the session may take longer).
const splashDuration = Duration(milliseconds: 2400);

/// The first screen on every launch: the MachineNova logo beating like a
/// heart on white, before onboarding or sign-in.
class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key, this.animate = true});

  /// False in tests and screenshots, which need a still frame.
  final bool animate;

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> with SingleTickerProviderStateMixin {
  late final _beat = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100));

  // lub-dub: up, settle, a smaller second beat, then rest.
  late final _scale = TweenSequence<double>([
    TweenSequenceItem(tween: Tween(begin: 1.0, end: 1.14).chain(CurveTween(curve: Curves.easeOut)), weight: 14),
    TweenSequenceItem(tween: Tween(begin: 1.14, end: 0.97).chain(CurveTween(curve: Curves.easeIn)), weight: 14),
    TweenSequenceItem(tween: Tween(begin: 0.97, end: 1.08).chain(CurveTween(curve: Curves.easeOut)), weight: 12),
    TweenSequenceItem(tween: Tween(begin: 1.08, end: 1.0).chain(CurveTween(curve: Curves.easeInOut)), weight: 20),
    TweenSequenceItem(tween: ConstantTween(1.0), weight: 40),
  ]).animate(_beat);

  @override
  void initState() {
    super.initState();
    if (widget.animate) _beat.repeat();
  }

  @override
  void dispose() {
    _beat.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: Colors.white,
        body: SafeArea(
          child: Column(children: [
            const Spacer(flex: 5),
            Center(
              child: ScaleTransition(
                scale: _scale,
                child: Image.asset('assets/brand/logo.png', width: 230, semanticLabel: 'MachineNova'),
              ),
            ),
            const Spacer(flex: 4),
            const Text('Checkin',
                style: TextStyle(color: AppColors.ink, fontSize: 17, fontWeight: FontWeight.w700, letterSpacing: 0.3)),
            const SizedBox(height: 4),
            const Text('Event check-in and mobilization',
                style:
                    TextStyle(color: AppColors.muted, fontSize: 15, fontWeight: FontWeight.w500, letterSpacing: 0.3)),
            const SizedBox(height: 28),
          ]),
        ),
      );
}
