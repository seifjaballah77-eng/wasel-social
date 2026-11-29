# Seif Messages — Android app

The Android app has two separate connection modes:

1. **Internet chat** — opens the hosted Seif Messages web app. Both users need internet access.
2. **Direct Bluetooth** — native Android-to-Android messaging and experimental voice calls using Bluetooth Classic RFCOMM. It does not use Nearby Connections and does not require an internet connection after the phones are paired.

## Bluetooth setup

1. On both Android phones, open Android Settings → Bluetooth and pair the two phones.
2. Keep both phones nearby with Bluetooth enabled.
3. Open Seif Messages on both phones and tap **تشغيل استقبال Bluetooth**.
4. On one phone, tap **تحديث قائمة الأجهزة المقترنة**, then choose the other phone.
5. When the status says connected, exchange text messages. Start a voice call from the connected phone; the other phone can accept or reject it.

The receiver must keep the app open while waiting for an incoming Bluetooth connection. The phones must be paired in Android settings first. This is a direct, one-to-one Bluetooth Classic link, not a background messaging service.

## Bluetooth headset versus phone-to-phone Bluetooth

The **سماعة Bluetooth** control inside the internet chat only changes the audio output of an internet call to a connected Bluetooth headset. It does not connect two phones to each other. Phone-to-phone offline chat is in the native app's Bluetooth section.

## Build

- JDK 17
- Android SDK 35
- Gradle 8.9
- Build command: `gradle --no-daemon assembleDebug` from this folder.

GitHub Actions builds `android/app/build/outputs/apk/debug/app-debug.apk` after changes under `android/**` and publishes it to the rolling `android-latest` GitHub Release.

## Current limitations

- Direct Bluetooth text messaging is implemented for paired Android phones.
- Voice calling is experimental PCM audio over the Bluetooth socket and must be tested on two physical phones for microphone permission, latency, echo, and call stability.
- Video calling over Bluetooth is not implemented.
- This is a debug APK build, not a Play Store-signed production release.
