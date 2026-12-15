// Directory records are never returned verbatim. The short code is a public
// address; private storage and admin tokens use an independent immutable id.
import { randomBytes } from 'node:crypto';
import { scope, directory } from './scope.mjs';
import {
  adminLogin, verifyAdmin, issueAdminToken, checkPassword, clientIp, sha,
  body, rid, now, update, fail, listKeys,
} from './core.mjs';
import { hashPassword } from './passwords.mjs';

const describe = ({ code, name, disabled, createdAt }) => ({
  code, name, disabled: !!disabled, createdAt: createdAt || 0,
});
const missing = () => fail(404, 'unknown_group', '找不到這個群組，請核對群組碼');
function groupKey(code) {
  if (typeof code !== 'string' || !/^[a-z0-9]{8}$/.test(code)) missing();
  return 'groups/' + code;
}
export async function groupByCode(code) {
  const group = await directory().get(groupKey(code), { type: 'json' });
  if (!group || group.legacy || group.code !== code) missing();
  if (group.disabled) fail(403, 'group_disabled', '這個群組已停用，請聯絡平台總管理員');
  return group;
}
function validateName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || name.length > 32 || /[<>\u0000-\u001f]/.test(name))
    fail(400, 'bad_name', '請輸入 1 至 32 字的群組名稱，不可包含角括號');
  return name;
}
function validatePassword(password) {
  // Keep PINs as strings throughout so 0017 and 17 are different credentials.
  if (typeof password !== 'string' || password.length > 64 ||
      (password.trim().length < 8 && !/^[0-9]{4}$/.test(password)))
    fail(400, 'bad_password', '請使用 4 位數字 PIN，或 8 至 64 字的密碼（首尾空格不計入最短長度）。');
  return password;
}
async function createGroup(req, context) {
  if (!process.env.SESSION_SECRET) fail(503, 'not_configured', '伺服器尚未設定登入金鑰');
  const b = await body(req);
  const name = validateName(b.name);
  const password = validatePassword(b.password);
  const store = directory();
  const key = 'create/' + sha(clientIp(req, context));
  await update(store, key, counter => {
    if (!counter || now() - counter.start >= 600000) return { start: now(), count: 1 };
    if (counter.count >= 20) fail(429, 'locked', '建立群組次數過多，請稍後再試');
    return { ...counter, count: counter.count + 1 };
  }, true);
  const credential = await hashPassword(password);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomBytes(4).toString('hex');
    // Record this on the group itself. An older group may still have no
    // roster document, even after hosts have run several activities.
    const group = { code, id: rid(16), name, credential, disabled: false, createdAt: now(), authVersion: 1,
      rosterPreset: 'hostOnly' };
    const result = await store.setJSON(groupKey(code), group, { onlyIfNew: true });
    if (result.modified) return { group: describe(group), ...issueAdminToken(group) };
  }
  fail(409, 'busy', '建立失敗，請再試一次');
}

async function editGroup(b, caller) {
  const key = groupKey(b.code);
  const name = b.name === undefined ? undefined : validateName(b.name);
  if (b.disabled !== undefined && typeof b.disabled !== 'boolean') fail(400, 'bad_value', '停用狀態無效');
  if (name === undefined && b.disabled === undefined && b.password === undefined) fail(400, 'no_changes', '請選擇要修改的設定');
  const credential = b.password === undefined ? null : await hashPassword(validatePassword(b.password));
  const group = await update(directory(), key, current => {
    if (caller && (current.id !== caller.id || current.authVersion !== caller.authVersion || current.disabled))
      fail(401, 'unauthorized', '管理權限已更改，請重新登入');
    if (credential || (b.disabled !== undefined && current.disabled !== b.disabled)) current.authVersion++;
    if (credential) current.credential = credential;
    if (name !== undefined) current.name = name;
    if (b.disabled !== undefined) current.disabled = b.disabled;
    return current;
  });
  return group || missing();
}

export async function changeGroupPassword(req, context) {
  const caller = scope();
  const user = verifyAdmin(req);
  if (user.role !== 'admin') fail(403, 'forbidden', '請從平台管理設定密碼');
  const b = await body(req);
  const password = validatePassword(b.password);
  await checkPassword(req, context, b.currentPassword, false, true);
  return issueAdminToken(await editGroup({ code: caller.code, password }, caller));
}

async function listGroups() {
  const s = directory();
  const keys = (await listKeys(s, 'groups/')).filter(key => /^groups\/[a-z0-9]{8}$/.test(key));
  const groups = [];
  for (let i = 0; i < keys.length; i += 20) {
    const batch = await Promise.all(keys.slice(i, i + 20).map(k => s.get(k, { type: 'json' })));
    groups.push(...batch.filter((g, j) => g && !g.legacy && 'groups/' + g.code === keys[i + j]).map(describe));
  }
  return groups;
}

// Phones opening the picker together can share a read. Never cache a completed
// directory or expose admin metadata, including for a system administrator.
let pendingPicker;
function joinableGroups() {
  if (!pendingPicker) {
    pendingPicker = listGroups().then(groups => ({
      groups: groups.filter(g => !g.disabled)
        .sort((a, b) => b.createdAt - a.createdAt || a.code.localeCompare(b.code))
        .map(({ code, name }) => ({ code, name })),
    })).finally(() => { pendingPicker = undefined; });
  }
  return pendingPicker;
}

export async function systemRoute(req, path, context) {
  const key = req.method + ' ' + path;
  if (key === 'POST login') return adminLogin(req, context, true);
  if (key === 'POST groups') return createGroup(req, context);
  if (key === 'GET joinable') return joinableGroups();
  verifyAdmin(req, true);
  if (key === 'POST update') return { group: describe(await editGroup(await body(req))) };
  if (key === 'GET groups') return { groups: await listGroups() };
  fail(404, 'not_found', '找不到此 API');
}
