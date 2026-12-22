# AdMob 설정

✅ **적용 완료** — `android/ads.properties`
```
appId=ca-app-pub-7506800292724499~2997820429
bannerId=ca-app-pub-7506800292724499/7324078243
```
ID를 바꿀 때만 아래 1~2단계를 참고하세요. **3단계(app-ads.txt)와 GDPR 메시지는 아직 남아 있어요.**

## 1. AdMob 앱·광고 단위 만들기
1. https://admob.google.com 가입 (Play Console과 같은 Google 계정 권장) → 결제 정보·세금 정보 입력
2. **앱 → 앱 추가** → Android → "앱이 지원되는 앱 스토어에 등록되어 있나요?" → 아직이면 **아니요**(출시 후 스토어 연결) → 앱 이름 `아파트 실거래가 알리미`
3. 만들어진 **앱 ID** 복사: `ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY` (물결표 `~`)
4. **광고 단위 → 광고 단위 추가 → 배너** → 이름 `목록 아래 배너` → **광고 단위 ID** 복사: `ca-app-pub-XXXXXXXXXXXXXXXX/ZZZZZZZZZZ` (슬래시 `/`)
5. (유럽 사용자 대비) **개인정보 보호 및 메시지 → GDPR** 메시지를 만들어 게시 → 앱이 자동으로 동의 화면을 띄움 (설정 → '광고 개인정보 설정'도 이때만 보임)

## 2. 앱에 넣고 다시 빌드
`android/ads.properties` 파일을 만들어 아래처럼 저장 (광고 ID는 비밀번호가 아니라 저장소에 올려도 됨):
```
appId=ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY
bannerId=ca-app-pub-XXXXXXXXXXXXXXXX/ZZZZZZZZZZ
# (선택) Play 라이선스 공개 키 → 구매 서명 검증
# playLicenseKey=MIIBIjANBgkq...
```
그리고 Claude에게 "ads.properties 넣었으니 다시 빌드해줘" 라고 하거나 직접:
```bash
cd android && ./gradlew bundleRelease   # → app/build/outputs/bundle/release/app-release.aab
```
⚠️ 같은 versionCode로 Play에 이미 올렸다면 `VERSION_CODE=19 VERSION_NAME=1.5.1 ./gradlew bundleRelease` 처럼 번호를 올려야 해요.

## 3. app-ads.txt (AdMob 판매자 인증, 권장)
1. AdMob → **앱 → app-ads.txt** 에서 게시자 ID(`pub-XXXXXXXXXXXXXXXX`) 확인
2. Cloudflare → Workers → `apt-alert` → Settings → Variables → **ADMOB_PUB_ID** = `pub-7506800292724499` 추가 (앱 ID 앞부분과 같은 게시자 ID)
3. Play Console 스토어 등록정보 → **웹사이트** = `https://apt-alert.k-rebirth7-03a.workers.dev`
   → AdMob이 `https://apt-alert.k-rebirth7-03a.workers.dev/app-ads.txt` 를 확인함

## 광고 위치·동작
- 무료 버전: 화면 아래 **하단 탭 바로 위(목록 아래)** 에 적응형 배너 1개. 목록이 광고에 가리지 않도록 아래 여백이 자동으로 늘어남
- 키보드가 올라오면 광고 숨김
- PRO: 광고를 만들지도 요청하지도 않음 (구매 즉시 사라짐)
- 자기 광고 클릭 금지! 테스트할 때는 테스트 ID 빌드나 AdMob '테스트 기기' 등록 후 확인
