/**
 * 오늘의 미션 — 사용자 피드백 수집용 Google Apps Script (Feedback.gs)
 *
 * [설치 방법 — 1분]
 * 1. 새 구글 스프레드시트를 만들고 [확장 프로그램] -> [Apps Script]를 엽니다.
 * 2. 이 파일 내용을 붙여넣고 저장합니다.
 * 3. [배포] -> [새 배포] -> 유형: [웹 앱]
 *    - 다음 사용자 권한으로 실행: 나(본인)
 *    - 액세스 권한이 있는 사용자: 모든 사용자
 * 4. 생성된 웹 앱 URL(https://script.google.com/macros/s/.../exec)을
 *    intro.html 상단의 DEFAULT_FEEDBACK_ENDPOINT = '...' 에 붙여넣어 배포하세요.
 */
function doPost(e) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(['접수 시각', '유형', '사용 기기', '내용', '닉네임', '연락처', '앱 버전']);
    }
    var data = JSON.parse(e.postData.contents || '{}');
    sheet.appendRow([
      new Date(),
      data.type || '',
      data.device || '',
      data.message || '',
      data.nick || '',
      data.contact || '',
      data.appVersion || ''
    ]);
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
