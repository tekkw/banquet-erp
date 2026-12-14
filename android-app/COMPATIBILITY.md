# Android V0.1 호환성 기록

| 기능 | V0.1 처리 방식 | 상태 |
| --- | --- | --- |
| Supabase 로그인/RLS | 기존 웹 클라이언트와 anon 인증 흐름 재사용 | 패키지 포함 및 네트워크 권한 확인 |
| 운영보드/완료 처리 | 기존 `outputs/board/`를 앱 첫 화면으로 사용 | 로컬 셸 로드 확인 |
| 캘린더/이벤오더/AI | 기존 ERP 화면을 동일 WebView 안에서 전환 | 메뉴 라우팅 및 자산 로드 확인 |
| AI 이미지/첨부 | 기존 HTML renderer와 Android 파일 선택기 사용 | 패키지 포함 확인, 실기기 회귀 테스트 필요 |
| 음성 입력 | Android 네이티브 SpeechRecognizer를 Web Speech 호환 어댑터로 연결 | 권한/플러그인 포함 확인, 실기기 테스트 필요 |
| TTS | 기존 WebView `speechSynthesis` 및 서버 TTS 경로 유지 | 실기기 음성 엔진별 테스트 필요 |
| 카메라 | 기존 capture UI + Android CAMERA 권한 | 권한 포함 확인, 실기기 테스트 필요 |
| 웹 푸시 | 서비스 워커는 패키지에 포함되지만 Android 네이티브 푸시로 대체되지 않음 | FCM 설정 전까지 미지원 |
| 시스템 뒤로가기 | ERP 메뉴에서는 운영보드로, 운영보드에서는 WebView history/앱 종료 | 네이티브 핸들러 포함 |
| 키보드/safe-area | Capacitor Keyboard resize + CSS safe-area | 셸 적용 확인, 기종별 테스트 필요 |

## 업데이트 정책

- `outputs/` 코드 변경: 새 APK를 빌드하고 서명하여 배포합니다. 운영 앱에 `server.url` 또는 live reload를 사용하지 않습니다.
- Supabase 행사·매뉴얼·자산 데이터 변경: APK 재배포 없이 기존 API/RLS를 통해 즉시 반영됩니다.
- release 서명 키와 `google-services.json`은 저장소에 커밋하지 않고 CI secret 또는 오프라인 보관소에서 관리합니다.
