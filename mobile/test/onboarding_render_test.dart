import 'dart:io';

import 'package:checkin_mobile/screens/onboarding.dart';
import 'package:checkin_mobile/screens/splash.dart';
import 'package:checkin_mobile/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

Future<void> _loadFont(String family, List<String> files) async {
  final l = FontLoader(family);
  for (final f in files) {
    l.addFont(File(f).readAsBytes().then((b) => ByteData.view(b.buffer)));
  }
  await l.load();
}

/// Renders the launch splash and the three onboarding pages on a 1080×2340 phone.
void main() {
  setUpAll(() => _loadFont('Lexend', [for (final w in [400, 500, 600, 700]) 'assets/fonts/Lexend-$w.ttf']));
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<void> shoot(WidgetTester t, Widget w, String name) async {
    t.view.physicalSize = const Size(1080, 2340);
    t.view.devicePixelRatio = 2.625;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(debugShowCheckedModeBanner: false, theme: buildTheme(), home: w));
    // Asset images decode outside the fake clock.
    for (var i = 0; i < 4; i++) {
      await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 200)));
      await t.pump(const Duration(milliseconds: 100));
    }
    await t.pumpAndSettle();
    await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/$name.png'));
  }

  testWidgets('splash', (t) => shoot(t, const SplashScreen(animate: false), 'splash'));
  for (var i = 0; i < 3; i++) {
    testWidgets('onboarding page ${i + 1}',
        (t) => shoot(t, OnboardingScreen(onDone: () {}, initialPage: i), 'onboarding-${i + 1}'));
  }
}
