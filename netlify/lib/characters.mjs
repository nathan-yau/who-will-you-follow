// Character identity, display name and artwork are independent. An icon id names
// the same animal across styles. Keep assignments in the roster's single ETag.
import { scope } from './scope.mjs';
import { randomInt } from 'node:crypto';
import BASE from '../../shared/characters/characters.json' with { type: 'json' };
import CATALOG from '../../shared/characters/icons/catalog.json' with { type: 'json' };
import { body, cleanText, fail, now, rid, update } from './core.mjs';

const HOST = 'character_01';
const STYLES = new Set(['auto', ...Object.keys(CATALOG.styles)]);
const iconNames = new Map(CATALOG.icons.map(c => [c.id, c.label]));
const ICONS = new Set(iconNames.keys());
// New groups reserve only the host. Unstamped groups keep their original
// character IDs, including their historical gap, names and custom entries.
const HOST_ONLY = BASE.characters.filter(c => c.id === HOST);
function preset() {
  return scope().rosterPreset === 'hostOnly' ? HOST_ONLY : BASE.characters;
}
const full = () => fail(409, 'icons_full', '所有圖示已分配，請改用現有角色或恢復已移除的角色。');

// Handle old rosters on read and persist their mapping with the next edit.
// Hidden characters keep their slots since a player may still be using one.
// If an old roster exceeds capacity, retain its excess custom art read-only.
function normalize(raw) {
  const added = Array.isArray(raw?.added) ? raw.added : [];
  const baseIds = preset().map(c => c.id);
  const ids = baseIds.concat(added.map(c => c.id));
  const free = new Set(ICONS);
  const icons = Object.create(null);
  for (const id of ids) {
    const saved = raw?.icons?.[id];
    if (free.delete(saved)) icons[id] = saved;
  }
  for (const id of baseIds) {
    const original = id.slice('character_'.length);
    if (!icons[id] && free.delete(original)) icons[id] = original;
  }
  const remaining = free.values();
  for (const id of ids) icons[id] ??= remaining.next().value ?? null;
  return {
    added, renamed: raw?.renamed || {}, taglines: raw?.taglines || {},
    removed: Array.isArray(raw?.removed) ? raw.removed : [],
    icons, iconStyle: STYLES.has(raw?.iconStyle) ? raw.iconStyle : 'auto',
    iconRevision: Number.isSafeInteger(raw?.iconRevision) ? raw.iconRevision : 0,
  };
}

function list(d, all) {
  const hidden = new Set(d.removed);
  const added = d.added.map(({ id, name, tagline, v }) => ({ id, name, tagline: tagline || '', custom: true, v: v || 1 }));
  const chars = preset().map(c => ({ ...c, custom: false })).concat(added);
  return chars.filter(c => all || !hidden.has(c.id)).map(c => ({
    ...c, name: d.renamed[c.id] || c.name, tagline: d.taglines[c.id] ?? c.tagline,
    iconId: d.icons[c.id], iconName: iconNames.get(d.icons[c.id]),
    ...(all && { removed: hidden.has(c.id) }),
  }));
}

export async function roster(s, all = false) {
  const d = normalize(await s.get('roster', { type: 'json' }));
  return { characters: list(d, all), host: HOST, iconStyle: d.iconStyle, iconRevision: d.iconRevision };
}

export async function validCharacter(s, id) {
  if (typeof id !== 'string' || id === HOST || id.length > 40) return false;
  const d = normalize(await s.get('roster', { type: 'json' }));
  return Object.hasOwn(d.icons, id) && !d.removed.includes(id);
}

function nameOf(value) {
  const name = cleanText(value, 24);
  if (!name) fail(400, 'bad_name', '請輸入角色名稱');
  return name;
}

// Never accept a client-provided file or assignment on creation. Recompute
// availability on every optimistic retry so two admins cannot take one slot.
function add(d, b) {
  const name = nameOf(b.name);
  const used = new Set(Object.values(d.icons));
  const options = [...ICONS].filter(id => !used.has(id));
  if (!options.length) full();
  const id = 'custom_' + rid(6);
  d.added.push({ id, name, tagline: cleanText(b.tagline, 40), v: 1, at: now() });
  d.icons[id] = options[randomInt(options.length)];
  return id;
}

function changeIcon(d, { id, iconId }) {
  if (!ICONS.has(iconId)) fail(400, 'bad_icon', '請選擇圖庫內的圖示');
  const previous = d.icons[id];
  if (!previous) full();
  const owner = Object.keys(d.icons).find(key => d.icons[key] === iconId);
  if (owner) d.icons[owner] = previous;
  d.icons[id] = iconId;
}

function changeStyle(d, { iconStyle }) {
  if (!STYLES.has(iconStyle)) fail(400, 'bad_icon_style', '請選擇現有的圖示風格');
  d.iconStyle = iconStyle;
}

function rename(d, { id, name }) {
  const custom = d.added.find(c => c.id === id);
  if (custom) custom.name = nameOf(name);
  else d.renamed[id] = nameOf(name);
}

function hide(d, { id }) {
  if (id === HOST) fail(400, 'host', '主持人角色不可以移除');
  if (!d.removed.includes(id)) d.removed.push(id);
}

function restore(d, { id }) {
  d.removed = d.removed.filter(c => c !== id);
}

function edit(action) {
  return async (req, s) => {
    const b = await body(req);
    if (Object.hasOwn(b, 'image')) fail(400, 'uploads_disabled', '只支援內建角色圖示');
    let created;
    const d = await update(s, 'roster', raw => {
      const doc = normalize(raw);
      if (action === changeIcon || action === changeStyle || b.expectedRevision !== undefined) {
        if (b.expectedRevision !== doc.iconRevision) fail(409, 'stale_roster', '角色資料已更新，請重新選擇');
      }
      if (action !== add && action !== changeStyle && (typeof b.id !== 'string' || !Object.hasOwn(doc.icons, b.id)))
        fail(404, 'no_character', '角色不存在');
      created = action(doc, b);
      doc.iconRevision++;
      return doc;
    }, true);
    // Return the same revision and assignments even if another edit has since completed.
    return { ok: true, ...(created && { id: created }), roster: list(d, true), host: HOST,
      iconStyle: d.iconStyle, iconRevision: d.iconRevision };
  };
}

// The platform router authenticates every admin/* route before dispatching here.
export const characterRoutes = {
  'GET roster': (req, s) => roster(s, new URL(req.url).searchParams.get('all') === '1'),
  'GET admin/roster': (req, s) => roster(s, true),
  'POST admin/character-add': edit(add),
  'POST admin/character-style': edit(changeStyle),
  'POST admin/character-icon': edit(changeIcon),
  'POST admin/character-rename': edit(rename),
  'POST admin/character-remove': edit(hide),
  'POST admin/character-restore': edit(restore),
};
