#!/usr/bin/env bash
# Generates the Android/iOS platform folders (not committed) and applies Checkin's native config.
# Safe to re-run. Uses perl for edits so it behaves the same on macOS and Linux.
set -euo pipefail
cd "$(dirname "$0")"

flutter create . --project-name checkin_mobile --org com.machinenova --platforms=android,ios
flutter pub get
# flutter create adds a template counter-app test that doesn't apply to this app.
rm -f test/widget_test.dart

# edit FILE PERL-EXPR — in-place, whole-file regex edit.
edit() { perl -0pi -e "$2" "$1"; }

# ---------------- Android ----------------
manifest=android/app/src/main/AndroidManifest.xml

# Permissions: camera (Scan ID), network.
for perm in CAMERA INTERNET; do
  grep -q "android.permission.$perm\"" "$manifest" ||
    edit "$manifest" "s#(\\s*)<application#\$1<uses-permission android:name=\"android.permission.$perm\" />\$1<application#"
done

# Scanning is optional. Replace plugin declarations that require a camera.
grep -Fq 'xmlns:tools=' "$manifest" ||
  edit "$manifest" 's#<manifest #<manifest xmlns:tools="http://schemas.android.com/tools" #'
for feature in camera camera.any camera.autofocus microphone; do
  grep -q "android.hardware.$feature\"" "$manifest" ||
    edit "$manifest" "s#(\\s*)<application#\$1<uses-feature android:name=\"android.hardware.$feature\" android:required=\"false\" tools:node=\"replace\" />\$1<application#"
done
edit "$manifest" 's#(<uses-feature android:name="android\.hardware\.(?:camera(?:\.any|\.autofocus)?|microphone)" android:required="false") />#$1 tools:node="replace" />#g'

# App name; cleartext HTTP only matters for local dev against http:// APIs.
edit "$manifest" 's#android:label="checkin_mobile"#android:label="Checkin"#'
grep -q 'android:usesCleartextTraffic' "$manifest" ||
  edit "$manifest" 's#<application#<application android:usesCleartextTraffic="true"#'

# Offline data is encrypted with a device-bound key; don't ship the ciphertext to cloud backups.
grep -q 'android:allowBackup' "$manifest" ||
  edit "$manifest" 's#<application#<application android:allowBackup="false" android:fullBackupContent="false"#'

# Keep the Android minimum supported by the current Flutter engine.
gradle=$(ls android/app/build.gradle* | head -1)
edit "$gradle" 's/minSdk(Version)?\s*=?\s*23/minSdk = flutter.minSdkVersion/'

# MainActivity: FLAG_SECURE (no screenshots / recents preview).
main=$(find android/app/src/main -name 'MainActivity.kt' | head -1)
package=$(sed -n 's/^package \(.*\)$/\1/p' "$main")
sed "s/__PACKAGE__/$package/" android_template/MainActivity.kt > "$main"

# Release minification rules (ML Kit optional scripts).
cp android_template/proguard-rules.pro android/app/proguard-rules.pro
grep -q 'proguard-rules.pro' "$gradle" ||
  edit "$gradle" 's#(release \{\n)#$1            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")\n#'

# ID scanning uses the ML Kit copies in Google Play services instead of bundling its own
# (about 16 MB smaller APKs; same API). Play services fetches the models, asked for at install.
grep -q 'play-services-mlkit-text-recognition' "$gradle" || cat >> "$gradle" <<'GRADLE'

// ID scanning uses the ML Kit copies inside Google Play services instead of bundling its own
// (about 16 MB less per APK). Same API, so the Flutter plugins work unchanged. Play services
// fetches the models once; the manifest's DEPENDENCIES entry asks for them at install time.
configurations.all {
    exclude(group = "com.google.mlkit", module = "text-recognition")
    exclude(group = "com.google.mlkit", module = "barcode-scanning")
}

