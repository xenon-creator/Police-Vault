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

## Build a Signed Release APK and AAB

Release builds are signed with a local keystore. The keystore and its passwords are not committed to Git. `android/app/build.gradle` reads the signing values from `android/keystore.properties`.

### 1. Create a release keystore (first time only)

Run from the repository root:

```bash
keytool -genkeypair -v \
  -keystore android/police-vault-release.jks \
  -storetype PKCS12 \
  -alias police-vault \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -dname "CN=Police Vault, OU=CODELANCER CYBER SECURITY AND FORENSICS PVT. LTD., O=CODELANCER, L=Pune, ST=Maharashtra, C=IN"
```

Enter a strong keystore password, then press Enter at the key password prompt to use the same password for the key. On Windows use `keytool.exe` from the JDK (`keytool` is on the PATH when a JDK is installed).

Back up `android/police-vault-release.jks` and the passwords in a safe place. Google Play requires the same signing key for every update of a published app; if the key is lost, the published app cannot be updated.

### 2. Create `android/keystore.properties`

```properties
storeFile=police-vault-release.jks
storePassword=YOUR_STORE_PASSWORD
keyAlias=police-vault
keyPassword=YOUR_KEY_PASSWORD
```

`storeFile` is relative to the `android/` folder. Both `*.jks` and `keystore.properties` are ignored by `android/.gitignore`; never commit them.

### 3. Build and sign the release APK and AAB

Run from the repository root:

```bash
npm run android:sync
cd android
./gradlew assembleRelease bundleRelease
cd ..
cp android/app/build/outputs/apk/release/app-release.apk apk/Police-Vault-release.apk
cp android/app/build/outputs/bundle/release/app-release.aab apk/Police-Vault-release.aab
```

On Windows run `gradlew.bat assembleRelease bundleRelease` and use `copy` instead of `cp`. The Java 21 toolchain setup from the debug build applies to release builds too.

Build outputs:

- `android/app/build/outputs/apk/release/app-release.apk` (signed APK)
- `android/app/build/outputs/bundle/release/app-release.aab` (signed Android App Bundle)

The last two commands copy the new artifacts to `apk/Police-Vault-release.apk` and `apk/Police-Vault-release.aab`.

### 4. Verify the signatures

```bash
apksigner verify --verbose --print-certs apk/Police-Vault-release.apk
keytool -printcert -jarfile apk/Police-Vault-release.aab
```

`apksigner` is in the Android SDK under `build-tools/<version>/` (use `apksigner.bat` on Windows). A valid build prints `Verifies`, `Verified using v2 scheme (APK Signature Scheme v2): true`, and the certificate DN `CN=Police Vault, ...`. Both checks must show the same SHA-256 certificate fingerprint. To print the keystore fingerprint for comparison, run:

```bash
keytool -list -v -keystore android/police-vault-release.jks -alias police-vault
```

Enter the keystore password when asked and compare the `SHA256:` line with the fingerprint from `apksigner` and `keytool -printcert -jarfile`.

### 5. Install the release APK (optional)

```bash
adb install -r apk/Police-Vault-release.apk
```

Debug and release builds use different signing keys, so uninstall the debug app before installing the release build on the same device: `adb uninstall com.codelancer.policevault`. Uninstalling removes the local vault data on that device.
