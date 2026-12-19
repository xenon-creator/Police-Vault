# Police Vault

Offline-first React + TypeScript station documentation, evidence capture, OCR, and forensic analysis workspace.

## Prerequisites

- Node.js 18+ (or Bun)
- Android builds only:
  - Android SDK with platform 37 and a matching build-tools package
  - A JDK that can run Gradle (Java 17 or newer; Android Studio's bundled JDK works)
  - `ANDROID_HOME` (or `ANDROID_SDK_ROOT`) set to the Android SDK path, or `sdk.dir` in `android/local.properties`

## Run Locally

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
npm run lint
```

## Build the Android App

The Capacitor Android modules compile with a **Java 21 toolchain**. You do not need to install Java 21 manually: the build has the Foojay toolchain resolver configured (`android/settings.gradle`), so Gradle automatically downloads a Java 21 JDK into the Gradle user home (`~/.gradle/jdks`) on the first build if it cannot find one locally.

1. Connect a device or start an emulator, or just build the APK.
2. Build the web bundle and sync it into the Android project:

```bash
npm run android:sync
```

3. Build the debug APK:

```bash
cd android
./gradlew assembleDebug
```

On Windows use `gradlew.bat assembleDebug`. The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.

4. From the repository root, install it on a connected device or emulator:

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Notes:

- The first Android build needs internet access once so Gradle can download Java 21 (if missing) and resolve Gradle dependencies.
- If the network is offline or restricted, install JDK 21 yourself and point Gradle to it with `org.gradle.java.installations.paths=/path/to/jdk-21` in `android/gradle.properties` (or set `JAVA_HOME` to that JDK while running Gradle).
- Release builds need `android/keystore.properties` with `storeFile`, `storePassword`, `keyAlias`, and `keyPassword`; this file is not stored in Git.
