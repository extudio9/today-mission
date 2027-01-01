/**
 * Code.gs — 오늘의 미션 멀티 가정 · 다자녀 Google Sheets 백엔드 (v2.0)
 *
 * 구조: Home(home_id) 1 : N Kid(kid_id)
 * - 불특정 다수 누구나 자기 구글 계정에 이 스크립트를 1회 배포해 '우리 집 전용 백엔드'로 사용할 수 있습니다(BYOD, 비용 0원).
 * - 하나의 시트에 여러 가정이 함께 쓸 경우에도 스크립트 속성 HOME_CODE_<home_id> 로 가정별 완전 격리됩니다.
 */

const TABLES = {
  home: ['id', 'name', 'peer_group', 'updated_at', 'server_updated_at'],
  kid: ['id', 'home_id', 'name', 'grade', 'avatar', 'color', 'color_soft', 'blocks_per_day', 'min_minutes', 'board_mode', 'min_label', 'level_names', 'is_young', 'praise_msg', 'praise_at', 'avatar_state', 'updated_at', 'server_updated_at'],
  mission: ['id', 'home_id', 'kid_id', 'title', 'detail', 'minutes', 'coin', 'days', 'sort', 'active', 'deleted', 'updated_at', 'server_updated_at'],
  day_card: ['id', 'home_id', 'kid_id', 'date', 'slot', 'mission_id', 'title', 'detail', 'minutes', 'coin_value', 'status', 'started_at', 'paused_ms', 'paused_at', 'ended_at', 'elapsed_sec', 'flipped', 'updated_at', 'server_updated_at'],
  coin: ['id', 'home_id', 'kid_id', 'created_at', 'kind', 'delta', 'ref_id', 'note', 'device', 'server_updated_at'],
  reward: ['id', 'home_id', 'target_kid_id', 'name', 'price', 'status', 'requested_by', 'requested_at', 'approved_at', 'deleted', 'updated_at', 'server_updated_at'],
  week: ['id', 'week_id', 'home_id', 'start_date', 'goal', 'reward_text', 'weekly_reward_cap', 'updated_at', 'server_updated_at'],
  review: ['id', 'home_id', 'week_id', 'kid_id', 'good', 'change', 'reward', 'updated_at', 'server_updated_at'],
  buddy: ['id', 'home_id', 'kid_id', 'name', 'role', 'avatar', 'active', 'updated_at', 'server_updated_at']
};

const CARD_RANK = { planned: 0, running: 1, skipped: 2, pending_review: 2.5, done: 3 };

// Use the actual header order in existing family sheets. Add missing fields
// at the end without shifting existing columns or reinterpreting their values.
function getTableHeaders(sh, name, appendMissing) {
  const expected = TABLES[name];
  if (sh.getLastRow() === 0) {
    if (!appendMissing) return [];
    sh.getRange(1, 1, 1, expected.length).setValues([expected]);
    sh.setFrozenRows(1);
    return expected.slice();
  }
  const headers = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
  const recognized = headers.filter((h) => expected.indexOf(h) !== -1);
  if (headers.indexOf('id') === -1 || (name !== 'home' && headers.indexOf('home_id') === -1) || new Set(recognized).size !== recognized.length) {
    throw new Error('invalid header layout: ' + name);
  }
  const missing = expected.filter((h) => headers.indexOf(h) === -1);
  if (appendMissing && missing.length) {
    sh.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]);
    headers.push(...missing);
  }
  return headers;
}

function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABLES).forEach((name) => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    getTableHeaders(sh, name, true);
  });
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function verifyCode(homeId, inputCode) {
  const props = PropertiesService.getScriptProperties();
  const specific = homeId ? props.getProperty('HOME_CODE_' + homeId) : '';
  const fallback = props.getProperty('FAMILY_CODE') || '';
  const expected = specific || fallback;
  if (!expected) return { ok: false, error: 'HOME_CODE or FAMILY_CODE script property is not configured' };
  if (String(inputCode || '').trim() !== String(expected).trim()) return { ok: false, error: 'invalid home code' };
  return { ok: true };
}

function belongsToHome(table, rowObj, homeId) {
  if (!homeId) return true;
  const owner = table === 'home' ? rowObj.id : rowObj.home_id;
  return String(owner) === String(homeId);
}

