# Venezia Banquet Android V0.1

Capacitor 기반의 Android 전용 셸입니다. 기존 `outputs/` 웹 ERP를 빌드 시점에 복사하므로 운영 웹 파일과 Supabase 데이터 구조를 변경하지 않습니다.

## 빌드

```powershell
$env:JAVA_HOME = "<JDK 17 경로>"
$env:ANDROID_HOME = "<Android SDK 경로>"
npm install
npm run build:debug
```

결과 APK: `android/app/build/outputs/apk/debug/app-debug.apk`

운영 배포 시에는 별도 release keystore를 로컬 또는 CI secret에만 저장하고 저장소에는 커밋하지 않습니다. 웹 코드 변경은 APK 재빌드가 필요하지만 Supabase의 행사·매뉴얼·자산 데이터 변경은 앱 재배포 없이 즉시 반영됩니다.
