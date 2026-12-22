# Play 출시 파일 (play-release)

```
play-release/
├── README.md                      ← 이 파일 (제출 순서)
├── v1.5.0/
│   ├── apt-alert-1.5.0.aab        ← Play Console에 올릴 파일 (업로드 키로 서명됨)
│   ├── apt-alert-1.5.0.apk        ← 휴대폰에 직접 설치해 보는 테스트용 (Play에는 안 올림)
│   ├── SHA256SUMS.txt             ← 파일 확인용 해시
│   └── release-notes/ko-KR.txt    ← '출시 노트' 칸에 그대로 붙여넣기 (기존 무료 사용자 안내 포함)
└── console/
    ├── 인앱상품-pro_unlock.md      ← PRO 상품 등록 방법
    ├── 데이터보안-양식.md          ← '데이터 보안' 질문 답변
    ├── 광고ID-선언.md             ← '광고 ID' 선언 답변
    └── AdMob-설정.md              ← AdMob 앱·광고 단위 만들고 실제 ID 넣기 (⚠️ 출시 전 필수)
```

## 버전 정보
| 항목 | 값 |
|---|---|
| 패키지 | `com.aptalert.app` |
| 버전 | **1.5.0 (versionCode 17)** · targetSdk 36 |
| 서명 | 업로드 키 `aptalert` · SHA-256 `68:B8:EC:7F:0D:F4:05:76:37:BB:DD:7A:52:1E:3B:7D:38:1E:24:95:D2:D0:12:73:64:DA:5B:33:2A:77:A3:FA` |
| 결제 | Google Play Billing Library 8.3.0 · 관리형 상품 `pro_unlock` |
| 광고 | Google Mobile Ads SDK 25.6.0 (적응형 배너) + UMP 3.2.0 (동의 관리) |

## ⚠️ 이 빌드의 광고 ID는 '테스트 광고'입니다
AdMob 계정·광고 단위가 아직 없어서 Google 공식 **테스트 ID**로 빌드했어요. 이대로 출시하면 광고 자리에 'Test Ad'가 뜨고 **수익이 0원**입니다.
→ `console/AdMob-설정.md` 대로 실제 ID를 `android/ads.properties`에 넣고 **다시 빌드**해서 올려 주세요 (명령 한 줄).
비공개 테스트용으로는 지금 파일을 그대로 올려도 됩니다.

## 제출 순서 (쪼꼬미)
1. **수익 창출 → 제품 → 인앱 상품**: `pro_unlock` 만들기 (`console/인앱상품-pro_unlock.md`)
   - 인앱 상품을 만들려면 **결제 프로필(판매자 계정)** 이 먼저 있어야 하고, **BILLING 권한이 들어간 AAB를 한 번 업로드**해야 상품 메뉴가 열려요 → 이 AAB를 비공개 테스트에 먼저 올리세요.
2. **앱 콘텐츠**: 광고 '예' · 광고 ID (`console/광고ID-선언.md`) · 데이터 보안 (`console/데이터보안-양식.md`) · 콘텐츠 등급 다시 제출('디지털 상품 구매: 예')
3. **테스트 → 비공개 테스트 → 새 버전**: `v1.5.0/apt-alert-1.5.0.aab` 업로드, 출시 노트에 `v1.5.0/release-notes/ko-KR.txt` 붙여넣기
4. **설정 → 라이선스 테스트**: 테스터 Gmail을 넣으면 실제 결제 없이 PRO 구매를 시험할 수 있어요
5. 14일 비공개 테스트 후 프로덕션 출시

## 개인정보처리방침
광고·결제 내용으로 고쳐서 중계 서버에 자동 배포됩니다: https://apt-alert.k-rebirth7-03a.workers.dev/privacy (시행일 2026년 12월 22일)