function doGet(e) {
  const params = (e && e.parameter) || {};
  const action = params.action || 'pull';
  const homeId = String(params.home_id || '').trim();
  const auth = verifyCode(homeId, params.code);
  if (!auth.ok) return jsonOut(auth);

  if (action === 'ping') return jsonOut({ ok: true, serverTime: new Date().toISOString() });

  if (action === 'pull') {
    const since = params.since || '';
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const data = {};

    Object.keys(TABLES).forEach((name) => {
      const sh = ss.getSheetByName(name);
      if (!sh || sh.getLastRow() < 2) { data[name] = []; return; }
      const headers = getTableHeaders(sh, name, false);
      const values = sh.getRange(2, 1, sh.getLastRow() - 1, headers.length).getValues();
      const rows = [];
      values.forEach((rowArr) => {
        const obj = {};
        headers.forEach((h, i) => {
          if (TABLES[name].indexOf(h) === -1) return;
          let v = rowArr[i];
          if (h === 'level_names' && typeof v === 'string' && v.startsWith('[')) {
            try { v = JSON.parse(v); } catch (_) {}
          }
          if (v === 'true' || v === 'TRUE') v = true;
          if (v === 'false' || v === 'FALSE') v = false;
          obj[h] = v;
        });
        if (!obj.id || !belongsToHome(name, obj, homeId)) return;
        const ts = String(obj.server_updated_at || obj.updated_at || obj.created_at || '');
        if (!since || ts >= since) rows.push(obj);
      });
      data[name] = rows;
    });

    return jsonOut({ ok: true, serverTime: new Date().toISOString(), data });
  }

  return jsonOut({ ok: false, error: 'unknown action' });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return jsonOut({ ok: false, error: 'busy, retry' });

  try {
    const raw = (e && e.postData && e.postData.contents) || '{}';
    const body = JSON.parse(raw);
    const homeId = String(body.home_id || '').trim();
    const auth = verifyCode(homeId, body.code);
    if (!auth.ok) return jsonOut(auth);

    if (body.action !== 'push' || !Array.isArray(body.items)) return jsonOut({ ok: false, error: 'invalid payload' });

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const serverTime = new Date().toISOString();
    let written = 0;

    const grouped = {};
    body.items.forEach((item) => {
      if (!item || !TABLES[item.table] || !item.row || !item.row.id) return;
      if (!belongsToHome(item.table, item.row, homeId)) return;
      if (!grouped[item.table]) grouped[item.table] = [];
      grouped[item.table].push(item.row);
    });

    Object.keys(grouped).forEach((table) => {
      let sh = ss.getSheetByName(table);
      if (!sh) sh = ss.insertSheet(table);
      const headers = getTableHeaders(sh, table, true);
      const idIdx = headers.indexOf('id');

      const lastRow = sh.getLastRow();
      const idMap = {};
      let existingValues = [];
      if (lastRow >= 2) {
        existingValues = sh.getRange(2, 1, lastRow - 1, headers.length).getValues();
        existingValues.forEach((r, idx) => { idMap[String(r[idIdx])] = idx; });
      }

      const appends = [];
      const statusIdx = headers.indexOf('status');
      const updIdx = headers.indexOf('updated_at');

      grouped[table].forEach((rowObj) => {
        const id = String(rowObj.id);
        const existIdx = idMap[id];
        const previous = existIdx !== undefined && existIdx >= 0 ? existingValues[existIdx] : null;
        if (previous && table !== 'home' && String(previous[headers.indexOf('home_id')]) !== String(rowObj.home_id)) return;
        const serialized = headers.map((h, i) => {
          if (h === 'server_updated_at') return serverTime;
          if (TABLES[table].indexOf(h) === -1 || !Object.prototype.hasOwnProperty.call(rowObj, h)) return previous ? previous[i] : '';
          const val = rowObj[h];
          if (Array.isArray(val) || (val && typeof val === 'object')) return JSON.stringify(val);
          return (val === undefined || val === null) ? '' : val;
        });

        if (existIdx === undefined) { appends.push(serialized); idMap[id] = -1; written++; return; }
        if (existIdx === -1 || table === 'coin') return;

        const exRow = existingValues[existIdx];
        if (table === 'day_card' && statusIdx >= 0) {
          const rIn = CARD_RANK[String(rowObj.status)] ?? 0;
          const rEx = CARD_RANK[String(exRow[statusIdx])] ?? 0;
          const tIn = String(rowObj.updated_at || '');
          const tEx = String(exRow[updIdx] || '');
          if (rIn > rEx || (rIn === rEx && tIn > tEx)) {
            sh.getRange(existIdx + 2, 1, 1, headers.length).setValues([serialized]);
            written++;
          }
          return;
        }

        const tIn = String(rowObj.updated_at || '');
        const tEx = updIdx >= 0 ? String(exRow[updIdx] || '') : '';
        if (table === 'mission' || table === 'reward') {
          const delIdx = headers.indexOf('deleted');
          const actIdx = headers.indexOf('active');
          const exDel = delIdx >= 0 && (exRow[delIdx] === true || exRow[delIdx] === 'TRUE' || exRow[delIdx] === 'true');
          const hasInDel = Object.prototype.hasOwnProperty.call(rowObj, 'deleted');
          const inDel = hasInDel ? (rowObj.deleted === true || rowObj.deleted === 'TRUE' || rowObj.deleted === 'true') : exDel;
          // Legacy client without `deleted` field must never resurrect or reactivate a tombstoned row
          if (exDel && !hasInDel) return;
          if (exDel && !inDel && tIn <= tEx) return;
          if (inDel) {
            if (delIdx >= 0) serialized[delIdx] = true;
            if (actIdx >= 0) serialized[actIdx] = false;
          }
          if (tIn > tEx || (tIn === tEx && inDel && !exDel) || (tIn === tEx && inDel === exDel)) {
            sh.getRange(existIdx + 2, 1, 1, headers.length).setValues([serialized]);
            written++;
          }
          return;
        }
        if (tIn >= tEx) {
          sh.getRange(existIdx + 2, 1, 1, headers.length).setValues([serialized]);
          written++;
        }
      });

      if (appends.length > 0) {
        sh.getRange(sh.getLastRow() + 1, 1, appends.length, headers.length).setValues(appends);
      }
    });

    return jsonOut({ ok: true, serverTime, written });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
