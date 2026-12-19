# Venezia Banquet Android 자체 업데이트 운영 매뉴얼

## 구조

- `app_releases`: 변경 불가능한 버전별 APK 메타데이터를 보관한다.
- 비공개 `app-releases` Storage bucket: APK 원본을 보관한다.
- 앱: 게시된 최신 버전을 조회하고 5분 Signed URL을 발급받는다.
- Android `AppUpdater` 플러그인: 앱 전용 폴더에 다운로드하고 패키지명, versionCode, 파일 크기, APK SHA-256, 설치 앱과의 서명, 최소 Android SDK를 검증한 뒤 시스템 설치 화면만 연다.

운영 채널은 현재 ERP의 로컬 로그인 구조와 호환되도록 anon 읽기를 허용한다. 테스트 채널은 앱이 만든 Supabase 익명 사용자와 `app_release_testers` 승인 기록이 모두 있어야 조회 가능하다. 관리자 쓰기는 Supabase Auth의 `admin` 또는 `release_admin` 역할, 자동 배포는 로컬의 service role로만 수행한다. service role은 APK나 Git에 포함하지 않는다.

## 최초 설정

1. `supabase/migrations/20261216090000_add_android_app_releases.sql`을 대상 프로젝트에 적용한다.
2. 사무실 키 `C:\Users\marri\.android\debug.keystore`의 인증서 SHA-256이 `3795080b72c06984f334a7a92db8ee048e56c05f78adf935451b726da5b9bb30`인지 확인한다.
3. JDK와 SDK 경로를 작업 세션 환경변수로 지정한다.

```powershell
$env:VENEZIA_JAVA_HOME='E:\AI\banquet-erp\work\android-build-tools\jdk\jdk-17.0.20.1+1'
$env:VENEZIA_ANDROID_SDK='E:\AI\banquet-erp\work\android-build-tools\sdk'
```

## 빌드만 수행

게시하지 않는 빌드는 비밀정보가 필요 없다.

```powershell
cd android-app
npm run release:app -- --version=0.2.0 --code=4 --channel=production --notes='자체 업데이트 시스템 추가'
```

산출물과 JSON 검증 명세는 `android-app/release-artifacts`에 생성된다.

## 명시적 게시

모든 push에서 자동 배포하지 않는다. 담당자가 `--publish=true`를 명시한 경우에만 비공개 Storage 업로드와 DB 등록을 수행한다.

```powershell
$env:SUPABASE_URL='https://PROJECT.supabase.co'
$env:SUPABASE_SERVICE_ROLE_KEY='<로컬 비밀 저장소에서 주입>'
npm run release:app -- --version=0.2.1 --code=5 --channel=test --notes='업데이트 경로 검증' --publish=true
```

동일 채널/versionCode 또는 동일 Storage 경로는 덮어쓰지 않는다. 업로드 후 DB 등록이 실패하면 업로드한 파일을 정리하고 기존 최신 버전은 유지한다.

## 운영 전환과 서명 키

현재 설치본과 호환하기 위해 사무실 debug 키를 유지한다. debug 키는 장기 운영 배포에 적합하지 않다. 정식 release 키 전환 시 기존 debug 서명 앱은 같은 패키지명으로 직접 업데이트할 수 없으므로, 별도 패키지 전환 또는 Google Play App Signing을 포함한 사용자 마이그레이션 계획을 먼저 확정해야 한다. 키와 비밀번호는 GitHub에 올리지 않는다.

## 실제 단말 검증 체크리스트

- V0.2.0을 기존 V0.1.2 위에 수동 설치하고 로그인/설정 유지 확인
- 테스트 권한 계정으로 V0.2.1 감지, 팝업, 진행률, 알 수 없는 앱 권한 복귀, 시스템 설치 승인 확인
- 네트워크 차단, 다운로드 취소, 설치 권한 거부, 설치 취소 시 기존 ERP 사용 확인
- 변조 SHA, 다른 패키지/서명, 동일 또는 낮은 versionCode APK 차단 확인

단말에서 직접 수행하지 않은 항목은 통과로 기록하지 않는다.

## 테스트 기기 승인

test 채널 APK는 최초 실행 시 Supabase Anonymous Auth 기기 ID를 만들고 `app_release_access_requests`에 승인 요청을 남긴다. 앱 설정의 개발 버전 정보에서 기기 ID를 확인한 뒤 관리자가 승인한다.

```sql
insert into public.app_release_testers(user_id, enabled, note)
values ('앱에 표시된-기기-UUID', true, 'Android 업데이트 테스트')
on conflict (user_id) do update set enabled = true, note = excluded.note, approved_at = now();
update public.app_release_access_requests set status = 'APPROVED', updated_at = now()
where user_id = '앱에 표시된-기기-UUID';
```

승인되지 않은 기기와 anon 요청은 test 릴리스 및 APK를 읽을 수 없다.

Supabase Auth에서 Anonymous Sign-In을 활성화해야 한다. 프로젝트가 사용량 제한 또는 spend cap으로 제한된 상태에서는 Auth, REST, Storage가 `402`를 반환하므로 게시와 단말 검증을 진행하지 않는다. 제한 해제 후 다음 순서로 검증한다.

1. V0.2.2 test APK를 최초 1회 수동 설치하고 설정 화면을 연다.
2. 표시된 테스트 기기 ID의 요청을 위 SQL로 승인한다.
3. V0.2.2보다 높은 versionCode의 test 릴리스를 게시한다.
4. 앱의 `업데이트 확인`에서 감지, Signed URL 다운로드, 진행률, 무결성·패키지·서명 검증, Android 설치 승인을 확인한다.
5. 재실행 후 버전 증가와 로그인·설정·ERP 데이터 유지를 확인한다.
6. 승인 전·승인 취소 후에는 test 릴리스 목록과 APK Signed URL이 모두 차단되는지 확인한다.
7. 위 단말 검증이 끝나기 전에는 production 채널에 게시하지 않는다.
