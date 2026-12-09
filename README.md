# perch

Turn an old Android phone or tablet into a desk panel for your PC, over USB.

![perch home screen](docs/perch-home.png)

## What it shows

- Claude and Antigravity usage limits, and running AI sessions
- CPU, memory and disks
- Media controls, focus timer, weather, clock
- Cards you can rearrange or remove, on tablets and 16:9 phones

## How it works

Two parts: an Android app (`android/`) that draws the panel, and a small agent on the PC (`agent/`) that sends it data. They talk over USB with `adb`, so enable USB debugging on the device.

## Build

Android app (Android SDK required):

```powershell
cd android
.\gradlew.bat :app:assembleDebug
```

PC agent (.NET 10 SDK required):

```powershell
.\scripts\install.ps1
```