dependencies {
    implementation("com.google.android.gms:play-services-mlkit-text-recognition:19.0.1")
    implementation("com.google.android.gms:play-services-mlkit-barcode-scanning:18.3.1")
}
GRADLE
grep -q 'com.google.mlkit.vision.DEPENDENCIES' "$manifest" ||
  edit "$manifest" 's#(\s*)</application>#$1    <meta-data android:name="com.google.mlkit.vision.DEPENDENCIES" android:value="ocr,barcode" />$1</application>#'

# Low-end phones (as in the SDICS Field app): one APK with compressed native
# libraries, code/resource shrinking, a larger heap, and Skia/OpenGL instead of Impeller/Vulkan
# (Vulkan drivers on budget Android 10/11 phones crash or render badly).
grep -q 'abiFilters' "$gradle" ||
  edit "$gradle" 's#(versionName = flutter\.versionName\n)#$1        ndk {\n            abiFilters.clear()\n            abiFilters += listOf("armeabi-v7a", "arm64-v8a", "x86_64")\n        }\n#'
edit "$gradle" 's/abiFilters \+= listOf\("armeabi-v7a", "arm64-v8a"\)/abiFilters += listOf("armeabi-v7a", "arm64-v8a", "x86_64")/'
grep -q 'isMinifyEnabled' "$gradle" ||
  edit "$gradle" 's#(signingConfig = signingConfigs\.getByName\("debug"\)\n)#$1            isMinifyEnabled = true\n            isShrinkResources = true\n#'
grep -q 'useLegacyPackaging' "$gradle" ||
  edit "$gradle" 's#(\n    buildTypes \{)#\n    packaging {\n        jniLibs {\n            useLegacyPackaging = true\n        }\n    }\n$1#'
grep -q 'android:largeHeap' "$manifest" ||
  edit "$manifest" 's#<application#<application android:largeHeap="true"#'
grep -q 'EnableImpeller' "$manifest" ||
  edit "$manifest" 's#(\s*)</application>#$1    <meta-data android:name="io.flutter.embedding.android.EnableImpeller" android:value="false" />$1</application>#'

# ---------------- iOS ----------------
plist=ios/Runner/Info.plist
grep -q NSCameraUsageDescription "$plist" ||
  edit "$plist" 's#<dict>#<dict>\n\t<key>NSCameraUsageDescription</key>\n\t<string>Scan voter ID cards to read the ID number.</string>#'
grep -q NSPhotoLibraryUsageDescription "$plist" ||
  edit "$plist" 's#<dict>#<dict>\n\t<key>NSPhotoLibraryUsageDescription</key>\n\t<string>Read the ID number from a photo of an ID card.</string>#'
# ML Kit (on-device ID reading) needs iOS 15.5+.
podfile=ios/Podfile
[ -f "$podfile" ] && edit "$podfile" "s/^#?\s*platform :ios, '[0-9.]+'/platform :ios, '15.5'/m"
grep -q NSFaceIDUsageDescription "$plist" ||
  edit "$plist" 's#<dict>#<dict>\n\t<key>NSFaceIDUsageDescription</key>\n\t<string>Unlock Checkin with Face ID.</string>#'

# ---------------- Icons ----------------
if [ -f ios/Runner.xcodeproj/project.pbxproj ]; then
  # Newer iOS templates ship without the legacy asset-catalog folder the icon tool writes into.
  mkdir -p ios/Runner/Assets.xcassets/AppIcon.appiconset
  dart run flutter_launcher_icons
else
  # No Xcode project on this machine (e.g. Intel Mac without Xcode): Android icons only.
  sed 's/^  ios: true/  ios: false/' pubspec.yaml | awk '/^flutter_launcher_icons:/{p=1} p&&/^[a-z]/&&!/^flutter_launcher_icons:/{p=0} p' > .icons-android.yaml
  dart run flutter_launcher_icons -f .icons-android.yaml
  rm -f .icons-android.yaml
fi

echo "Done. Run: flutter run --dart-define=API_URL=http://10.0.2.2:8080"
