import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../theme.dart';

/// First-run walkthrough (shown once, before sign-in).
class Onboarding {
  // v2: the photo walkthrough. Phones that saw the old illustrated one see this once.
  static const _key = 'onboarded_v2';

  static Future<bool> isDone() async {
    try {
      return (await SharedPreferences.getInstance()).getBool(_key) ?? false;
    } catch (_) {
      return true; // never trap the user on onboarding if storage misbehaves
    }
  }

  static Future<void> markDone() async {
    try {
      await (await SharedPreferences.getInstance()).setBool(_key, true);
    } catch (_) {}
  }
}

/// A headline in two weights: the key phrase bold and white, the rest light.
typedef Headline = List<(String text, bool strong)>;

class _Page {
  const _Page(this.image, this.panel, this.headline, this.body);
  final String image;

  /// The solid colour at the foot of the photo; the text shade fades into it.
  final Color panel;
  final Headline headline;
  final String body;
}

const _pages = [
  _Page(
      'assets/onboarding/onboarding-1.jpg',
      Color(0xFF7020BF),
      [
        ('Paper registers ', false),
        ('slowing your event', true),
        (' down?', false),
      ],
      'Long queues, lost sheets and names nobody can read should not hold up the day.'),
  _Page(
      'assets/onboarding/onboarding-2.jpg',
      Color(0xFF057756),
      [
        ('Scan an ID, ', false),
        ('check them in', true),
        (' in seconds', false),
      ],
      'Point the camera at any Kenyan ID, front or back. Checkin finds the person, even with no signal.'),
  _Page(
      'assets/onboarding/onboarding-3.jpg',
      Color(0xFF6F21BB),
      [
        ('See your ', false),
        ('turnout', true),
        (' as it ', false),
        ('happens', true),
      ],
      'Every check-in and every voter mobilized reaches the dashboard the moment you are back online.'),
];

/// Full-screen photos under a shade of each photo's own colour, with large
/// text. Shown before the first sign-in; Skip jumps to the last page.
class OnboardingScreen extends StatefulWidget {
  final VoidCallback onDone;
  final int initialPage;
  const OnboardingScreen({super.key, required this.onDone, this.initialPage = 0});

  @override
  State<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends State<OnboardingScreen> {
  late final _pager = PageController(initialPage: widget.initialPage);
  late int _page = widget.initialPage;

  bool get _last => _page == _pages.length - 1;

  @override
  void dispose() {
    _pager.dispose();
    super.dispose();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    for (final p in _pages) {
      precacheImage(AssetImage(p.image), context);
    }
  }

  void _go(int page) =>
      _pager.animateToPage(page, duration: const Duration(milliseconds: 350), curve: Curves.easeOutCubic);

  Future<void> _finish() async {
    await Onboarding.markDone();
    widget.onDone();
  }

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.paddingOf(context).bottom;
    return Scaffold(
      backgroundColor: _pages[_page].panel,
      body: Stack(fit: StackFit.expand, children: [
        PageView.builder(
          controller: _pager,
          itemCount: _pages.length,
          onPageChanged: (i) => setState(() => _page = i),
          itemBuilder: (_, i) => _Slide(page: _pages[i]),
        ),
        // Top: logo, progress, skip.
        SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(24, 10, 12, 0),
            child: Column(children: [
              Row(children: [
                Container(
                  width: 38,
                  height: 38,
                  padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(11)),
                  child: Image.asset('assets/brand/mark.png'),
                ),
                const SizedBox(width: 10),
                const Text('Checkin', style: TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w700)),
                const Spacer(),
                AnimatedOpacity(
                  opacity: _last ? 0 : 1,
                  duration: const Duration(milliseconds: 200),
                  child: TextButton(
                    key: const Key('onboarding-skip'),
                    onPressed: _last ? null : () => _go(_pages.length - 1),
                    style: TextButton.styleFrom(
                        foregroundColor: Colors.white,
                        textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 17, fontWeight: FontWeight.w600)),
                    child: const Text('Skip'),
                  ),
                ),
              ]),
              const SizedBox(height: 14),
              Padding(
                padding: const EdgeInsets.only(right: 12),
                child: Row(children: [
                  for (var i = 0; i < _pages.length; i++)
                    Expanded(
                      child: Semantics(
                        label: 'Page ${i + 1} of ${_pages.length}',
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 300),
                          height: 5,
                          margin: EdgeInsets.only(right: i < _pages.length - 1 ? 8 : 0),
                          decoration: BoxDecoration(
                            color: i <= _page ? Colors.white : Colors.white24,
                            borderRadius: BorderRadius.circular(3),
                          ),
                        ),
                      ),
                    ),
                ]),
              ),
            ]),
          ),
        ),
        // Bottom: the button.
        Positioned(
          left: 24,
          right: 24,
          bottom: bottom + 20,
          child: FilledButton(
            key: const Key('onboarding-next'),
            style: FilledButton.styleFrom(
              backgroundColor: Colors.white,
              foregroundColor: AppColors.ink,
              minimumSize: const Size.fromHeight(60),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
              textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 18, fontWeight: FontWeight.w700),
            ),
            onPressed: _last ? _finish : () => _go(_page + 1),
            child: Text(_last ? 'Get started' : 'Next'),
          ),
        ),
      ]),
    );
  }
}

class _Slide extends StatelessWidget {
  const _Slide({required this.page});
  final _Page page;

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.paddingOf(context).bottom;
    final c = page.panel;
    return Stack(fit: StackFit.expand, children: [
      ColoredBox(color: c),
      Image.asset(page.image, fit: BoxFit.cover, alignment: Alignment.topCenter),
      // The shade: dark at the top for the logo, then the photo's own colour behind the text.
      DecoratedBox(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            stops: const [0, 0.22, 0.42, 0.62, 1],
            colors: [
              const Color(0x99000000),
              const Color(0x1A000000),
              c.withValues(alpha: 0),
              c.withValues(alpha: .92),
              c
            ],
          ),
        ),
      ),
      Positioned(
        left: 28,
        right: 28,
        bottom: bottom + 112,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text.rich(
            TextSpan(children: [
              for (final (t, strong) in page.headline)
                TextSpan(
                  text: t,
                  style: TextStyle(
                      fontWeight: strong ? FontWeight.w700 : FontWeight.w400,
                      color: strong ? Colors.white : Colors.white70),
                ),
            ]),
            style: const TextStyle(fontFamily: fontFamily, fontSize: 36, height: 1.12, letterSpacing: -0.8),
          ),
          const SizedBox(height: 16),
          Text(page.body, style: const TextStyle(color: Colors.white70, fontSize: 17, height: 1.45)),
        ]),
      ),
    ]);
  }
}
