# 오늘의 미션 · 자기주도 학습 PWA (GitHub Pages · 서버 저장 0원)

누구나 우리 집을 만들어 쓰는 반응형 자기주도 학습 웹앱입니다.  
**중앙 서버에 개인정보를 저장하지 않으며**, 모든 데이터는 각 가정의 기기(`localStorage`)와 **각자 본인 Google 계정의 스프레드시트(`Code.gs`)**에만 저장됩니다.

---

## 1. 운영자용: GitHub Pages 5분 배포

1. GitHub에서 새 공개 저장소(Public Repository) 생성 (예: `today-mission`)
2. 이 폴더의 모든 파일(`index.html`, `style.css`, `store.js`, `app.js`, `manifest.json`, `sw.js`, `Code.gs`, `.nojekyll`, `README.md`)을 저장소 루트에 업로드 (`Add file → Upload files` 또는 `git push`)
3. 저장소 상단 **Settings → Pages** 이동
4. **Build and deployment → Source**를 `Deploy from a branch`로 두고, Branch를 `main` / `/ (root)` 선택 후 **Save**
5. 1~2분 뒤 생성되는 주소(`https://<아이디>.github.io/<저장소명>/`)를 다른 가정에 공유하면 완료!

> `manifest.json`, `sw.js`, `app.js` 모두 상대 경로(`./`)로 구성되어 있어 GitHub Pages 서브경로(`/저장소명/`)에서도 오프라인 캐시와 홈 화면 추가(PWA)가 정상 동작합니다.

---

## 2. 각 가정용: 본인 Google 계정 연동 (실시간 기기 동기화 · 무료)

아이 기기 한 대에서만 쓴다면 이 과정 없이 바로 사용 가능합니다.  
**부모 폰 ↔ 아이 태블릿 실시간 동기화**가 필요한 가정만 아래 3단계를 본인 구글 계정으로 1회 설정합니다.

1. 본인 구글 드라이브에서 **새 Google 스프레드시트** 생성 (이름 예: `우리집 오늘의 미션`)
2. 상단 메뉴 **확장 프로그램 → Apps Script** 클릭 → 기존 코드를 지우고 이 저장소의 **`Code.gs`** 전체 붙여넣기 후 저장
3. 왼쪽 톱니바퀴(**프로젝트 설정 → 스크립트 속성**)에 속성 추가:
   - 속성: `FAMILY_CODE` / 값: 우리 집만 아는 비밀번호 (예: `happy2027`)
4. 우측 상단 **배포 → 새 배포 → 유형: 웹 앱** 선택:
   - 실행 주체: **나**
   - 액세스 권한: **모든 사용자**
   - 배포 후 나온 **웹 앱 URL** 복사
5. 앱의 **부모 설정(`S1`)**에 `웹 앱 URL`과 `가족 코드(FAMILY_CODE)` 입력 후 저장 → 완료!
6. 아이 태블릿에는 `S1`의 **`기기 연결 코드 복사`**를 눌러 3초 만에 연결합니다.

---

## 3. 개인정보 보호 구조
- GitHub Pages는 정적 화면(HTML/CSS/JS)만 제공하며 어떤 사용자 데이터도 수집·저장하지 않습니다.
- 각 가정의 자녀 이름, 미션, 코인, 응원 친구, PIN은 해당 기기와 본인 Google Sheets에만 보관됩니다.
