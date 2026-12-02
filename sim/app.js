/**
 * RO Simulator UI: skill tree, status, equipment (crafted items from the inventory), equipment status,
 * consumables, buffs and damage. All numbers come from ../calc (rAthena renewal formulas of the server).
 * State is kept in localStorage and can be exported / imported as JSON.
 */
import {
  loadAll, calculateBuild, calculateDamage, calculateDefense, mobStatus, classIdOf, SLOTS, cardsForSlot, cardsForItem, itemUsableBy,
  buffAvailability, consumableAvailability, debuffList, debuffResist, playerDebuffList, jobTreeName,
} from '../calc/index.js';
import { STATS, TRAITS, statCost } from '../calc/status.js';
import { drawCharacter, hairStyles, genderLock } from './sprite.js';
import { STAT_TABS, labelOf, categoryOf, RACES, ELES, SIZES, OPTIONS, optionScript } from './labels.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'ro-sim-v1';
// wide screens: one screen without page scroll, windows stretch to the window size; narrow desktop: windows wrap; phones: 100%, normal flow
let ZOOM = matchMedia('(max-width: 1000px)').matches ? 1 : 0.9;
function fitPage() {
  const desk = !matchMedia('(max-width: 1000px)').matches;
  // text size follows the screen height (75%-110%); the windows stretch to the width (style.css flex sizes)
  ZOOM = desk ? Math.min(1.1, Math.max(0.75, innerHeight / 1000)) : 1;
  const fit = desk && innerWidth / ZOOM >= 1510;            // the top row fits on one line: page = one screen, no scroll
  document.body.style.zoom = ZOOM;
  document.documentElement.classList.toggle('fit', fit);
  const main = document.getElementById('app');
  if (!fit || !main) { if (main) main.style.height = ''; return; }
  const bar = document.querySelector('.bar'), cr = document.querySelector('.credit');
  main.style.height = Math.max(420, innerHeight / ZOOM - (bar?.offsetHeight || 0) - (cr?.offsetHeight || 0) - 2) + 'px';
}
addEventListener('resize', fitPage);
const GRADES = ['-', 'D', 'C', 'B', 'A'];
const MAX_INV = 100;

const db = await loadAll('../data/');
const ENCH = await fetch('../data/enchants.json').then((r) => (r.ok ? r.json() : { defs: {}, items: {} })).catch(() => ({ defs: {}, items: {} }));
const RANDOPT = await fetch('../data/randomopt.json').then((r) => (r.ok ? r.json() : { options: {}, groups: {}, items: {} })).catch(() => ({ options: {}, groups: {}, items: {} }));
const TREEPOS = await fetch('../data/skilltree.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
const SCX = await fetch('../data/scconflict.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
const SERIES = await fetch('../data/series.json').then((r) => (r.ok ? r.json() : { series: [] })).catch(() => ({ series: [] }));
const SKILLDESC = await fetch('../data/skilldesc.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));   // Divine Pride text (tools/build_skill_desc.py)
const SPAWN = await fetch('../data/mobspawn.json').then((r) => (r.ok ? r.json() : { mobs: {}, maps: {} })).catch(() => ({ mobs: {}, maps: {} }));
// monsters the picker lists (tools/build_mob_dp_fill.py): spawn on a field / dungeon / memorial dungeon, not 1-damage, data checked with Divine Pride
const MOBPICK = new Set(await fetch('../data/mobpick.json').then((r) => (r.ok ? r.json() : [])).catch(() => []));
const MOBANI = await fetch('../data/mobani.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));   // monster id -> sim/mobspr/<key>.spr.gz + .act.gz (client sprites cut to the standing action, tools/build_mob_ani.py)
const SKILLINFO = await fetch('../data/skillinfo.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
const C = db.equip.constants;

// ------------------------------------------------------------------ state
const DEFAULT = () => ({
  v: 1, jobId: 0, trans: false, baseLv: 1, jobLv: 1,
  base: { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 }, trait: { pow: 0, sta: 0, wis: 0, spl: 0, con: 0, crt: 0 },
  skills: {}, buffs: {}, debuffs: {}, mobDebuffs: {}, consumables: [], inventory: [], equipped: {},
  ui: { skillTier: null, equipTab: 'general', eqTab: 'all', invTab: 'cons', buffTab: 'self', buffJob: '', inGameOnly: true, look: { gender: 1, hair: 1, color: 0 } },
  mobId: 1002, atkSkill: '', atkLv: 1,
});
let S;
try { S = { ...DEFAULT(), ...JSON.parse(localStorage.getItem(KEY) || 'null') }; } catch { S = DEFAULT(); }
S.ui = { ...DEFAULT().ui, ...(S.ui || {}) };
S.mobDebuffs = S.mobDebuffs || {};                  // statuses monsters put on us: { SC_X: lv }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode */ } };
let editing = null;                 // craft form: { uid|null, id, refine, grade, cards, enchants, options }

// ------------------------------------------------------------------ build
const invItem = (uid) => S.inventory.find((x) => x.uid === uid);
// ---- ammo pouch: arrows / bullets / kunai… (Ammo items) + "ยันต์": spirit charms (Kagerou / Oboro) and Soul Talisman (Soul Ascetic)
const CHARMS = [[6512, 'fire', 'Charm Fire', 'ไฟ'], [6513, 'water', 'Charm Ice', 'น้ำ'], [6514, 'wind', 'Charm Wind', 'ลม'], [6515, 'earth', 'Charm Earth', 'ดิน']];
const CHARM_JOBS = new Set([4211, 4212, 4223, 4224, 4304, 4305]);           // Kagerou / Oboro (+ baby, Shinkiro / Shiranui)
const TALISMAN = [1000563, 'Soul Talisman'], TALISMAN_JOBS = new Set([4303]);   // Soul Ascetic
const charmInput = () => (S.charm && CHARM_JOBS.has(S.jobId) ? { type: S.charm.type, count: S.charm.count } : null);
function ammoPouch() {
  const cid = classIdOf(db, { jobId: S.jobId, trans: S.trans });
  const ORDER = ['Arrow', 'Bullet', 'Grenade', 'Cannonball', 'CannonBall', 'Throwweapon', 'Dagger', 'Kunai', 'Shuriken'];
  // items whose job list is missing (Grenade spheres, Light Shuriken): take it from the other ammo of the same kind
  const SUBJOBS = { Grenade: 'Bullet' }, subJobs = {};
  for (const it of Object.values(db.equip.items)) if (it.type === 'Ammo' && it.jobs && !subJobs[it.sub]) subJobs[it.sub] = it;
  const withJobs = (it) => (it.jobs ? it : { ...it, jobs: (subJobs[SUBJOBS[it.sub] || it.sub] || {}).jobs, classes: (subJobs[SUBJOBS[it.sub] || it.sub] || {}).classes });
  const list = Object.entries(db.equip.items)
    .filter(([id, it]) => it.type === 'Ammo' && !/^IDTest/i.test(it.name) && itemUsableBy(db.equip, withJobs(it), cid, S.baseLv).ok)   // only what this job can use
    .map(([id, it]) => ({ id: Number(id), it }))
    .sort((a, b) => ((ORDER.indexOf(a.it.sub) + 99) % 99) - ((ORDER.indexOf(b.it.sub) + 99) % 99) || a.id - b.id);
  return { list, charms: CHARM_JOBS.has(S.jobId), talisman: TALISMAN_JOBS.has(S.jobId) };
}
function wearAmmo(id) {
  const cur = invItem(S.equipped.ammo);
  if (cur && cur.id === id) { delete S.equipped.ammo; S.inventory = S.inventory.filter((x) => !(x.ammo && x.uid === cur.uid)); return; }   // again = take off
  S.inventory = S.inventory.filter((x) => !x.ammo || x.uid === S.equipped.ammo);
  if (cur?.ammo) S.inventory = S.inventory.filter((x) => x !== cur);
  const x = { uid: 'a' + Date.now().toString(36), id, refine: 0, grade: 0, cards: [], enchants: [], options: [], ammo: true };
  S.inventory.push(x);
  S.equipped.ammo = x.uid;
}
function equipmentInput() {
  const out = {};
  const cid = classIdOf(db, { jobId: S.jobId, trans: S.trans });
  for (const [slot, uid] of Object.entries(S.equipped)) {
    const x = invItem(uid);
    if (!x || !db.equip.items[x.id]) continue;
    if (!itemUsableBy(db.equip, db.equip.items[x.id], cid, S.baseLv).ok) continue;   // job / level lock: not worn
    out[slot] = { id: x.id, refine: x.refine || 0, grade: x.grade || 0, cards: x.cards.filter(Boolean), enchants: x.enchants.filter(Boolean),
      options: x.options.map(roScript).filter(Boolean) };
  }
  return out;
}
const baseInput = () => ({ jobId: S.jobId, trans: S.trans, baseLv: S.baseLv, jobLv: S.jobLv, base: S.base, traitBase: S.trait,
  skills: { ...S.skills, ...linkSkills() }, equipment: equipmentInput(), pet: S.pet || null, charm: charmInput() });
let build, avail;
function compute() {
  const input = baseInput();
  // which buffs can be on: first without buffs (availability depends on the job, skills and equipment)
  const pre = calculateBuild(db, { ...input, consumables: S.consumables });
  avail = buffAvailability(db, pre);
  const buffs = {};
  for (const [id, lv] of Object.entries(S.buffs)) {
    const a = avail.find((b) => b.id === id);
    const max = a ? buffMax(a) : 0;
    if (a && max > 0 && lv > max) S.buffs[id] = max;         // skill lowered in the simulator: the buff follows
    if (a && a.available && max > 0 && lv > 0) buffs[id] = Math.min(lv, max);
  }
  for (const [sc, lv] of Object.entries(S.mobDebuffs)) if (lv > 0) buffs[sc] = lv;   // SC_* keys go in as statuses (calc/index.js)
  build = calculateBuild(db, { ...input, consumables: S.consumables, buffs });
}
/** self buffs need the skill learned (or granted by equipment / an item); others up to the skill's max */
/** self buffs: the level learned in the skill simulator (or granted by equipment); only an item (scroll, rune) when not learned */
function buffMax(a) {
  if (a.kind !== 'self') return a.maxLv;
  const own = Math.max(S.skills[a.id] || 0, linkSkills()[a.id] || 0, a.fromEquip?.lv || 0);   // Soul Link skills while linked
  return own ? Math.min(own, a.maxLv) : 0;      // item buffs come from Inventory → cons. when the item is used
}

// ------------------------------------------------------------------ top bar
function jobName(j) { return j.name; }
$('job').innerHTML = db.status.jobs.map((j) => `<option value="${j.id}">${esc(jobName(j))}${j.transClass ? ' (Trans)' : ''}</option>`).join('');
function bindTop() {
  $('job').value = S.jobId; $('trans').checked = S.trans; $('baseLv').value = S.baseLv; $('jobLv').value = S.jobLv;
  const job = db.status.jobs.find((j) => j.id === S.jobId);
  $('trans').parentElement.style.display = 'none';      // 3rd jobs are always the transcendent line (Rune Knight T...)
  $('baseLv').min = build?.status?.job?.traits ? 200 : 1;
  if (build?.status?.cls) { $('baseLv').max = build.status.cls.maxBase; $('jobLv').max = build.status.cls.maxJob;
    $('baseLv').title = `สูงสุด ${build.status.cls.maxBase}`; $('jobLv').title = `สูงสุด ${build.status.cls.maxJob}`; }
}
$('job').onchange = () => {
  S.jobId = Number($('job').value); S.ui.skillTier = null;
  if (db.status.jobs.find((j) => j.id === S.jobId)?.traits) S.baseLv = 200;   // 4th jobs start at Base Lv 200
  pruneSkills(); refresh();
};
$('trans').onchange = () => { S.trans = $('trans').checked; S.ui.skillTier = null; pruneSkills(); refresh(); };
$('baseLv').onchange = () => { S.baseLv = Number($('baseLv').value) || 1; refresh(); };
$('jobLv').onchange = () => { S.jobLv = Number($('jobLv').value) || 1; refresh(); };
$('btnExport').onclick = () => {
  const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `ro-sim-${jobName(build.status.job).replace(/\W+/g, '_')}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('btnImport').onclick = () => $('fileImport').click();
$('fileImport').onchange = async () => {
  const f = $('fileImport').files[0];
  if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (typeof j !== 'object' || !j.base) throw new Error('ไม่ใช่ไฟล์ของ RO Simulator');
    S = { ...DEFAULT(), ...j, ui: { ...DEFAULT().ui, ...(j.ui || {}) } };
    refresh();
  } catch (e) { alert('Import ไม่สำเร็จ: ' + e.message); }
  $('fileImport').value = '';
};
$('btnReset').onclick = () => {
  if (!confirm('ล้างทุกอย่าง (สกิล สเตตัส ไอเท็มที่คราฟ) แล้วเริ่มใหม่?')) return;
  S = DEFAULT(); editing = null; refresh();
};

// ------------------------------------------------------------------ 1. skills
function tiers() {
  const t = db.skills.tree;
  const name = jobTreeName(db, classIdOf(db, { jobId: S.jobId, trans: S.trans }));
  if (!t[name]) return [];
  const chain = [...(t[name].inherit || []), name].filter((n) => t[n]).sort((a, b) => t[a].inherit.length - t[b].inherit.length);
  const jobOf = (n) => db.status.jobs.find((j) => j.id === C['Job_' + n]);
  const maxJobOf = (n) => db.status.classes[jobOf(n)?.class]?.maxJob ?? (/_T$|^Lord|^High|_High$/.test(n) ? 70 : 50);
  // transcendent variants (Lord Knight, Rune Knight T) share the tab of the job they extend
  const TRANS2 = ['Lord_Knight', 'High_Priest', 'High_Wizard', 'Whitesmith', 'Sniper', 'Assassin_Cross', 'Paladin', 'Champion',
    'Professor', 'Stalker', 'Creator', 'Clown', 'Gypsy'];
  const variant = (n) => /_T$|_High$|^High_Novice$/.test(n) || TRANS2.includes(n);
  const groups = [];
  for (const n of chain) {
    const parent = variant(n) && [...t[n].inherit].sort((a, b) => t[b].inherit.length - t[a].inherit.length)
      .map((p) => groups.find((g) => g.keys.includes(p))).find(Boolean);
    if (parent) { parent.keys.push(n); parent.skills.push(...t[n].skills.filter((s) => !parent.skills.some((x) => x[0] === s[0]))); }
    else groups.push({ key: n, label: n.replace(/_/g, ' '), keys: [n], skills: [...t[n].skills] });
  }
  return groups.filter((g) => g.skills.length).map((g, i, all) => {
    const last = i === all.length - 1;
    const pts = Math.max(0, (last ? S.jobLv : Math.max(...g.keys.map(maxJobOf))) - 1);
    return { ...g, points: pts };
  });
}
const skillDef = (name) => {
  for (const tr of tiers()) { const s = tr.skills.find((x) => x[0] === name); if (s) return s; }
  return null;
};
const skName = (n) => db.skills.names?.[n]?.[0] || n;
// skills that cost no skill points: quest skills (IsQuest, learned from an NPC quest) and Soul Link skills
// (IsSpirit: only while linked, Lv 1, not learnable — pc_calc_skilltree SKILL_FLAG_TEMPORARY)
const skFlags = (n) => SKILLINFO[n]?.flags || [];
const isQuestSk = (n) => skFlags(n).includes('IsQuest');
const isSpiritSk = (n) => skFlags(n).includes('IsSpirit');
const freeSk = (n) => isQuestSk(n) || isSpiritSk(n);
/** a Soul Link of this job is on (party buffs) */
const linked = () => Object.keys(S.buffs || {}).some((k) => /^SL_/.test(k) && k !== 'SL_KAAHI' && k !== 'SL_KAUPE' && k !== 'SL_KAITE' && soulLinkFits(k));
/** skills the link gives: the job's IsSpirit skills at Lv 1; Bard / Dancer link: the other gender's song when yours is Lv 10 */
const BARD_DANCER = [['BA_WHISTLE', 'DC_HUMMING'], ['BA_ASSASSINCROSS', 'DC_DONTFORGETME'], ['BA_POEMBRAGI', 'DC_FORTUNEKISS'], ['BA_APPLEIDUN', 'DC_SERVICEFORYOU']];
function linkSkills() {
  const out = {};
  if (!linked()) return out;
  for (const t of tiers()) for (const [n] of t.skills) if (isSpiritSk(n)) out[n] = 1;
  if (S.buffs.SL_BARDDANCER) for (const [ba, dc] of BARD_DANCER) {
    if ((S.skills[ba] || 0) >= 10) out[dc] = 10;
    if ((S.skills[dc] || 0) >= 10) out[ba] = 10;
  }
  return out;
}
const NOIMG = `this.outerHTML='<span class=noimg></span>'`;
// items with no client icon (server-only items, tools/extra_items.json): Divine Pride's icon, then the empty box
const NOIMG_DP = (id) => `if(!this.dataset.dp){this.dataset.dp=1;this.src='https://static.divine-pride.net/images/items/item/${id}.png'}else{${NOIMG}}`;
const iconI = (id) => `<img src="icons/i/${id}.png" alt="" loading="lazy" onerror="${NOIMG_DP(id)}">`;
const iconS = (n) => `<img class="ic" src="icons/s/${n}.png" alt="" loading="lazy" onerror="${NOIMG}">`;
function setSkill(name, lv) {
  const d = skillDef(name);
  if (!d) return;
  lv = Math.max(0, Math.min(d[1], lv));
  if (lv) S.skills[name] = lv; else delete S.skills[name];
}
/** drop skills whose prerequisites are no longer met, and skills the job does not have */
function pruneSkills() {
  const all = new Map();
  for (const tr of tiers()) for (const s of tr.skills) all.set(s[0], s);
  let changed = true;
  while (changed) {
    changed = false;
    for (const [n, lv] of Object.entries(S.skills)) {
      const d = all.get(n);
      if (!d || isSpiritSk(n) || (d[2] || []).some(([r, rl]) => (S.skills[r] || 0) < rl)) { delete S.skills[n]; changed = true; }
      else if (lv > d[1]) S.skills[n] = d[1];
    }
  }
}
const tierOf = (name) => tiers().find((t) => t.skills.some((x) => x[0] === name));
const tierLeft = (tier) => tier.points - tier.skills.reduce((a, [n]) => a + (freeSk(n) ? 0 : S.skills[n] || 0), 0);
const curTier = () => tiers().find((x) => x.key === S.ui.skillTier);
/** why a skill cannot be raised now (null = it can): prerequisites, job level, skill points, max level */
function blockReason(n) {
  const d = skillDef(n), T = tiers(), tier = tierOf(n);
  if (!d || !tier) return 'อาชีพนี้ไม่มีสกิลนี้';
  if (isSpiritSk(n)) return linked() ? 'ได้จากบัพ Soul Link แล้ว (ไม่ต้องอัพ)' : 'ได้จากบัพ Soul Link เท่านั้น (เปิดในหน้าต่างบัพ)';
  if ((S.skills[n] || 0) >= d[1]) return 'เลเวลสูงสุดแล้ว';
  const miss = (d[2] || []).filter(([r, rl]) => (S.skills[r] || 0) < rl);
  if (miss.length) return 'ต้องเรียนก่อน: ' + miss.map(([r, rl]) => `${skName(r)} Lv${rl}`).join(', ');
  const isLast = tier === T[T.length - 1];
  if (d[3] && isLast && S.jobLv < d[3]) return `ต้องมี Job Lv ${d[3]} ขึ้นไป`;
  if (!isQuestSk(n) && tierLeft(tier) <= 0) return `Skill Point ของ ${tier.label} หมดแล้ว`;
  return null;
}
/** raise a skill to lv, learning the prerequisites first (like the game's skill window); null = done, else why not */
function raiseTo(n, lv, depth = 0) {
  const d = skillDef(n);
  if (!d) return 'อาชีพนี้ไม่มีสกิลนี้';
  if (lv > d[1] || depth > 30) return 'เลเวลสูงสุดแล้ว';
  for (const [r, rl] of d[2] || []) {
    if ((S.skills[r] || 0) < rl) { const why = raiseTo(r, rl, depth + 1); if (why) return why; }
  }
  while ((S.skills[n] || 0) < lv) {
    const why = blockReason(n);
    if (why) return `${skName(n)}: ${why}`;
    S.skills[n] = (S.skills[n] || 0) + 1;
  }
  return null;
}
function learnWithPrereqs(n, lv) {
  const before = { ...S.skills };
  const why = raiseTo(n, lv);
  if (why) { S.skills = before; skillMsg(why); return false; }
  skillSel = n;
  return true;
}
/** skills that need this one at its current level (it cannot be lowered while they are learned) */
function dependents(n) {
  const lv = S.skills[n] || 0, out = [];
  for (const t of tiers()) for (const [m, , req] of t.skills) if (S.skills[m] && (req || []).some(([r, rl]) => r === n && rl >= lv)) out.push(m);
  return out;
}
/** tree position: column = length of the longest prerequisite chain inside this tab */
function layout(tier) {
  const inTab = new Map(tier.skills.map((s) => [s[0], s]));
  const depth = new Map();
  const dep = (n, seen = new Set()) => {
    if (depth.has(n)) return depth.get(n);
    if (seen.has(n)) return 0;
    seen.add(n);
    const reqs = (inTab.get(n)?.[2] || []).filter(([r]) => inTab.has(r));
    const v = reqs.length ? 1 + Math.max(...reqs.map(([r]) => dep(r, seen))) : 0;
    depth.set(n, v);
    return v;
  };
  tier.skills.forEach(([n]) => dep(n));
  const cols = Math.max(...depth.values()) + 1;
  const rows = new Array(cols).fill(0), pos = new Map();
  // keep a skill on the same row as its first prerequisite when that row is free
  for (const [n, , req] of tier.skills) {
    const c = depth.get(n);
    const parent = (req || []).map(([r]) => pos.get(r)).find(Boolean);
    let r = Math.max(rows[c], parent ? parent.row : 0);
    pos.set(n, { col: c, row: r });
    rows[c] = r + 1;
  }
  return { pos, cols };
}
let skillSel = null;          // skill whose details are shown
const TIER_LABEL = ['Nov.', '1st', '2nd', '3rd', '4th', '5th'];
const KIND = { Passive: 'Passive', Self: 'ใช้กับตัวเอง', Support: 'ใช้กับผู้อื่น', Attack: 'โจมตี', Ground: 'ร่ายบนพื้น' };
function renderSkills() {
  const T = tiers();
  if (!T.length) { $('skillGrid').innerHTML = '<p class="muted">ไม่มีข้อมูลสกิลของอาชีพนี้</p>'; $('skillTabs').innerHTML = ''; return; }
  const granted = build.equip.grantedSkills || {};
  if (S.ui.skillTier !== '__etc' && !T.some((t) => t.key === S.ui.skillTier)) S.ui.skillTier = T[T.length - 1].key;
  $('skillTabs').innerHTML = T.map((t, i) => `<button data-k="${t.key}" class="${t.key === S.ui.skillTier ? 'on' : ''}" data-tip="${esc(t.label)}">${TIER_LABEL[i] || t.label}</button>`).join('') +
    `<button data-k="__etc" class="${S.ui.skillTier === '__etc' ? 'on' : ''}" data-tip="สกิลที่ได้จากอุปกรณ์สวมใส่">Etc</button>`;
  if (S.ui.skillTier === '__etc') {
    // skills granted by worn equipment / cards / combos (item script: skill "X",lv) – fixed level, not bought with points
    const list = Object.entries(granted);
    let h = list.map(([n, g]) => `<div class="cell sk${n === skillSel ? ' sel' : ''}" data-n="${n}" data-tip="${esc(`${skName(n)} Lv ${g.lv}\nจาก: ${g.source}`)}">
      <span class="nm">${esc(skName(n))}</span>${iconS(n)}<span class="lv"><b>Lv ${g.lv}</b></span></div>`).join('');
    h += '<div class="cell empty"></div>'.repeat(Math.max(0, 42 - list.length));
    $('skillGrid').innerHTML = h;
    $('skillPoint').innerHTML = list.length ? `สกิลจากอุปกรณ์ ${list.length} สกิล` : '<span class="muted">ยังไม่มีสกิลจากอุปกรณ์ที่สวมใส่</span>';
    renderSkillInfo();
    return;
  }
  const tier = T.find((t) => t.key === S.ui.skillTier);
  const { pos, cols } = layout(tier);
  const spread = cols <= 4 ? 2 : 1;                       // spread the tree over the 7 columns like the client
  const selReq = new Set((skillDef(skillSel)?.[2] || []).map(([r]) => r));
  const selDep = new Set(tier.skills.filter(([, , req]) => (req || []).some(([r]) => r === skillSel)).map(([n]) => n));
  const cells = new Map();
  let maxRow = 5;
  // positions of the game's skill window (Divine Pride skill tree data): the job tree that shares most skills with this tab
  let best = null, bestHit = 0;
  for (const tree of Object.values(TREEPOS.jobs || {})) {
    const hit = tier.skills.filter(([n]) => tree[n] != null).length;
    if (hit > bestHit) { best = tree; bestHit = hit; }
  }
  const rest = [];
  for (const [n, max] of tier.skills) {
    const ix = best?.[n];
    if (ix != null && !cells.has(`${Math.floor(ix / 7)},${ix % 7}`)) cells.set(`${Math.floor(ix / 7)},${ix % 7}`, [n, max]);
    else rest.push([n, max]);
  }
  for (const [n, max] of rest) {                         // not in the data: tree order into the free cells
    const p = pos.get(n);
    let col = best ? 0 : Math.min(6, p.col * spread), row = best ? 0 : p.row;
    while (cells.has(`${row},${col}`)) { col++; if (col > 6) { col = 0; row++; } }
    cells.set(`${row},${col}`, [n, max]);
  }
  for (const k of cells.keys()) maxRow = Math.max(maxRow, Number(k.split(',')[0]));
  let h = '';
  const LS = linkSkills();
  for (let r = 0; r <= maxRow; r++) for (let c = 0; c < 7; c++) {
    const x = cells.get(`${r},${c}`);
    if (!x) { h += '<div class="cell empty"></div>'; continue; }
    const [n, max] = x, own = S.skills[n] || 0, given = own ? 0 : LS[n] || 0, lv = own || given, why = blockReason(n);
    const lock = !lv && why && why.startsWith('ต้อง');
    // like the client: not learned = icon only (grey when locked, blue frame when it can be learned: click it);
    // learned = "◀ lv / max ▶"
    const can = !lv && !why;
    const cls = ['cell sk', lv ? '' : 'off', lock ? 'locked' : '', can ? 'can' : '', n === skillSel ? 'sel' : '', selReq.has(n) ? 'req' : '', selDep.has(n) ? 'dep' : ''].join(' ');
    const tip = `${skName(n)}` + (given ? `\nLv ${lv} จากบัพ Soul Link (ไม่ใช้ Skill Point)` : lv ? `\nLv ${lv} / ${max}` : can ? '\nคลิกเพื่อเรียน' : '') +
      (isQuestSk(n) && !given ? '\nสกิลเควส: ไม่ใช้ Skill Point' : '') + (why && lv < max && !lv ? `\n${why}` : '');
    h += `<div class="${cls}" data-n="${n}" data-tip="${esc(tip)}"><span class="nm"><span>${esc(skName(n))}</span></span><span class="icw">${iconS(n)}</span>
      ${given ? `<span class="lv link"><b>${lv}</b> Soul Link</span>` : lv ? `<span class="lv"><button data-d="${n}">◀</button><b>${lv} / ${max}</b><button data-u="${n}" ${why ? 'disabled' : ''}>▶</button></span>` : ''}${isQuestSk(n) ? '<span class="qtag" title="สกิลเควส: ไม่ใช้ Skill Point">Q</span>' : ''}</div>`;
  }
  $('skillGrid').innerHTML = h;
  const used = (t) => t.skills.reduce((a, [n]) => a + (freeSk(n) ? 0 : S.skills[n] || 0), 0);
  const left = tier.points - used(tier);
  $('skillPoint').innerHTML = `SkillPoint : <b class="${left < 0 ? 'bad' : ''}">${left}</b> <span class="muted">/ ${tier.points} (${esc(tier.label)})</span>`;
  renderSkillInfo();
}
$('skillTabs').onclick = (e) => { const k = e.target.dataset.k; if (k) { S.ui.skillTier = k; skillSel = null; renderSkills(); save(); } };
$('skillGrid').onclick = (e) => {
  const { u, d } = e.target.dataset;
  if (u) {
    if (!learnWithPrereqs(u, (S.skills[u] || 0) + 1)) return;
  } else if (d) {
    const deps = dependents(d);
    if (deps.length) { skillMsg('ลดไม่ได้: ' + deps.map(skName).join(', ') + ' ต้องใช้สกิลนี้อยู่'); return; }
    setSkill(d, (S.skills[d] || 0) - 1); skillSel = d;
  } else {
    const card = e.target.closest('.sk');
    if (!card) return;
    const n = card.dataset.n;
    // every click on the icon raises the skill by 1 (prerequisites first), like clicking in the game's skill window
    if (learnWithPrereqs(n, (S.skills[n] || 0) + 1)) refresh();
    return;
  }
  refresh();
};
function skillMsg(t) { $('skillPoint').innerHTML = `<span class="bad">${esc(t)}</span>`; flash($('skillPoint')); setTimeout(renderSkills, 2500); }
if ($('skillMax')) $('skillMax').onclick = () => {   // (button removed from the skill window)
  const t = curTier();
  if (!t) return;
  let again = true;
  while (again) { again = false; for (const [n] of t.skills) while (!blockReason(n)) { setSkill(n, (S.skills[n] || 0) + 1); again = true; } }
  refresh();
};
function flash(el) { el.animate([{ background: '#ffd4d4' }, { background: 'transparent' }], { duration: 600 }); }
$('skillReset').onclick = () => { if (!curTier()) return; curTier().skills.forEach(([n]) => delete S.skills[n]); pruneSkills(); refresh(); };
$('siClose').onclick = () => { $('wSkillInfo').hidden = true; $('wCastInfo').hidden = true; castPopFor = null; skillSel = null; renderSkills(); };
// drag the description window by its title bar
(() => {
  const w = $('wSkillInfo'), h = w.querySelector('h2');
  h.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const r = w.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const mv = (ev) => { w.style.left = (ev.clientX - dx) / ZOOM + 'px'; w.style.top = (ev.clientY - dy) / ZOOM + 'px'; };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
})();

// ---- skill details: description built from skill_db, per-level cast / delay / cooldown / SP, and this build's numbers
const ELE_TH = { Neutral: 'ไม่มีธาตุ', Water: 'น้ำ', Earth: 'ดิน', Fire: 'ไฟ', Wind: 'ลม', Poison: 'พิษ', Holy: 'ศักดิ์สิทธิ์', Dark: 'มืด',
  Ghost: 'วิญญาณ', Undead: 'อมตะ', Weapon: 'ตามอาวุธ', Endowed: 'ตามธาตุที่เคลือบ', Random: 'สุ่ม' };
const lvv = (v, lv) => (Array.isArray(v) ? v[Math.min(lv, v.length) - 1] : v);
const sec = (ms) => (ms == null ? '-' : `${+(ms / 1000).toFixed(2)} วิ`);
/** skill ratio code (server C) -> readable formula; null when the code has branches / calls we can't show as one line */
const STAT_TOK = { str: 'STR', agi: 'AGI', vit: 'VIT', int_: 'INT', int: 'INT', dex: 'DEX', luk: 'LUK', pow: 'POW', sta: 'STA', wis: 'WIS', spl: 'SPL', con: 'CON', crt: 'CRT' };
function ratioFormula(code) {
  if (!code) return null;
  let lines = code.split(/;|\n/).map((l) => l.trim()).filter((l) => l && !/^var \w+ = \w+$/.test(l));
  let dmod = null, expr = '100';
  for (const l of lines) {
    let m;
    if ((m = /^RE_LVL_DMOD\((\d+)\)$/.exec(l))) dmod = m[1];
    else if ((m = /^skillratio \+= (.+)$/.exec(l))) expr += ` + ${m[1]}`;
    else if ((m = /^skillratio -= (.+)$/.exec(l))) expr += ` - (${m[1]})`;
    else if ((m = /^skillratio = (.+)$/.exec(l))) expr = m[1];
    else return null;
  }
  expr = expr.replace(/^100 \+ -100 \+ /, '').replace(/^100 \+ -100$/, '0');
  expr = expr.replace(/\bskill_lv\b/g, 'SkillLv').replace(/status_get_lv\(src\)/g, 'BaseLv').replace(/status_get_int\(src\)/g, 'INT')
    .replace(/\bS\.(\w+)/g, (_, k) => STAT_TOK[k] || k.toUpperCase()).replace(/SD\.status\.job_level/g, 'JobLv')
    .replace(/pc_checkskill\(SD, (\w+)\)/g, (_, k) => `Lv(${k})`).replace(/\*/g, '×');
  if (/[(){}?:&|!<>=]/.test(expr.replace(/\(|\)/g, '').replace(/Lv\([^)]*\)/g, ''))) return null;
  return { expr, dmod };
}
function fillFormula(f, lv) {
  const t = build.status.total, v = { SkillLv: lv, BaseLv: build.status.baseLv, JobLv: build.status.jobLv };
  Object.values(STAT_TOK).forEach((k) => { v[k] = t[k.toLowerCase()] ?? 0; });
  return f.expr.replace(/\b(SkillLv|BaseLv|JobLv|STR|AGI|VIT|INT|DEX|LUK|POW|STA|WIS|SPL|CON|CRT)\b/g, (k) => v[k] ?? k)
    .replace(/Lv\((\w+)\)/g, (_, id) => S.skills[id] || 0);
}
const SKILL_TYPE_TH = { Weapon: 'กายภาพ', Magic: 'เวทมนตร์', Misc: 'อื่นๆ' };
function skillRatios(n, info) {
  if (!db.skills.skills[n] || !info.type || (info.flags || []).includes('NoDamage')) return null;
  const out = [];
  for (let lv = 1; lv <= info.maxLv; lv++) {
    try { const dm = calculateDamage(db, build, { mobId: S.mobId, skill: n, level: lv, debuffs: S.debuffs }); out.push({ lv, ratio: dm.ratio, avg: dm.avg, cast: dm.cast }); }
    catch { return null; }
  }
  return out;
}
let castPopFor = null;
function renderSkillInfo() {
  const box = $('skillInfo');
  const n = skillSel, info = SKILLINFO[n], d = skillDef(n);
  if (!n || !info) { $('wSkillInfo').hidden = true; $('wCastInfo').hidden = true; return; }
  $('siTitle').textContent = 'Skill Info';
  const granted = build.equip.grantedSkills?.[n];
  const learned = Math.max(S.skills[n] || 0, granted?.lv || 0), show = Math.max(1, learned);
  const g = (t) => `<span class="c7">${t}:</span> `;
  const range = (v) => (Array.isArray(v) ? (Math.min(...v) === Math.max(...v) ? sec(v[0]) : `${sec(Math.min(...v)).replace(' วิ', '')} ~ ${sec(Math.max(...v))}`) : sec(v));
  const L = [];
  L.push(`${g('Max Lv')}${info.maxLv}`);
  if (info.type) L.push(`${g('ประเภท')}<span class="co">${SKILL_TYPE_TH[info.type] || info.type}</span>`);
  L.push(`${g('เป้าหมาย')}${KIND[info.target] || info.target}`);
  if (info.ele && info.type && !(info.flags || []).includes('NoDamage')) L.push(`${g('ธาตุ')}${esc(ELE_TH[lvv(info.ele, show)] || lvv(info.ele, show))}`);
  if (info.range) L.push(`${g('ระยะ')}${Math.abs(lvv(info.range, show))} ช่อง`);
  if (info.area) L.push(`${g('พื้นที่')}${lvv(info.area, show) * 2 + 1}×${lvv(info.area, show) * 2 + 1} ช่อง`);
  if (info.cast) L.push(`${g('เวลาร่ายแปรผัน')}${range(info.cast)}`);
  if (info.fixedCast) L.push(`${g('เวลาร่ายคงที่')}${range(info.fixedCast)}`);
  if (info.cooldown) L.push(`${g('คูลดาวน์')}${range(info.cooldown)}`);
  if (info.sp) L.push(`${g('SP')}${Array.isArray(info.sp) ? `${Math.min(...info.sp)} ~ ${Math.max(...info.sp)}` : info.sp}`);
  if (info.weapons) L.push(`${g('อาวุธที่ใช้ได้')}${info.weapons.join(', ')}`);
  if (info.spheres) L.push(`${g('Spirit Sphere')}${lvv(info.spheres, show)} ลูก`);
  if (info.items) L.push(g('ไอเท็มที่ใช้') + info.items.map(([it, a, l]) => `<span class="cb">${esc(it)}</span> ${a} ชิ้น${l ? ` (Lv${l})` : ''}`).join(', '));
  if (d?.[2]?.length) L.push(g('ต้องเรียนก่อน') + d[2].map(([q, ql]) => `<span class="${(S.skills[q] || 0) >= ql ? 'good' : 'bad'}">${esc(skName(q))} Lv${ql}</span>`).join(', '));
  if (d?.[3]) L.push(`${g('ต้องมี Job Lv')}${d[3]}`);
  if (granted && !S.skills[n]) L.push(`<span class="cg">ได้จากอุปกรณ์: ${esc(granted.source)} (Lv ${granted.lv})</span>`);
  const rat = skillRatios(n, info);
  const base = info.type === 'Magic' ? 'MATK' : 'ATK';
  let lvLines = '';
  if (rat) lvLines = rat.map((x) => `<span class="cg">[Lv ${x.lv}]</span> ${base} ${x.ratio}%`).join('<br>');
  const sc = db.sc.buffs?.[n];
  if (!rat && sc && info.duration) lvLines = Array.from({ length: info.maxLv }, (_, i) => `<span class="cg">[Lv ${i + 1}]</span> ระยะเวลา ${sec(lvv(info.duration, i + 1))}`).join('<br>');
  // extra: formula with this character's numbers
  let ex = '';
  if (rat && learned) {
    const f = ratioFormula(db.skills.skills[n].ratio), cur = rat[Math.min(learned, rat.length) - 1];
    const lines = [];
    if (f) {
      lines.push(`ตัวคูณ = (${esc(f.expr)})%${f.dmod ? ` × BaseLv / ${f.dmod}` : ''}`);
      lines.push(`<b>= (${esc(fillFormula(f, learned))})%${f.dmod ? ` × ${build.status.baseLv} / ${f.dmod}` : ''}</b>`);
    }
    lines.push(`<b>ตัวคูณ Lv ${learned} = ${cur.ratio}%</b>`);
    lines.push(`Damage = ${base} × ${cur.ratio}% → เฉลี่ย <b>${Math.round(cur.avg).toLocaleString()}</b>`);
    ex = `<div class="ex"><div class="t">วิธีคำนวณ (ตัวละครตอนนี้)</div><div class="formula">${lines.join('<br>')}</div></div>`;
  } else if (sc && learned) {
    const act = build.buffs.active[sc.sc];
    ex = `<div class="ex"><div class="t">ตอนนี้</div><div>${act ? `บัพทำงานอยู่ (Lv${act.val1})` : 'เปิดบัพนี้ได้ในหน้าต่าง บัพ'}</div></div>`;
  }
  const hasCast = info.cast || info.fixedCast || info.delay || info.cooldown;
  box.innerHTML = `<div class="hd">${iconS(n)}<span class="nm">${esc(info.name)}</span><span class="c7">(Lv ${learned})</span>
      ${hasCast ? '<button class="clk" id="siClock" title="เวลาร่าย"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></button>' : ''}</div>
    <div class="tx">${SKILLDESC[n] ? roText(SKILLDESC[n]).replace(/\n/g, '<br>') : `${L.join('<br>')}${lvLines ? `<br><br>${lvLines}` : ''}`}</div>${ex}`;
  if (castPopFor === n) renderCastInfo(); else $('wCastInfo').hidden = true;
}
function renderCastInfo() {
  const n = castPopFor, info = SKILLINFO[n];
  if (!n || !info) { $('wCastInfo').hidden = true; return; }
  const r = build.status, learned = S.skills[n] || 0;
  const vct = 1 - Math.min(1, Math.sqrt(Math.max(0, r.total.dex * 2 + r.total.int) / 530));
  const varRate = 1 - Math.min(100, -(r.variableCastRate || 0)) / 100;
  const fixRate = 1 - Math.min(100, -(r.fixedCastRate || 0)) / 100;
  const real = (lv) => {
    const c = lvv(info.cast, lv) || 0, f = Math.max(0, (lvv(info.fixedCast, lv) || 0) + (r.fixedCast || 0));
    return Math.max(0, Math.trunc(c * (info.castIgnoreDex ? 1 : vct) * varRate)) + Math.trunc(f * fixRate);
  };
  const v = (k, lv) => (info[k] == null ? '-' : sec(lvv(info[k], lv)));
  $('ciTitle').textContent = `เวลาร่าย: ${info.name}`;
  $('castInfo').innerHTML = `<table class="lvtab"><tr><th>Lv</th><th>ร่ายแปรผัน</th><th>ร่ายคงที่</th><th>ร่ายจริง</th><th>ดีเลย์</th><th>คูลดาวน์</th></tr>` +
    Array.from({ length: info.maxLv }, (_, i) => i + 1).map((lv) => `<tr class="${lv === learned ? 'cur' : ''}"><td>${lv}</td><td>${v('cast', lv)}</td><td>${v('fixedCast', lv)}</td>
      <td>${info.cast || info.fixedCast ? sec(real(lv)) : '-'}</td><td>${v('delay', lv)}</td><td>${v('cooldown', lv)}</td></tr>`).join('') + '</table>';
  const w = $('wCastInfo'), si = $('wSkillInfo').getBoundingClientRect();
  if (w.hidden) { w.style.left = (si.right + 8) / ZOOM + 'px'; w.style.top = si.top / ZOOM + 'px'; }
  w.hidden = false;
}
$('skillInfo').addEventListener('click', (e) => {
  if (e.target.closest('#siClock')) { castPopFor = castPopFor === skillSel && !$('wCastInfo').hidden ? null : skillSel; if (castPopFor) renderCastInfo(); else $('wCastInfo').hidden = true; }
});
$('ciClose').onclick = () => { $('wCastInfo').hidden = true; castPopFor = null; };

// ------------------------------------------------------------------ 2. status (client layout)
function renderStatus() {
  const r = build.status, eq = build.equip.status;
  const st = (k, base, total, cost, kind, dis) => `<div class="st"><span class="k">${k[0].toUpperCase() + k.slice(1)}</span>
    <span class="b"><input type="number" data-${kind}="${k}" value="${base}" min="${kind === 'st' ? 1 : 0}" ${dis ? 'disabled' : ''}><span class="plus">${total - base ? (total - base > 0 ? '+' : '') + (total - base) : ''}</span></span>
    <button data-${kind}up="${k}" ${cost == null || dis ? 'disabled' : ''}>▲</button><span class="c">${cost ?? ''}</span></div>`;
  const v = (k, x) => `<div class="v"><span>${k}</span><span>${x}</span></div>`;
  const atkR = (eq.weaponAtk || 0) + (eq.refineAtk || 0) + (eq.equipAtk || 0);
  const matkR = (eq.weaponMatk || 0) + (eq.refineMatk || 0) + (eq.equipMatk || 0);
  $('statusBox').innerHTML = `<div>${STATS.map((k) => st(k, r.base[k], r.total[k], r.nextCost[k], 'st')).join('')}</div>
    <div class="vals">${v('Atk', `${r.atk} + ${atkR}`)}${v('Def', `${r.hardDef} + ${r.def}`)}${v('Matk', `${r.matk} + ${matkR}`)}${v('Mdef', `${r.hardMdef} + ${r.mdef}`)}
    ${v('Hit', r.hit)}${v('Flee', `${r.flee} + ${r.perfectDodge}`)}${v('Critical', r.crit)}${v('Aspd', r.aspd)}
    ${v('Status Point', `<b class="${r.points.left < 0 ? 'bad' : ''}">${r.points.left}</b>`).replace('class="v"', 'class="v sp"')}</div>`;
  const traits = (r.traitPoints?.total || 0) > 0;
  // always shown; before a 4th job the points cannot be raised (equipment bonuses still show)
  $('traitBox').innerHTML = `<div${traits ? '' : ' class="locked" data-tip="อัพได้เฉพาะอาชีพขั้น 4"'}>${TRAITS.map((k) => st(k, traits ? S.trait[k] || 0 : 0, r.total[k] ?? 0, traits ? 1 : null, 'tr', !traits)).join('')}</div>
    <div class="vals">${v('P.Atk', r.patk)}${v('Res', r.res)}${v('S.Matk', r.smatk)}${v('Mres', r.mres)}${v('H.Plus', r.hplus)}<div></div>${v('C.Rate', r.crate)}<div></div>
    ${v('T.Status Point', traits ? `<b class="${(r.traitPoints?.left || 0) < 0 ? 'bad' : ''}">${r.traitPoints?.left ?? 0}</b>` : '<span class="muted" title="อัพได้เฉพาะอาชีพขั้น 4">-</span>').replace('class="v"', 'class="v sp"')}</div>`;
  $('hpsp').innerHTML = `<span>HP <b>${r.hp.toLocaleString()}</b></span><span>SP <b>${r.sp.toLocaleString()}</b></span>` +
    `<span class="muted">Weight ${r.weight}</span>`;
}
const statInput = (e) => {
  const { st, tr, stup, trup } = e.target.dataset;
  if (st) S.base[st] = Math.min(statMax(), Math.max(1, Number(e.target.value) || 1));
  else if (tr) S.trait[tr] = Math.min(TRAIT_MAX, Math.max(0, Number(e.target.value) || 0));
  else if (stup) S.base[stup] = Math.min(statMax(), S.base[stup] + 1);
  else if (trup) S.trait[trup] = Math.min(TRAIT_MAX, (S.trait[trup] || 0) + 1);
  else return;
  refresh();
};
// ---- chat-style status commands, like the client: /str+ 130 · /int- 10 · /reset
const TRAIT_MAX = db.status.maxTrait || 110;
const statMax = () => Math.min(130, build.status.job.maxStat || 130);
function runStatCommand(line) {
  const out = [];
  for (const raw of line.split(/[;\n]/).map((x) => x.trim()).filter(Boolean)) {
    if (/^\/reset$/i.test(raw)) {
      STATS.forEach((k) => { S.base[k] = 1; }); TRAITS.forEach((k) => { S.trait[k] = 0; });
      out.push(['Status และ Advanced Status ถูก reset แล้ว']); continue;
    }
    const m = /^\/(str|agi|vit|int|dex|luk|pow|sta|wis|spl|con|crt)\s*([+-])\s*(\d*)$/i.exec(raw);
    if (!m) { out.push([`ไม่รู้จักคำสั่ง: ${raw}`, 1]); continue; }
    const k = m[1].toLowerCase(), plus = m[2] === '+', n = m[3] === '' ? 1 : Number(m[3]);
    const isTrait = TRAITS.includes(k);
    if (isTrait && !((build.status.traitPoints?.total || 0) > 0)) { out.push([`${k.toUpperCase()}: มีเฉพาะอาชีพขั้น 4`, 1]); continue; }
    const cur = isTrait ? (S.trait[k] || 0) : S.base[k];
    const lo = isTrait ? 0 : 1, hi = isTrait ? TRAIT_MAX : statMax();
    let v = cur;
    if (!plus) v = Math.max(lo, cur - n);
    else {
      // like the client: raise one point at a time while there are status points left
      let left = isTrait ? (build.status.traitPoints?.left ?? 0) : build.status.points.left;
      while (v < hi && v - cur < n) {
        const c = isTrait ? 1 : statCost(v);
        if (c > left) break;
        left -= c; v++;
      }
    }
    if (isTrait) S.trait[k] = v; else S.base[k] = v;
    const note = plus && v - cur < n ? (v >= hi ? ` (สูงสุด ${hi})` : ' (Status Point ไม่พอ)') : (!plus && cur - v < n ? ` (ต่ำสุด ${lo})` : '');
    out.push([`${k.toUpperCase()} ${cur} → ${v}${note}`, note && v === cur ? 1 : 0]);
    refresh();                                        // later commands of the same line see the new points
  }
  refresh();
  $('stCmdLog').innerHTML = out.map(([t, bad]) => `<div class="${bad ? 'bad' : ''}">${esc(t)}</div>`).join('') + $('stCmdLog').innerHTML;
}
const cmdHist = [];
let cmdPos = 0;
$('stCmd').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { const v = $('stCmd').value.trim(); if (v) { runStatCommand(v); cmdHist.push(v); cmdPos = cmdHist.length; } $('stCmd').value = ''; }
  else if (e.key === 'ArrowUp' && cmdPos > 0) { $('stCmd').value = cmdHist[--cmdPos]; e.preventDefault(); }
  else if (e.key === 'ArrowDown') { cmdPos = Math.min(cmdHist.length, cmdPos + 1); $('stCmd').value = cmdHist[cmdPos] || ''; }
});
$('stCmdGo').onclick = () => { const v = $('stCmd').value.trim(); if (v) runStatCommand(v); $('stCmd').value = ''; };
$('statusBox').onchange = statInput; $('statusBox').onclick = (e) => e.target.tagName === 'BUTTON' && statInput(e);
$('traitBox').onchange = statInput; $('traitBox').onclick = (e) => e.target.tagName === 'BUTTON' && statInput(e);

// ------------------------------------------------------------------ 3. equipment (slots left / character / slots right)
const EQ_LAYOUT = {     // [slot, label, column (1 left / 2 middle / 3 right), row]
  general: [['headTop', 'head', 1, 1], ['headMid', 'head', 3, 1], ['headLow', 'head', 1, 2], ['armor', 'body', 3, 2],
    ['weapon', 'R-hand', 1, 3], ['shield', 'L-hand', 3, 3], ['garment', 'robe', 1, 4], ['shoes', 'shoes', 3, 4],
    ['accR', 'accessory', 1, 5], ['ammo', 'ammo', 2, 5], ['accL', 'accessory', 3, 5]],
  special: [['costumeTop', 'head', 1, 1], ['costumeMid', 'head', 3, 1], ['costumeLow', 'head', 1, 2], ['shadowArmor', 'armor', 3, 2],
    ['shadowWeapon', 'weapon', 1, 3], ['shadowShield', 'shield', 3, 3], ['costumeGarment', 'robe', 1, 4], ['shadowShoes', 'shoes', 3, 4],
    ['shadowAccR', 'accessory', 1, 5], ['pet', 'pet', 2, 5], ['shadowAccL', 'accessory', 3, 5]],   // pet: not an equipment slot (S.pet)
};
const fits = (it, slot) => it && it.loc.some((l) => SLOTS[slot].loc.includes(l));
function itemLabel(x) {
  const it = db.equip.items[x.id];
  if (!it) return `#${x.id}`;
  return `${x.refine ? '+' + x.refine + ' ' : ''}${it.name}${x.grade ? ` [${GRADES[x.grade]}]` : ''}${it.slots ? ` [${it.slots}]` : ''}`;
}
// ---- random options ("ออฟ") from the server's option groups (data/randomopt.json, tools/build_randomopt.py)
/** script of one chosen option: { o: 'VAR_ATKPERCENT', v: 5 } */
function roScript(o) {
  if (o?.o) { const src = RANDOPT.options[o.o]; return src ? src.replace(/getrandomoptinfo\(ROA_VALUE\)/g, String(o.v)) : null; }
  return optionScript(o);                                   // older saves (free options)
}
function roLabel(o) {
  if (!o?.o) return OPTIONS[o?.k]?.label(o) || '';
  const src = RANDOPT.options[o.o] || '';
  const m = /bonus\d?\s+(\w+)(?:,([^,;]+))?,getrandomoptinfo/.exec(src);
  if (m) { const l = labelOf(m[1] + (m[2] ? ':' + m[2] : ''), o.v, db); if (l) return `${l.text} ${l.v}`.trim(); }
  const fx = /bonus\s+b(Atk|Def)Ele,Ele_(\w+);/.exec(src);
  if (fx) return `${fx[1] === 'Atk' ? 'ธาตุอาวุธ' : 'ธาตุเกราะ'}: ${fx[2]}`;
  if (/^ATTR_TOLERACE_ALLBUTNOTHING$/.test(o.o)) return `ลด Damage จากทุกธาตุ (ยกเว้น Neutral) ${o.v}%`;
  return `${o.o.replace(/_/g, ' ').toLowerCase()} ${o.v}`;
}
const roGroups = (id) => (RANDOPT.items[id] || []).filter((g) => RANDOPT.groups[g]);
function itemSub(x) {
  const n = (id) => db.equip.items[id]?.name || id;
  return [...x.cards.filter(Boolean).map(n), ...x.enchants.filter(Boolean).map(n), ...x.options.map(roLabel).filter(Boolean)].join(', ');
}
function renderEquip() {
  document.querySelectorAll('#equipTabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === S.ui.equipTab));
  if (!EQ_LAYOUT[S.ui.equipTab]) S.ui.equipTab = 'general';
  const list = EQ_LAYOUT[S.ui.equipTab];
  const lk = S.ui.look;
  let h = `<div class="char"><canvas id="charCv" hidden></canvas><img id="charImg" src="../costume/thumbs/job/${S.jobId}.png" alt="" onerror="this.style.visibility='hidden'"></div>
    <div class="look"><select data-look="gender" title="เพศ"><option value="1"${lk.gender === 1 ? ' selected' : ''}>ชาย</option><option value="0"${lk.gender === 0 ? ' selected' : ''}>หญิง</option></select>
    <select data-look="hair" title="ทรงผม"></select><select data-look="color" title="สีผม"></select></div>`;
  list.forEach(([slot, lab, col, row]) => {
    if (slot === 'pet') {           // the pet taken along (inventory tab "pet")
      const p = S.pet && db.pets?.[S.pet.id];
      h += `<div class="slot mid${p ? '' : ' empty'}" style="grid-column:${col};grid-row:${row}" data-slot="pet"${p ? ` data-pet="${esc(S.pet.id)}"` : ''}>
        ${p ? iconI(p.egg) : ''}<span class="n">${p ? esc(p.name) : lab}</span></div>`;
      return;
    }
    const x = invItem(S.equipped[slot]);
    const right = col === 3;
    const style = `grid-column:${col};grid-row:${row}`;
    const lockR = x ? itemUsableBy(db.equip, db.equip.items[x.id], build.classId, build.status.baseLv) : { ok: true };
    // (charms / Soul Talisman are chosen in the ammo tab only: they are used up by skills, not worn)
    h += `<div class="slot${right ? ' r' : ''}${col === 2 ? ' mid' : ''}${x ? '' : ' empty'}${lockR.ok ? '' : ' lock'}" style="${style}" data-slot="${slot}">
      ${x ? iconI(x.id) : ''}<span class="n">${x ? esc(itemLabel(x)) : lab}</span></div>`;
  });
  $('equipGrid').innerHTML = h;
  drawSprite();
}
// ---- character sprite with the worn headgears / garment (sim/sprite.js)
async function drawSprite() {
  const lk = S.ui.look, cv = $('charCv');
  if (!cv) return;
  const lock = await genderLock(S.jobId), gender = lock >= 0 ? lock : lk.gender;   // Bard / Dancer lines: one gender only
  const gs = document.querySelector('#equipGrid [data-look=gender]');
  if (gs) { gs.value = String(gender); gs.disabled = lock >= 0; gs.title = lock >= 0 ? 'อาชีพนี้มีเพศเดียว' : 'เพศ'; }
  const styles = await hairStyles(gender);
  if (styles.length) {
    if (!styles.some((x) => x[0] === lk.hair)) lk.hair = styles[0][0];
    const pals = styles.find((x) => x[0] === lk.hair)[1];
    if (!pals.some((p) => p[0] === lk.color)) lk.color = pals[0]?.[0] ?? 0;
    const hs = document.querySelector('#equipGrid [data-look=hair]'), cs = document.querySelector('#equipGrid [data-look=color]');
    if (hs) hs.innerHTML = styles.map(([n]) => `<option value="${n}"${n === lk.hair ? ' selected' : ''}>ผม ${n}</option>`).join('');
    if (cs) cs.innerHTML = pals.map(([n]) => `<option value="${n}"${n === lk.color ? ' selected' : ''}>สี ${n}</option>`).join('');
  }
  const worn = {};
  for (const [slot, uid] of Object.entries(S.equipped)) { const x = invItem(uid); if (x) worn[slot] = x.id; }
  drawCharacter(cv, S.jobId, worn, lk, (ok) => {
    if (!cv.isConnected) return;
    if (!ok) { cv.hidden = true; const img = $('charImg'); if (img) img.hidden = false; return; }   // no sprite: job picture
    cv.hidden = false; const img = $('charImg'); if (img) img.hidden = true;
  });
}
$('equipGrid').onchange = (e) => {
  const k = e.target.dataset.look;
  if (k) { S.ui.look[k] = +e.target.value; save(); drawSprite(); }
};
$('equipTabs').onclick = (e) => { const t = e.target.dataset.t; if (t) { S.ui.equipTab = t; renderEquip(); save(); } };
$('equipGrid').onclick = (e) => {
  const el = e.target.closest('.slot');
  if (el && el.dataset.slot === 'pet') { S.ui.invTab = 'pet'; invSearch = ''; renderInv(); save(); return; }   // pets: inventory tab "pet"
  if (el && el.dataset.slot === 'ammo') { S.ui.invTab = 'ammo'; invSearch = ''; renderInv(); save(); $('wInv')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }   // ammo lives in its own pouch
  if (el && !S.equipped[el.dataset.slot]) pickForSlot(el.dataset.slot);
};
$('equipGrid').ondblclick = (e) => {
  const el = e.target.closest('.slot');
  if (el?.dataset.slot === 'pet') { if (S.pet) { S.pet = null; refresh(); } return; }     // double click: leave the pet at home
  if (el && S.equipped[el.dataset.slot]) { delete S.equipped[el.dataset.slot]; refresh(); }
};
function pickForSlot(slot) {
  const rows = S.inventory.filter((x) => fits(db.equip.items[x.id], slot)).map((x) => {
    const u = itemUsableBy(db.equip, db.equip.items[x.id], build.classId, build.status.baseLv);
    return `<div class="it${u.ok ? '' : ' off'}${S.equipped[slot] === x.uid ? ' eq' : ''}">${iconI(x.id)}<span class="nm">${esc(itemLabel(x))}
      <div class="sub">${esc(itemSub(x))}${u.ok ? '' : ` · <span class="bad">${esc(u.reason)}</span>`}</div></span>
      <button data-wear="${x.uid}" ${u.ok ? '' : 'disabled'}>สวมใส่</button></div>`;
  }).join('') || '<p class="muted">ยังไม่มีไอเท็มที่ใส่ช่องนี้ได้ใน Inventory — สร้างได้ที่ Equipment Craft</p>';
  openModal(`เลือกไอเท็ม: ${slot}`, `${S.equipped[slot] ? '<p><button data-off="1">ถอดออก</button></p>' : ''}${rows}`, (e) => {
    if (e.target.dataset.off) { delete S.equipped[slot]; closeModal(); refresh(); }
    const uid = e.target.dataset.wear;
    if (uid) { wear(uid, slot); closeModal(); refresh(); }
  });
}
function wear(uid, slot) {
  for (const [s, u] of Object.entries(S.equipped)) if (u === uid) delete S.equipped[s];
  S.equipped[slot] = uid;
  const it = db.equip.items[invItem(uid).id];
  if (slot === 'weapon' && it.loc.includes('Both_Hand') && S.equipped.shield) {
    const sh = db.equip.items[invItem(S.equipped.shield)?.id];
    if (sh?.type !== 'Weapon') delete S.equipped.shield;      // two-handed weapon: no shield
  }
}

// ------------------------------------------------------------------ 4. equipment status
function renderEqStat() {
  $('eqStatTabs').innerHTML = STAT_TABS.map(([k, lab]) => `<button data-k="${k}" class="${k === S.ui.eqTab ? 'on' : ''}">${lab}</button>`).join('');
  const T = build.equip.totals || {};
  const rows = [];
  for (const [key, v] of Object.entries(T)) {
    if (S.ui.eqTab !== 'all' && categoryOf(key) !== S.ui.eqTab) continue;
    const l = labelOf(key, v, db);
    if (l) rows.push(l);
  }
  rows.sort((a, b) => a.order - b.order || a.text.localeCompare(b.text));
  for (const [sk, x] of Object.entries(build.equip.grantedSkills || {})) rows.push({ v: 'Lv' + x.lv, text: `ใช้สกิล ${skName(sk)} ได้` });
  while (rows.length < 18) rows.push({ v: '', text: '' });
  $('eqStatList').innerHTML = rows.map((r) => `<div class="r" data-tip="${esc(r.text)}"><span class="v">${esc(r.v)}</span><span class="t">${esc(r.text)}</span></div>`).join('');
}
$('eqStatTabs').onclick = (e) => { const k = e.target.dataset.k; if (k) { S.ui.eqTab = k; renderEqStat(); save(); } };

// ------------------------------------------------------------------ 5. inventory (icon grid)
let invSearch = '';
const SC_NAME = {};
for (const b of Object.values(db.sc.buffs || {})) if (b.sc && !SC_NAME[b.sc]) SC_NAME[b.sc] = b.name;
const scLabel = (g) => SC_NAME[g] || String(g).replace(/^SC_/, '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
const fill = (h, n) => h + '<div class="ii blank"></div>'.repeat(Math.max(0, 56 - n) + (7 - (Math.max(n, 56) % 7)) % 7);
function renderInv() {
  document.querySelectorAll('#invTabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === S.ui.invTab));
  const q = invSearch.toLowerCase();
  if (S.ui.invTab === 'cons') {
    $('invTools').innerHTML = `<input id="invQ" placeholder="ค้นหา…" value="${esc(invSearch)}">
      <label class="chk" data-tip="แสดงไอเท็มที่อาชีพนี้ใช้ไม่ได้ด้วย"><input type="checkbox" id="invAll" ${S.ui.invAll ? 'checked' : ''}> ทั้งหมด</label>`;
    const on = new Set(S.consumables);
    const replaced = new Set(build.consumables?.replaced || []);
    const list = consumableAvailability(db, build).filter((c) => (on.has(c.id) || ((S.ui.invAll || c.usable) && c.inGame)) &&
      (!q || c.name.toLowerCase().includes(q) || String(c.id) === q));
    list.sort((a, b) => a.id - b.id);   // by item id
    const h = list.map((c) => `<div class="ii${on.has(c.id) ? ' on' : ''}${c.usable ? '' : ' off'}${replaced.has(c.id) ? ' weak' : ''}" data-cons="${c.id}">${iconI(c.id)}</div>`).join('');
    $('invList').innerHTML = fill(h, list.length);
    $('invFoot').innerHTML = `<span>ใช้อยู่ ${S.consumables.length}</span><span class="grow"></span><button id="consClear">เลิกใช้ทั้งหมด</button>`;
  } else if (S.ui.invTab === 'ammo') {
    $('invTools').innerHTML = `<input id="invQ" placeholder="ค้นหา…" value="${esc(invSearch)}">`;
    const P = ammoPouch(), worn = invItem(S.equipped.ammo)?.id;
    const match = (n, id) => !q || n.toLowerCase().includes(q) || String(id) === q;
    let h = P.list.filter((x) => match(x.it.name, x.id))
      .map((x) => `<div class="ii${worn === x.id ? ' on' : ''}" data-ammo="${x.id}" data-tip="${esc(x.it.name)}${x.it.atk ? ' · ATK ' + x.it.atk : ''}">${iconI(x.id)}</div>`).join('');
    let n = h ? h.split('data-ammo').length - 1 : 0;
    if (P.charms) for (const [id, type, name, th] of CHARMS) if (match(name, id)) {
      h += `<div class="ii${S.charm?.type === type ? ' on' : ''}" data-charm="${type}" data-tip="${esc(name)} — ยันต์ธาตุ${th} (สกิล Kagerou / Oboro)">${iconI(id)}</div>`; n++;
    }
    if (P.talisman && match(TALISMAN[1], TALISMAN[0])) {
      h += `<div class="ii${S.talisman ? ' on' : ''}" data-talisman="1" data-tip="${TALISMAN[1]} — ยันต์ที่สกิล Soul Ascetic ใช้ (ไม่มีผลต่อค่าสถานะ)">${iconI(TALISMAN[0])}</div>`; n++;
    }
    $('invList').innerHTML = n ? fill(h, n) : '<p class="muted" style="padding:8px">อาชีพนี้ไม่มีลูกธนู / กระสุน / ยันต์ที่ใช้ได้</p>';
    const w = worn && db.equip.items[worn];
    const ch = P.charms && S.charm && CHARMS.find((c) => c[1] === S.charm.type);
    $('invFoot').innerHTML = (w ? `<span>${esc(w.name)}</span>` : '<span class="muted">ดับเบิลคลิกเพื่อใส่</span>') +
      (ch ? `<span>${esc(ch[2])} ×</span><select id="charmN">${Array.from({ length: 10 }, (_, i) => `<option ${S.charm.count === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select>` : '') +
      `<span class="grow"></span>${w || ch ? '<button id="ammoOff">ถอดทั้งหมด</button>' : ''}`;
  } else if (S.ui.invTab === 'pet') {
    // pets (data/pets.json): one pet at a time, its bonus by intimacy
    $('invTools').innerHTML = `<input id="invQ" placeholder="ค้นหาสัตว์เลี้ยง…" value="${esc(invSearch)}">`;
    const list = Object.entries(db.pets || {}).filter(([, p]) => !q || p.name.toLowerCase().includes(q) || (p.eggName || '').toLowerCase().includes(q));
    const h = list.map(([k, p]) => `<div class="ii${S.pet?.id === k ? ' on' : ''}${p.script ? '' : ' off'}" data-pet="${esc(k)}" data-tip="${esc(p.name)}${p.note ? ' · ' + esc(p.note) : ''}">${iconI(p.egg)}</div>`).join('');
    $('invList').innerHTML = fill(h, list.length);
    const cur = S.pet && db.pets?.[S.pet.id];
    const IN = [['loyal', 'Loyal'], ['cordial', 'Cordial'], ['neutral', 'Neutral'], ['shy', 'Shy'], ['awkward', 'Awkward']];
    $('invFoot').innerHTML = cur ? `<span>${esc(cur.name)}</span><select id="petInt">${IN.map(([v, t]) => `<option value="${v}" ${(S.pet.intimacy || 'loyal') === v ? 'selected' : ''}>${t}</option>`).join('')}</select><span class="grow"></span><button id="petOff">ไม่ใช้</button>`
      : '<span class="muted">ดับเบิลคลิกไข่เพื่อพาสัตว์เลี้ยงไปด้วย</span>';
  } else {
    $('invTools').innerHTML = `<input id="invQ" placeholder="ค้นหา…" value="${esc(invSearch)}">`;
    const worn = new Set(Object.values(S.equipped));
    // worn pieces leave the inventory (like in the game) and come back when taken off
    const list = S.inventory.filter((x) => !worn.has(x.uid) && !x.ammo && db.equip.items[x.id]?.type !== 'Ammo' && (!q || itemLabel(x).toLowerCase().includes(q)))
      .sort((a, b) => a.id - b.id || (b.refine || 0) - (a.refine || 0));
    const h = list.map((x) => { const u = itemUsableBy(db.equip, db.equip.items[x.id], build.classId, build.status.baseLv);
      return `<div class="ii${worn.has(x.uid) ? ' eq' : ''}${u.ok ? '' : ' off'}" data-inv="${x.uid}">${iconI(x.id)}${x.refine ? `<span class="cnt">+${x.refine}</span>` : ''}</div>`; }).join('');
    $('invList').innerHTML = fill(h, list.length);
    $('invFoot').innerHTML = `<span>${S.inventory.filter((x) => !x.ammo).length}/${MAX_INV}</span><span class="grow"></span><button id="invNew">+ คราฟใหม่</button>`;
  }
}
$('invTabs').onclick = (e) => { const t = e.target.dataset.t; if (t) { S.ui.invTab = t; invSearch = ''; renderInv(); save(); } };
$('wInv').addEventListener('input', (e) => { if (e.target.id === 'invQ') { invSearch = e.target.value; const p = e.target.selectionStart; renderInv(); $('invQ').focus(); $('invQ').setSelectionRange(p, p); } });
$('wInv').addEventListener('change', (e) => {
  if (e.target.id === 'invAll') { S.ui.invAll = e.target.checked; renderInv(); save(); }
  if (e.target.id === 'charmN' && S.charm) { S.charm = { ...S.charm, count: Number(e.target.value) }; refresh(); }
  if (e.target.id === 'petInt' && S.pet) { S.pet = { ...S.pet, intimacy: e.target.value }; refresh(); }
});
$('wInv').addEventListener('click', (e) => {
  if (e.target.id === 'consClear') { S.consumables = []; refresh(); return; }
  if (e.target.id === 'petOff') { S.pet = null; refresh(); return; }
  if (e.target.id === 'ammoOff') { if (invItem(S.equipped.ammo)?.ammo) wearAmmo(invItem(S.equipped.ammo).id); else delete S.equipped.ammo; S.charm = null; refresh(); return; }
  if (e.target.id === 'invNew') { openCraft(newDraft()); return; }
  const el = e.target.closest('[data-cons],[data-inv],[data-pet],[data-ammo],[data-charm],[data-talisman]');
  if (el) { document.querySelectorAll('#invList .ii.sel').forEach((x) => x.classList.remove('sel')); el.classList.add('sel'); }
});
// double click: use a consumable (again = stop using) / wear or take off equipment, like the client
$('wInv').addEventListener('dblclick', (e) => {
  const c = e.target.closest('[data-cons]');
  if (c) { toggleCons(Number(c.dataset.cons)); return; }
  const am = e.target.closest('[data-ammo]');
  if (am) { wearAmmo(Number(am.dataset.ammo)); refresh(); return; }
  const cm = e.target.closest('[data-charm]');
  if (cm) { const t = cm.dataset.charm; S.charm = S.charm?.type === t ? null : { type: t, count: S.charm?.count || 10 }; refresh(); return; }
  if (e.target.closest('[data-talisman]')) { S.talisman = !S.talisman; refresh(); return; }
  const pt = e.target.closest('[data-pet]');
  if (pt) { const k = pt.dataset.pet; S.pet = S.pet?.id === k ? null : { id: k, intimacy: S.pet?.intimacy || 'loyal' }; refresh(); return; }
  const it = e.target.closest('[data-inv]');
  if (it) toggleWear(it.dataset.inv);
});
function toggleCons(id) {
  if (S.consumables.includes(id)) S.consumables = S.consumables.filter((x) => x !== id);
  else { S.consumables = [...S.consumables, id]; turnOffClashing({ cons: id }); }
  refresh();
}
// ---- buffs that cannot be on together (data/scconflict.json from status.yml EndOnStart / Fail): the one turned on last wins
const ELEMENT_SC = new Set(['SC_ENCHANTARMS', 'SC_ENCPOISON', 'SC_ASPERSIO', 'SC_FIREWEAPON', 'SC_WATERWEAPON', 'SC_WINDWEAPON',
  'SC_EARTHWEAPON', 'SC_SHADOWWEAPON', 'SC_GHOSTWEAPON']);              // weapon element: converters, Endow, Enchant Poison, Aspersio
const scOfBuff = (id) => db.sc?.buffs?.[id]?.sc;
const scsOfCons = (id) => [...new Set((db.consumables[id]?.effects || [])
  .flatMap((e) => [e.group, e.buff && scOfBuff(e.buff)]).filter((x) => typeof x === 'string' && x.startsWith('SC_')))];
const ends = (a, b) => SCX[a]?.end?.includes(b) || SCX[a]?.fail?.includes(b);
/** a / b: SC names; same = the same status from a skill and something else (Kyrie / Praefatio, Blessing / Moon Cookie) */
const clash = (a, b, same) => (a === b ? same || ends(a, a) : ends(a, b) || ends(b, a) || (ELEMENT_SC.has(a) && ELEMENT_SC.has(b)));
function turnOffClashing(on) {
  const mine = on.buff ? [scOfBuff(on.buff)].filter(Boolean) : scsOfCons(on.cons);
  if (!mine.length) return;
  const off = [];
  for (const id of Object.keys(S.buffs)) {
    if (id === on.buff) continue;
    const sc = scOfBuff(id);
    if (sc && mine.some((m) => clash(m, sc, true))) { delete S.buffs[id]; off.push(db.sc.buffs[id]?.name || id); }
  }
  S.consumables = S.consumables.filter((id) => {
    if (id === on.cons) return true;
    const hit = scsOfCons(id).some((sc) => mine.some((m) => clash(m, sc, !!on.buff)));
    if (hit) off.push(db.consumables[id]?.name || id);
    return !hit;
  });
  if (off.length) toast(`ปิด ${off.join(', ')} (ใช้ร่วมกันไม่ได้)`);
}
let toastT = 0;
function toast(msg) {
  let el = $('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.append(el); }
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 3500);
}
function toggleWear(uidv) {
  const x = invItem(uidv), it = db.equip.items[x.id];
  const worn = Object.entries(S.equipped).find(([, u]) => u === x.uid);
  if (worn) { delete S.equipped[worn[0]]; refresh(); return; }
  const u = itemUsableBy(db.equip, it, build.classId, build.status.baseLv);
  if (!u.ok) { notice(`ใส่ไม่ได้: ${itemLabel(x)} (${u.reason})`); return; }
  const slots = Object.keys(SLOTS).filter((s2) => fits(it, s2));
  const slot = slots.find((s2) => !S.equipped[s2]) || slots[0];
  if (!slot) { notice('ไม่มีช่องที่ใส่ไอเท็มนี้ได้'); return; }
  wear(x.uid, slot); refresh();
}
function itemMenu(uidv) {
  const x = invItem(uidv);
  const worn = Object.entries(S.equipped).find(([, u]) => u === x.uid);
  const it = db.equip.items[x.id];
  const u = itemUsableBy(db.equip, it, build.classId, build.status.baseLv);
  openModal(itemLabel(x), `<div class="it">${iconI(x.id)}<span class="nm">${esc(itemLabel(x))}<div class="sub">${esc(itemSub(x))}${u.ok ? '' : ` · <span class="bad">${esc(u.reason)}</span>`}</div></span></div>
    <p><button data-a="wear" ${u.ok || worn ? '' : 'disabled'}>${worn ? 'ถอด' : 'สวมใส่'}</button> <button data-a="edit">แก้ไข</button>
    <button data-a="dup">คัดลอก</button> <button data-a="del" class="danger">ลบ</button></p>`, (e) => {
    const a = e.target.dataset.a;
    if (!a) return;
    closeModal();
    if (a === 'wear') {
      if (worn) delete S.equipped[worn[0]];
      else {
        const slots = Object.keys(SLOTS).filter((s) => fits(it, s));
        const slot = slots.find((s) => !S.equipped[s]) || slots[0];
        if (!slot) return alert('ไม่มีช่องที่ใส่ไอเท็มนี้ได้');
        wear(x.uid, slot);
      }
    }
    if (a === 'edit') { openCraft(structuredClone(x)); return; }
    if (a === 'dup') {
      if (S.inventory.length >= MAX_INV) return alert(`ช่องเก็บของเต็ม (${MAX_INV})`);
      S.inventory.splice(S.inventory.indexOf(x) + 1, 0, { ...structuredClone(x), uid: uid() });
    }
    if (a === 'del') {
      if (!confirm(`ลบ ${itemLabel(x)} ?`)) return;
      S.inventory = S.inventory.filter((y) => y !== x);
      for (const [s2, u2] of Object.entries(S.equipped)) if (u2 === x.uid) delete S.equipped[s2];
      if (editing?.uid === x.uid) editing = null;
    }
    refresh();
  });
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// tooltips (like the client's hover boxes)
document.addEventListener('mouseover', (e) => {
  const el = e.target.closest('[data-tip]');
  const tip = $('tip');
  if (!el || !el.dataset.tip) { tip.hidden = true; return; }
  tip.textContent = el.dataset.tip; tip.hidden = false;
  const r = el.getBoundingClientRect();
  tip.style.left = Math.min(innerWidth - 330, r.right + 6) / ZOOM + 'px'; tip.style.top = Math.max(4, r.top) / ZOOM + 'px';
});

// ------------------------------------------------------------------ 6. craft
const EQUIP_TYPES = new Set(['Weapon', 'Armor', 'ShadowGear', 'Ammo']);
const equipList = Object.entries(db.equip.items).filter(([, it]) => EQUIP_TYPES.has(it.type) && it.loc?.length)
  .map(([id, it]) => ({ id: Number(id), name: it.name, lc: it.name.toLowerCase() }));
const enchantList = Object.entries(db.equip.items).filter(([, it]) => it.type === 'Card' && (it.sub === 'Enchant' || !it.loc?.length))
  .map(([id, it]) => `${it.name} [${id}]`);
/** item_db Jobs / Classes / level as text */
function reqText(it) {
  const parts = [];
  if (Array.isArray(it.jobs)) parts.push('อาชีพ: ' + it.jobs.join(', '));
  else if (it.jobs?.all && it.jobs.except?.length) parts.push('ทุกอาชีพ ยกเว้น ' + it.jobs.except.join(', '));
  else parts.push('ทุกอาชีพ');
  if (it.classes) parts.push('คลาส: ' + it.classes.join(', '));
  if (it.elv) parts.push(`Base Lv ${it.elv}${it.elvMax ? '–' + it.elvMax : ''} ขึ้นไป`.replace(' ขึ้นไป', it.elvMax ? '' : ' ขึ้นไป'));
  return parts.join(' · ');
}
const newDraft = () => ({ uid: null, id: null, refine: 0, grade: 0, cards: [], enchants: [], options: [] });
let craftQ = '';
const slotOfItem = (it) => Object.keys(SLOTS).find((s) => fits(it, s));
const idFromText = (t) => { const m = /\[(\d+)\]\s*$/.exec(t || ''); return m ? Number(m[1]) : null; };
// ---- craft window: filters (category, position / weapon type, series, weapon / armor level, Base Lv, slots...) + list
const CF_CATS = [['', 'ทั้งหมด'], ['head', 'Headgear'], ['weapon', 'Weapon'], ['shield', 'Shield'], ['armor', 'Armor'], ['garment', 'Garment'],
  ['shoes', 'Shoes'], ['acc', 'Accessory'], ['shadow', 'Shadow'], ['costume', 'Costume'], ['ammo', 'Ammo']];
const WTYPE_TH = { Dagger: 'Dagger', '1hSword': 'One-hand Sword', '2hSword': 'Two-hand Sword', '1hSpear': 'One-hand Spear', '2hSpear': 'Two-hand Spear',
  '1hAxe': 'One-hand Axe', '2hAxe': 'Two-hand Axe', Mace: 'Mace', Staff: 'Staff / Rod', '2hStaff': 'Two-hand Staff', Bow: 'Bow', Knuckle: 'Knuckle',
  Musical: 'Musical Instrument', Whip: 'Whip', Book: 'Book', Katar: 'Katar', Revolver: 'Revolver', Rifle: 'Rifle', Gatling: 'Gatling Gun',
  Shotgun: 'Shotgun', Grenade: 'Grenade Launcher', Huuma: 'Huuma Shuriken' };
const POS_OF = (loc) => [loc.some((l) => /Head_Top/.test(l)) && 'top', loc.some((l) => /Head_Mid/.test(l)) && 'mid', loc.some((l) => /Head_Low/.test(l)) && 'low',
  loc.some((l) => /Garment/.test(l)) && 'garment'].filter(Boolean);
const SHADOW_PART = { Shadow_Weapon: 'Weapon', Shadow_Armor: 'Armor', Shadow_Shield: 'Shield', Shadow_Shoes: 'Shoes', Shadow_Right_Accessory: 'Earring (R)', Shadow_Left_Accessory: 'Pendant (L)' };
const SERIES_OF = {};
SERIES.series.forEach(([n, ids]) => ids.forEach((id) => (SERIES_OF[id] ||= []).push(n)));
function catOf(it) {
  const l = it.loc;
  if (it.type === 'Ammo') return 'ammo';
  if (it.type === 'ShadowGear' || l.some((x) => x.startsWith('Shadow_'))) return 'shadow';
  if (l.some((x) => x.startsWith('Costume_'))) return 'costume';
  if (it.type === 'Weapon') return 'weapon';
  if (l.some((x) => /^Head_/.test(x))) return 'head';
  if (l.includes('Left_Hand')) return 'shield';
  if (l.includes('Armor')) return 'armor';
  if (l.includes('Garment')) return 'garment';
  if (l.includes('Shoes')) return 'shoes';
  if (l.some((x) => /Accessory/.test(x))) return 'acc';
  return 'other';
}
const CRAFT_ITEMS = equipList.map((x) => {
  const it = db.equip.items[x.id];
  return { ...x, it, cat: catOf(it), pos: POS_OF(it.loc), part: it.loc.find((l) => SHADOW_PART[l]), sub: it.sub || '',
    series: SERIES_OF[x.id] || [], wlv: it.type === 'Weapon' ? it.wlv || 0 : 0, alv: it.type === 'Armor' && !catOf(it).match(/costume/) ? it.alv || 0 : 0 };
});
const CF_DEFAULT = () => ({ cat: '', pos: '', wtype: '', part: '', series: '', wlv: [], alv: [], lvMin: '', lvMax: '', slots: '', refine: false, grade: false, sort: 'id' });
const cfState = () => (S.ui.craftF = { ...CF_DEFAULT(), ...(S.ui.craftF || {}) });
/** items passing every filter except `skip` (so a select can count what its own choices would give) */
function craftFilter(skip) {
  const f = cfState(), q = craftQ.trim().toLowerCase();
  const usable = (id) => itemUsableBy(db.equip, db.equip.items[id], build.classId, build.status.baseLv).ok;
  return CRAFT_ITEMS.filter((x) => (skip === 'cat' || !f.cat || x.cat === f.cat)
    && (skip === 'pos' || !f.pos || x.pos.includes(f.pos))
    && (skip === 'wtype' || !f.wtype || x.sub === f.wtype)
    && (skip === 'part' || !f.part || x.part === f.part)
    && (skip === 'series' || !f.series || x.series.includes(f.series))
    && (!f.wlv.length || f.wlv.includes(x.wlv))
    && (!f.alv.length || f.alv.includes(x.alv))
    && (f.lvMin === '' || (x.it.elv || 1) >= +f.lvMin) && (f.lvMax === '' || (x.it.elv || 1) <= +f.lvMax)
    && (f.slots === '' || (f.slots === '4' ? (x.it.slots || 0) >= 4 : (x.it.slots || 0) === +f.slots))
    && (!f.refine || x.it.refine || x.cat === 'shadow') && (!f.grade || x.it.grade)
    && (!q || x.lc.includes(q) || String(x.id) === q)
    && (S.ui.craftAll || usable(x.id)));
}
function renderCraftFilters() {
  const f = cfState();
  const sel = (id, cur, opts) => `<select id="${id}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const count = (skip, key) => { const c = {}; craftFilter(skip).forEach((x) => [].concat(x[key]).forEach((k) => { c[k] = (c[k] || 0) + 1; })); return c; };
  const cc = count('cat', 'cat');
  let h = `<div class="cfcats">${CF_CATS.map(([v, t]) => `<button data-cfcat="${v}" class="${f.cat === v ? 'on' : ''}">${t}${v && cc[v] ? ` <small>${cc[v]}</small>` : ''}</button>`).join('')}</div>`;
  h += `<div class="cfrow"><input id="cQ" placeholder="ค้นหาชื่อหรือ ID…" value="${esc(craftQ)}"></div>`;
  const sc = count('series', 'series');
  const sers = SERIES.series.map(([n]) => n).filter((n) => sc[n] || n === f.series);
  h += `<div class="cfrow"><span>ซีรีส์</span>${sel('cfSeries', f.series, [['', `ทุกซีรีส์`], ...sers.map((n) => [n, `${n} (${sc[n] || 0})`])])}</div>`;
  if (f.cat === 'head' || f.cat === 'costume') {
    const pc = count('pos', 'pos');
    const P = [['top', 'บน'], ['mid', 'กลาง'], ['low', 'ล่าง'], ...(f.cat === 'costume' ? [['garment', 'ผ้าคลุม']] : [])];
    h += `<div class="cfrow"><span>ตำแหน่ง</span>${sel('cfPos', f.pos, [['', 'ทุกตำแหน่ง'], ...P.map(([v, t]) => [v, `${t} (${pc[v] || 0})`])])}</div>`;
  }
  if (f.cat === 'weapon') {
    const wc = count('wtype', 'sub');
    h += `<div class="cfrow"><span>ชนิด</span>${sel('cfWtype', f.wtype, [['', 'ทุกชนิด'], ...Object.keys(WTYPE_TH).filter((k) => wc[k] || k === f.wtype).map((k) => [k, `${WTYPE_TH[k]} (${wc[k] || 0})`])])}</div>`;
  }
  if (f.cat === 'shadow') {
    const pc = count('part', 'part');
    h += `<div class="cfrow"><span>ส่วน</span>${sel('cfPart', f.part, [['', 'ทุกส่วน'], ...Object.entries(SHADOW_PART).map(([k, t]) => [k, `${t} (${pc[k] || 0})`])])}</div>`;
  }
  const chk = (key, v) => `<label class="chk"><input type="checkbox" data-cf${key}="${v}" ${f[key].includes(v) ? 'checked' : ''}>${v}</label>`;
  if (!f.cat || f.cat === 'weapon') h += `<div class="cfrow"><span>Weapon Lv</span>${[1, 2, 3, 4, 5].map((v) => chk('wlv', v)).join('')}</div>`;
  if (['', 'head', 'shield', 'armor', 'garment', 'shoes', 'acc'].includes(f.cat)) h += `<div class="cfrow"><span>Armor Lv</span>${[1, 2].map((v) => chk('alv', v)).join('')}</div>`;
  h += `<div class="cfrow"><span>Base Lv</span><input type="number" id="cfLvMin" min="1" max="275" placeholder="ต่ำสุด" value="${f.lvMin}"> – <input type="number" id="cfLvMax" min="1" max="275" placeholder="สูงสุด" value="${f.lvMax}"></div>`;
  h += `<div class="cfrow"><span>ช่องการ์ด</span>${sel('cfSlots', f.slots, [['', 'ไม่กำหนด'], ['0', '0'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4 ขึ้นไป']])}
    <span>เรียง</span>${sel('cfSort', f.sort, [['id', 'ID'], ['name', 'ชื่อ'], ['lv', 'Base Lv มาก→น้อย']])}</div>`;
  h += `<div class="cfrow"><label class="chk"><input type="checkbox" id="cfRefine" ${f.refine ? 'checked' : ''}>ตีบวกได้</label>
    <label class="chk"><input type="checkbox" id="cfGrade" ${f.grade ? 'checked' : ''}>มีเกรด</label>
    <label class="chk" data-tip="แสดงไอเท็มที่อาชีพ / เลเวลนี้ใส่ไม่ได้ด้วย (คราฟเก็บไว้ได้ แต่ใส่ไม่ได้)"><input type="checkbox" id="cAll" ${S.ui.craftAll ? 'checked' : ''}>ทุกอาชีพ</label>
    <button id="cfReset">ล้างตัวกรอง</button></div>`;
  $('cfFilters').innerHTML = h;
}
const CF_MAX = 300;
function renderCraftList() {
  const f = cfState();
  const list = craftFilter();
  if (f.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
  else if (f.sort === 'lv') list.sort((a, b) => (b.it.elv || 0) - (a.it.elv || 0) || a.id - b.id);
  else list.sort((a, b) => a.id - b.id);
  const usable = (id) => itemUsableBy(db.equip, db.equip.items[id], build.classId, build.status.baseLv).ok;
  const info = (x) => [x.cat === 'weapon' ? (WTYPE_TH[x.sub] || x.sub) : '', x.wlv ? `WLv ${x.wlv}` : '', x.alv ? `ALv ${x.alv}` : '',
    x.it.elv ? `Lv ${x.it.elv}` : '', x.series[0] || ''].filter(Boolean).join(' · ');
  $('cfList').innerHTML = list.slice(0, CF_MAX).map((x) => `<div data-pick="${x.id}" class="${x.id === editing.id ? 'sel' : ''}${usable(x.id) ? '' : ' off'}">${iconI(x.id)}
    <span class="nm">${esc(x.name)}${x.it.slots ? ` [${x.it.slots}]` : ''}<small class="muted"> #${x.id}</small><br><small class="muted">${esc(info(x))}</small></span></div>`).join('')
    || '<div class="muted">ไม่พบไอเท็มตามตัวกรอง</div>';
  $('cfCount').textContent = `พบ ${list.length} รายการ${list.length > CF_MAX ? ` (แสดง ${CF_MAX} แรก — กรองเพิ่มเพื่อดูที่เหลือ)` : ''}`;
}
function openCraft(draft) {
  editing = draft;
  $('craftModal').hidden = false;
  renderCraftFilters(); renderCraftList(); renderCraft();
  $('cQ')?.focus();
}
$('craftClose').onclick = () => { $('craftModal').hidden = true; };
$('craftModal').onclick = (e) => { if (e.target === $('craftModal')) $('craftModal').hidden = true; };
$('cfFilters').addEventListener('click', (e) => {
  const c = e.target.closest('[data-cfcat]');
  if (c) { const f = cfState(); f.cat = c.dataset.cfcat; f.pos = f.wtype = f.part = ''; renderCraftFilters(); renderCraftList(); save(); }
  if (e.target.id === 'cfReset') { S.ui.craftF = CF_DEFAULT(); craftQ = ''; renderCraftFilters(); renderCraftList(); save(); }
});
$('cfFilters').addEventListener('input', (e) => {
  if (e.target.id === 'cQ') { craftQ = e.target.value; renderCraftList(); }
});
$('cfFilters').addEventListener('change', (e) => {
  const f = cfState(), t = e.target, d = t.dataset;
  const map = { cfSeries: 'series', cfPos: 'pos', cfWtype: 'wtype', cfPart: 'part', cfSlots: 'slots', cfSort: 'sort', cfLvMin: 'lvMin', cfLvMax: 'lvMax' };
  if (map[t.id]) f[map[t.id]] = t.value;
  else if (t.id === 'cfRefine') f.refine = t.checked;
  else if (t.id === 'cfGrade') f.grade = t.checked;
  else if (t.id === 'cAll') S.ui.craftAll = t.checked;
  else if (d.cfwlv || d.cfalv) {
    const k = d.cfwlv ? 'wlv' : 'alv', v = Number(d.cfwlv || d.cfalv);
    f[k] = t.checked ? [...f[k], v] : f[k].filter((x) => x !== v);
  } else if (t.id === 'cQ') return;
  else return;
  renderCraftFilters(); renderCraftList(); save();
});
$('cfList').addEventListener('click', (e) => {
  const d = e.target.closest('[data-pick]')?.dataset;
  if (!d) return;
  const id = Number(d.pick);
  const keep = editing.id && db.equip.items[editing.id]?.slots === db.equip.items[id].slots;
  editing = { ...editing, id, cards: keep ? editing.cards : [], enchants: [], options: [], optGroup: null,
    grade: db.equip.items[id].grade ? editing.grade : 0, refine: db.equip.items[id].refine ? editing.refine : 0 };
  $('cfList').querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
  e.target.closest('[data-pick]').classList.add('sel');
  renderCraft();
});
function renderCraft() {
  if (!editing) editing = newDraft();
  $('craftTitle').textContent = editing.uid ? 'Equipment Craft — แก้ไข' : 'Equipment Craft';
  const it = editing.id ? db.equip.items[editing.id] : null;
  let h = it ? '' : '<p class="muted">เลือกไอเท็มจากรายการทางซ้าย</p>';
  if (it) {
    const slot = slotOfItem(it);
    const u = itemUsableBy(db.equip, it, build.classId, build.status.baseLv);
    h += `<div class="row"><span>เลือก</span>${iconI(editing.id)}<b>${esc(it.name)}</b> <span class="muted">#${editing.id} · ${esc(it.type)}${it.sub ? ' / ' + esc(it.sub) : ''}</span>
      ${u.ok ? '' : `<span class="bad">(${esc(u.reason)} — คราฟเก็บไว้ได้ แต่ใส่ไม่ได้)</span>`}</div>
      <div class="row"><span>เงื่อนไข</span><span>${esc(reqText(it))}</span></div>`;
    const isShadow = it.type === 'ShadowGear', canRef = (!!it.refine || isShadow) && it.type !== 'Ammo', canGrade = !!it.grade;   // every shadow piece can be refined (to +10)
    if (isShadow && (editing.refine || 0) > 10) editing.refine = 10;
    h += `<div class="row"><span>ตีบวก</span><select id="cRef" ${canRef ? '' : 'disabled'}>${Array.from({ length: isShadow ? 11 : 21 }, (_, i) => `<option value="${i}" ${i === (editing.refine || 0) ? 'selected' : ''}>+${i}</option>`).join('')}</select>
      ${canRef ? '' : '<span class="muted">ไอเท็มนี้ตีบวกไม่ได้ (ตามข้อมูลเซิร์ฟเวอร์)</span>'}</div>`;
    h += `<div class="row"><span>เกรด</span><select id="cGrade" ${canGrade ? '' : 'disabled'}>${GRADES.map((g, i) => `<option value="${i}" ${i === (editing.grade || 0) ? 'selected' : ''}>${i ? 'Grade ' + g : 'ไม่มีเกรด'}</option>`).join('')}</select>
      ${canGrade ? '' : '<span class="muted">ไอเท็มนี้ไม่มีระบบเกรด</span>'}</div>`;
    const cardOpts = cardsForItem(db.equip, it).map((id) => `${db.equip.items[id].name} [${id}]`);   // rAthena rules (left / right accessory cards)
    $('cardList') || document.body.insertAdjacentHTML('beforeend', '<datalist id="cardList"></datalist><datalist id="enchList"></datalist>');
    $('cardList').innerHTML = cardOpts.map((t) => `<option value="${esc(t)}">`).join('');
    $('enchList').innerHTML = enchantList.map((t) => `<option value="${esc(t)}">`).join('');
    const nm = (id) => (id && db.equip.items[id] ? `${db.equip.items[id].name} [${id}]` : '');
    for (let i = 0; i < (it.slots || 0); i++) {
      h += `<div class="row"><span>การ์ด ${i + 1}</span><input class="wide" list="cardList" data-card="${i}" value="${esc(nm(editing.cards[i]))}" placeholder="ชื่อการ์ด"></div>`;
      if (editing.cards[i]) h += `<div class="cardfx" data-cfx="${editing.cards[i]}"></div>`;     // what the card does (client text), filled below
    }
    // enchants exactly as the server's enchant table allows (db/re/item_enchant.yml): fixed slots, fixed lists per slot
    const ed = ENCH.defs[ENCH.items[editing.id]];
    if (!ed) {
      h += '<div class="row"><span>Enchant</span><span class="muted">ไอเท็มนี้ไม่มี Enchant (ไม่มีในตาราง Enchant ของเซิร์ฟเวอร์)</span></div>';
      editing.enchants = [];
    } else {
      const lowRef = false, lowGrade = false;   // the sim doesn't enforce enchant refine/grade conditions (user's choice)
      if (ed.name) h += `<div class="row"><span>Enchant</span><span class="muted">${esc(ed.name)} (NPC)${ed.note ? ' — ' + esc(ed.note) : ''}</span></div>`;
      if (lowRef || lowGrade) h += `<div class="row"><span>Enchant</span><span class="bad">ต้อง${lowRef ? `ตีบวก +${ed.minRefine}` : ''}${lowRef && lowGrade ? ' และ' : ''}${lowGrade ? `มีเกรด ${GRADES[ed.minGrade]}` : ''} ขึ้นไป</span></div>`;
      ed.order.filter((k) => k >= (it.slots || 0)).forEach((k, i) => {       // card slots stay cards
        const list = (ed.slots[k] || []).filter((x) => db.equip.items[x] && (editing.enchants[i] === x ||     // only enchants the GGT client has
          !(ed.limits || []).some((l) => l.ids.includes(x) && editing.enchants.filter((y, j) => j !== i && l.ids.includes(y)).length >= l.max)));   // max picks per item (Illusion orbs)
        if (!list.length) return;
        h += `<div class="row"><span>Enchant ${i + 1}</span><select class="wide" data-ench="${i}" ${lowRef || lowGrade || (i > 0 && !ed.free && !editing.enchants[i - 1]) ? 'disabled' : ''}><option value="">— ไม่มี —</option>
          ${list.map((x) => `<option value="${x}" ${editing.enchants[i] === x ? 'selected' : ''}>${esc(db.equip.items[x].name)}</option>`).join('')}</select>
          <span class="muted">ช่อง ${k + 1}</span></div>`;
      });
      if (lowRef || lowGrade) editing.enchants = [];
    }
    // options exactly as the server can give them: one choice per guaranteed slot of the group + up to MaxRandom extra
    const groups = ed && ed.randomOptions === false ? [] : roGroups(editing.id);
    if (!groups.length) {
      h += '<div class="row"><span>ออฟ</span><span class="muted">ไอเท็มนี้ไม่มีออฟ (ไม่มีกลุ่มออฟในข้อมูลเซิร์ฟเวอร์)</span></div>';
      editing.options = []; editing.optGroup = null;
    } else {
      if (!groups.includes(editing.optGroup)) { editing.optGroup = groups[0]; editing.options = []; }
      const g = RANDOPT.groups[editing.optGroup];
      h += `<div class="row"><span>ออฟ</span>${groups.length > 1 ? `<select id="cOptGroup">${groups.map((x) => `<option ${x === editing.optGroup ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>` : `<span class="muted">กลุ่ม ${esc(editing.optGroup)}</span>`}
        <span class="muted">${g.slots.length} ช่องหลัก${g.maxRandom ? ` + สุ่มได้อีก ${g.maxRandom}` : ''}</span></div>`;
      const rows = [...g.slots.map((list, i) => ({ list, label: `ช่อง ${i + 1}` })),
        ...Array.from({ length: Math.min(g.maxRandom, 5 - g.slots.length) }, (_, i) => ({ list: g.random, label: `สุ่ม ${i + 1}` }))];
      rows.forEach(({ list, label }, i) => {
        const o = editing.options[i] || null, def = o && list.find((x) => x.o === o.o);
        h += `<div class="row"><span>${label}</span><select data-ro="${i}"><option value="">— ไม่มี —</option>${list.map((x) =>
          `<option value="${x.o}" ${o?.o === x.o ? 'selected' : ''}>${esc(x.max ? roLabel({ o: x.o, v: x.max }).replace(/\s*[+-]?\d+%?$/, '') + ` (${x.min}~${x.max})` : roLabel({ o: x.o, v: 0 }))}</option>`).join('')}</select>
          ${def && def.max ? `<select data-rv="${i}">${Array.from({ length: Math.floor(def.max) - Math.ceil(def.min) + 1 }, (_, k) => Math.ceil(def.min) + k).map((v) => `<option ${v === o.v ? 'selected' : ''}>${v}</option>`).join('')}</select>` : ''}</div>`;
      });
    }
    if (it.script) h += `<details><summary class="muted">สคริปต์ของไอเท็ม</summary><div class="desc">${esc(it.script)}</div></details>`;
    h += `<div class="row"><span></span><button id="cSave"><b>${editing.uid ? 'บันทึกการแก้ไข' : 'คราฟ → เก็บเข้า Inventory'}</b></button>
      ${editing.uid ? '<button id="cNew">ยกเลิกแก้ไข</button>' : ''}</div>`;
  }
  $('craftBox').innerHTML = h;
  fillCardFx($('craftBox'));
}
/** client text of a card without its type / weight lines (GGT wording) */
async function cardFx(id) {
  const d = await itemDesc(id);
  return (d || []).filter((l) => !/^\s*(ประเภท|น้ำหนัก|ใช้กับ|ใส่กับ|ตำแหน่ง|ติดตั้ง|สวมใส่|บริเวณที่สวมใส่|อาชีพ)/.test(String(l).replace(/\^[0-9a-fA-F]{6}/g, ''))
    && !/^\s*(\^ffffff)?_?\s*$/.test(l));
}
async function fillCardFx(root) {
  for (const el of root.querySelectorAll('[data-cfx]')) {
    const fx = await cardFx(el.dataset.cfx);
    el.innerHTML = fx.length ? fx.map(roText).join('<br>') : '<span class="muted">ไม่มีคำอธิบายในไคลเอนต์</span>';
  }
}
$('craftBox').addEventListener('change', (e) => {
  const d = e.target.dataset;
  if (e.target.id === 'cRef') { editing.refine = Number(e.target.value); renderCraft(); return; }
  else if (e.target.id === 'cGrade') { editing.grade = Number(e.target.value); renderCraft(); }
  else if (d.card !== undefined) {
    const cid = idFromText(e.target.value), it = db.equip.items[editing.id];
    if (cid && it && !cardsForItem(db.equip, it).includes(cid)) {           // e.g. a card for the left accessory on a right / both-sides accessory
      notice(`${db.equip.items[cid]?.name || '#' + cid} ใส่ในไอเท็มนี้ไม่ได้ (ตำแหน่งการ์ดไม่ตรง)`); e.target.value = ''; editing.cards[d.card] = null;
    } else editing.cards[d.card] = cid;
    renderCraft();
  }
  else if (d.ench !== undefined) {
    editing.enchants[d.ench] = Number(e.target.value) || null;
    if (!editing.enchants[d.ench] && !ENCH.defs[ENCH.items[editing.id]]?.free) editing.enchants.length = Number(d.ench);   // slots are enchanted in order: later ones go too (not for position-based costume stones)
    renderCraft();
  }
  else if (e.target.id === 'cOptGroup') { editing.optGroup = e.target.value; editing.options = []; renderCraft(); }
  else if (d.ro !== undefined) {
    const g = RANDOPT.groups[editing.optGroup], i = Number(d.ro);
    const list = i < g.slots.length ? g.slots[i] : g.random, def = list.find((x) => x.o === e.target.value);
    editing.options[i] = def ? { o: def.o, v: Math.floor(def.max) } : null;
    renderCraft();
  }
  else if (d.rv !== undefined) {
    const o = editing.options[Number(d.rv)];
    if (o) o.v = Math.trunc(Number(e.target.value)) || 0;   // whole numbers only
  }
  else if (d.ok !== undefined) { const o = editing.options[d.ok]; o.k = e.target.value; o.a = OPTIONS[o.k].arg ? (OPTIONS[o.k].arg === 'race' ? RACES : OPTIONS[o.k].arg === 'ele' ? ELES : SIZES)[0][0] : null; renderCraft(); }
  else if (d.oa !== undefined) editing.options[d.oa].a = e.target.value;
  else if (d.ov !== undefined) editing.options[d.ov].v = Number(e.target.value) || 0;
});
$('craftBox').addEventListener('click', (e) => {
  const d = e.target.closest('[data-pick]')?.dataset || e.target.dataset;
  if (e.target.id === 'cOptAdd') { if (editing.options.length < 5) editing.options.push({ k: 'atk', a: null, v: 1 }); renderCraft(); }
  if (d.odel !== undefined) { editing.options.splice(Number(d.odel), 1); renderCraft(); }
  if (e.target.closest('#cNew')) { editing = newDraft(); renderCraft(); renderCraftList(); }
  if (e.target.closest('#cSave')) {
    const it = db.equip.items[editing.id];
    editing.cards = editing.cards.slice(0, it.slots || 0).map((x) => x || null);
    editing.enchants = editing.enchants.map((x) => x || null);
    editing.options = (editing.options || []).map((o) => o || null);   // keep slot positions
    if (editing.uid) {
      const i = S.inventory.findIndex((x) => x.uid === editing.uid);
      if (i >= 0) S.inventory[i] = structuredClone(editing);
    } else {
      if (S.inventory.length >= MAX_INV) return alert(`ช่องเก็บของเต็ม (${MAX_INV})`);
      S.inventory.push({ ...structuredClone(editing), uid: uid() });
    }
    const wasEdit = !!editing.uid, nm = db.equip.items[editing.id]?.name;
    editing = newDraft(); S.ui.invTab = 'equip'; refresh();
    if (wasEdit) $('craftModal').hidden = true;
    else { toast(`เก็บ ${nm} เข้า Inventory แล้ว`); renderCraftList(); }
  }
});

// ------------------------------------------------------------------ buffs / debuffs
// Soul Link (SC_SPIRIT) only works on its own job line: status.cpp compares (class_ & MAPID_SECONDMASK 0xFFF) with the
// line of the link, so Spirit of the Assassin is for Assassin / Assassin Cross / Guillotine Cross / Shadow Cross only.
const SOUL_LINK = { SL_ALCHEMIST: 517, SL_ASSASIN: 262, SL_BARDDANCER: 515, SL_BLACKSMITH: 261, SL_CRUSADER: 513, SL_HUNTER: 259,
  SL_KNIGHT: 257, SL_MONK: 516, SL_PRIEST: 260, SL_ROGUE: 518, SL_SAGE: 514, SL_SOULLINKER: 519, SL_STAR: 263, SL_SUPERNOVICE: 256, SL_WIZARD: 258 };
const HIGH_FIRST = [0x4001, 0x4002, 0x4003, 0x4004, 0x4005, 0x4006].map((x) => x - 0x4000 + 0x100000);   // High Swordman ... High Thief
function soulLinkFits(id) {
  if (!id.startsWith('SL_') || !(id in SOUL_LINK || id === 'SL_HIGH')) return true;
  const mapid = db.equip.jobs?.[build?.classId ?? classIdOf(db, { jobId: S.jobId, trans: S.trans })]?.mapid ?? 0;
  if (id === 'SL_HIGH') return HIGH_FIRST.includes(mapid) && build.status.baseLv < 70;   // Spirit of Rebirth: high 1st jobs below Lv 70
  return (mapid & 0xFFF) === SOUL_LINK[id];
}
let buffQ = '';
// party buffs grouped by job line (castBy = skill-tree jobs that have the skill in their own list)
const BUFF_LINES = [
  ['Swordman / Knight', 'Swordman Knight Lord_Knight Rune_Knight Dragon_Knight'],
  ['Crusader / Royal Guard', 'Crusader Paladin Royal_Guard Imperial_Guard'],
  ['Mage / Wizard', 'Mage Wizard High_Wizard Warlock Arch_Mage'],
  ['Sage / Sorcerer', 'Sage Professor Sorcerer Elemental_Master'],
  ['Archer / Hunter', 'Archer Hunter Sniper Ranger Windhawk'],
  ['Bard / Dancer', 'Bard Dancer Clown Gypsy Minstrel Wanderer Troubadour Trouvere'],
  ['Acolyte / Priest', 'Acolyte Priest High_Priest Arch_Bishop Cardinal'],
  ['Monk / Sura', 'Monk Champion Sura Inquisitor'],
  ['Merchant / Blacksmith', 'Merchant Blacksmith Whitesmith Mechanic Meister'],
  ['Alchemist / Genetic', 'Alchemist Creator Genetic Biolo'],
  ['Thief / Assassin', 'Thief Assassin Assassin_Cross Guillotine_Cross Shadow_Cross'],
  ['Rogue / Shadow Chaser', 'Rogue Stalker Shadow_Chaser Abyss_Chaser'],
  ['Taekwon / Star Gladiator', 'Taekwon Star_Gladiator Star_Emperor Sky_Emperor'],
  ['Soul Linker / Soul Reaper', 'Soul_Linker Soul_Reaper Soul_Ascetic'],
  ['Ninja', 'Ninja Kagerou Oboro Shinkiro Shiranui'],
  ['Gunslinger', 'Gunslinger Rebellion Night_Watch'],
  ['Summoner', 'Summoner Spirit_Handler'],
  ['Druid', 'Druid Karnos Alitea'],
  ['Super Novice', 'Novice Supernovice Super_Baby Super_Novice Hyper_Novice'],
];
const LINE_OF = {};
BUFF_LINES.forEach(([, jobs], i) => jobs.split(' ').forEach((j) => { LINE_OF[j] = i; }));
const OTHER_LINE = BUFF_LINES.length;                          // equipment-only / unknown
function buffLine(b) {
  const lines = (b.castBy || []).map((j) => LINE_OF[j.replace(/^Baby_/, '').replace(/_(T|E|High)$/, '').replace(/\d+$/, '')])
    .filter((x) => x !== undefined);
  return lines.find((x) => x !== BUFF_LINES.length - 1) ?? lines[0] ?? OTHER_LINE;   // Super Novice only when no one else has it
}
const lineName = (i) => BUFF_LINES[i]?.[0] || 'อุปกรณ์ / อื่นๆ';
function renderBuffs() {
  document.querySelectorAll('#buffTabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === S.ui.buffTab));
  const q = buffQ.toLowerCase(), all = $('buffAll').checked;
  const match = (b) => !q || b.name.toLowerCase().includes(q) || b.id.toLowerCase().includes(q);
  const active = build.buffs.active;
  const jsel = $('buffJob');
  $('buffList').classList.toggle('debuffs', S.ui.buffTab === 'debuff' || S.ui.buffTab === 'mobdebuff');
  $('buffAll').closest('label').hidden = S.ui.buffTab === 'debuff' || S.ui.buffTab === 'mobdebuff';   // every debuff is shown anyway
  if (S.ui.buffTab === 'mobdebuff') {
    // statuses monsters put on us: the ones the chosen monster can cause first
    jsel.hidden = true;
    const all = playerDebuffList(db, S.mobId).filter((d) => !q || d.name.toLowerCase().includes(q) || d.sc.toLowerCase().includes(q));
    const row = (d) => {
      const lv = S.mobDebuffs[d.sc] || 0;
      const tip = `${d.name}\n${d.effect}\nจากสกิล: ${[...new Set(d.from.map(skName))].join(', ')}`;
      return `<div class="bf" data-mdi="${d.sc}" data-tip="${esc(tip + '\n(คลิกขวาดูคำอธิบาย)')}"><input type="checkbox" data-mdb="${d.sc}" ${lv ? 'checked' : ''}>${iconS(d.byMob[0] || d.from[0])}
        <span class="nm">${esc(d.name)}</span>
        ${d.maxLv > 1 ? `<input type="number" data-mdblv="${d.sc}" min="1" max="${d.maxLv}" value="${lv || d.maxLv}">` : ''}</div>`;
    };
    const mine = all.filter((d) => d.byMob.length), rest = all.filter((d) => !d.byMob.length);
    const mname = db.mobs[S.mobId]?.name || '';
    $('buffList').innerHTML = (mine.length ? `<div class="bfh">${esc(mname)} ใช้ได้</div>` + mine.map(row).join('') : `<div class="bfh">${esc(mname)} ไม่มีสกิลที่ทำให้ติดสถานะเหล่านี้</div>`) +
      (rest.length ? `<div class="bfh">มอนสเตอร์อื่น</div>` + rest.map(row).join('') : '');
    return;
  }
  if (S.ui.buffTab === 'debuff') {
    // debuffs players put on the monster, grouped by the job line that casts them (red, apart from the buffs)
    const mob = db.mobs[S.mobId];
    let list = debuffList(db).filter(match).map((d) => [buffLine(d), d]);
    const lines = [...new Set(list.map(([l]) => l))].sort((a, b) => a - b);
    if (S.ui.buffJob !== '' && !lines.includes(+S.ui.buffJob)) S.ui.buffJob = '';
    jsel.hidden = false;
    jsel.innerHTML = `<option value="">ทุกอาชีพ</option>` + lines.map((i) => `<option value="${i}"${String(i) === String(S.ui.buffJob) ? ' selected' : ''}>${esc(lineName(i))}</option>`).join('');
    list = list.filter(([l]) => S.ui.buffJob === '' || l === +S.ui.buffJob).sort((a, b) => a[0] - b[0]);
    let last = -1;
    $('buffList').innerHTML = list.map(([l, d]) => {
      const head = l !== last ? `<div class="bfh">${esc(lineName(l))}</div>` : '';
      last = l;
      const lv = S.debuffs[d.id] || 0;
      const also = d.skills.filter((x) => x !== d.id).map(skName).join(', ');
      const no = debuffResist(db, mob, d);                       // this monster never takes it
      return `${head}<div class="bf${no ? ' off' : ''}" data-n="${d.id}" data-tip="${esc(d.name + (also ? '\nจากสกิล: ' + also : '') + (no ? '\n✖ ' + no : '') + '\n(คลิกขวาดูคำอธิบาย)')}"><input type="checkbox" data-db="${d.id}" ${lv ? 'checked' : ''}>${iconS(d.id)}<span class="nm">${esc(d.name)}${no ? ' <span class="bad">(ไม่ติด)</span>' : ''}</span>
        <input type="number" data-dblv="${d.id}" min="1" max="${d.maxLv}" value="${lv || d.maxLv}"></div>`;
    }).join('') || '<p class="muted">ไม่มีดีบัพ</p>';
    return;
  }
  const self = S.ui.buffTab === 'self';
  // from others: only skills some player job can cast (or worn equipment grants); item buffs are used from the inventory
  let list = avail.filter((b) => (self ? b.kind === 'self' : b.kind !== 'self' && b.kind !== 'item' && (b.castBy?.length || b.fromEquip)) &&
    soulLinkFits(b.id) && match(b));
  jsel.hidden = self;
  if (!self) {
    const lines = [...new Set(list.map(buffLine))].sort((a, b) => a - b);
    if (S.ui.buffJob !== '' && !lines.includes(+S.ui.buffJob)) S.ui.buffJob = '';
    jsel.innerHTML = `<option value="">ทุกอาชีพ</option>` + lines.map((i) => `<option value="${i}"${String(i) === String(S.ui.buffJob) ? ' selected' : ''}>${esc(lineName(i))}</option>`).join('');
    list = list.map((b) => [buffLine(b), b]).filter(([l]) => S.ui.buffJob === '' || l === +S.ui.buffJob)
      .sort((a, b) => a[0] - b[0]).map(([l, b]) => Object.assign(Object.create(b), { line: l }));
  }
  let lastLine = -1;
  $('buffList').innerHTML = list.map((b) => {
    let head = '';
    if (!self && b.line !== lastLine) { lastLine = b.line; head = `<div class="bfh">${esc(lineName(b.line))}</div>`; }
    const max = buffMax(b), ok = b.available && max > 0;
    if (!ok && !all) return head && list.some((o) => o.line === b.line && o.available && buffMax(o) > 0) ? head : '';
    const lv = S.buffs[b.id] || 0;
    const on = lv > 0 && ok;
    const isOn = b.sc && active[b.sc];
    const why = !ok ? (b.reason || 'ยังไม่ได้เรียนสกิลนี้') : (b.note || '');
    return `${head}<div class="bf${ok ? '' : ' off'}" data-n="${b.id}" data-tip="${esc(b.name + (why ? '\n' + why : ''))}"><input type="checkbox" data-bf="${b.id}" ${on ? 'checked' : ''} ${ok ? '' : 'disabled'}>${iconS(b.id)}
      <span class="nm">${esc(b.name)}${self && ok ? ` <span class="muted">${S.skills[b.id] ? `(Lv ${Math.min(S.skills[b.id], b.maxLv)})` : linkSkills()[b.id] ? `(Soul Link Lv ${linkSkills()[b.id]})` : `(อุปกรณ์ Lv ${b.fromEquip?.lv})`}</span>` : ''}${on && b.sc && !isOn ? ' <span class="bad">(ไม่ทำงาน)</span>' : ''}</span>
      <input type="number" data-bflv="${b.id}" min="1" max="${max || 1}" value="${Math.min(lv || max || 1, max || 1)}" ${ok ? '' : 'disabled'}></div>`;
  }).join('') || '<p class="muted">ไม่มีบัพในหมวดนี้</p>';
}
$('buffTabs').onclick = (e) => { const t = e.target.dataset.t; if (t) { S.ui.buffTab = t; renderBuffs(); save(); } };
$('buffSearch').oninput = () => { buffQ = $('buffSearch').value; renderBuffs(); };
$('buffAll').onchange = renderBuffs;
$('buffJob').onchange = () => { S.ui.buffJob = $('buffJob').value; renderBuffs(); save(); };
$('buffList').onchange = (e) => {
  const d = e.target.dataset;
  const lvOf = (id) => Number(document.querySelector(`[data-bflv="${id}"],[data-dblv="${id}"]`)?.value) || 1;
  if (d.bf) { if (e.target.checked) { S.buffs[d.bf] = lvOf(d.bf); turnOffClashing({ buff: d.bf }); } else delete S.buffs[d.bf]; }
  else if (d.bflv) { if (S.buffs[d.bflv]) S.buffs[d.bflv] = Number(e.target.value) || 1; }
  else if (d.db) { if (e.target.checked) S.debuffs[d.db] = lvOf(d.db); else delete S.debuffs[d.db]; }
  else if (d.dblv) { if (S.debuffs[d.dblv]) S.debuffs[d.dblv] = Number(e.target.value) || 1; }
  else if (d.mdb) { if (e.target.checked) S.mobDebuffs[d.mdb] = Number(document.querySelector(`[data-mdblv="${d.mdb}"]`)?.value) || 1; else delete S.mobDebuffs[d.mdb]; }
  else if (d.mdblv) { if (S.mobDebuffs[d.mdblv]) S.mobDebuffs[d.mdblv] = Number(e.target.value) || 1; }
  else return;
  refresh();
};

// ------------------------------------------------------------------ damage
function renderDamage() {
  const m = db.mobs[S.mobId];
  $('mobPick').innerHTML = m ? `<img class="mobimg" src="${MOB_IMG(S.mobId)}" alt="" onerror="this.style.display='none'">${esc(m.name)} <span class="muted">Lv ${m.lv}</span> ▾` : 'เลือกมอนสเตอร์ ▾';
  const canAttack = (n) => db.skills.skills[n] && (db.skills.names?.[n]?.[1] || 'Passive') !== 'Passive' &&
    !((db.skills.names?.[n]?.[1] === 'Self') && !db.skills.skills[n].ratio && !(db.skills.skills[n].flags || []).includes('Splash'));
  const learned = Object.keys(S.skills).filter(canAttack);
  const granted = Object.keys(build.equip.grantedSkills || {}).filter((n) => canAttack(n) && !learned.includes(n));
  const opts = [['', 'ตีปกติ'], ...[...learned, ...granted].map((n) => [n, skName(n)])];
  if (!opts.some(([n]) => n === S.atkSkill)) S.atkSkill = '';
  $('atkSkill').innerHTML = opts.map(([n, l]) => `<option value="${n}" ${n === S.atkSkill ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const maxLv = S.atkSkill ? Math.max(S.skills[S.atkSkill] || 0, build.equip.grantedSkills?.[S.atkSkill]?.lv || 0) : 1;
  S.atkLv = Math.min(Math.max(1, S.atkLv), maxLv || 1);
  $('atkLv').value = S.atkLv; $('atkLv').max = maxLv || 1; $('atkLv').disabled = !S.atkSkill;
  const put = (mob, info, hit, all) => { $('dmgMob').innerHTML = mob; $('dmgInfo').innerHTML = info; $('dmgHit').innerHTML = hit; $('dmgOut').innerHTML = all; };
  if (!m) { put('', '<p class="muted">เลือกมอนสเตอร์</p>', '', ''); return; }
  try {
    const d = calculateDamage(db, build, { mobId: S.mobId, skill: S.atkSkill || undefined, level: S.atkLv, debuffs: S.debuffs });
    const df = calculateDefense(db, build, { mobId: S.mobId, debuffs: S.debuffs });
    const n = (v) => (v == null ? '-' : Math.round(v).toLocaleString());
    const sec = (v) => (v == null ? '-' : (+v).toLocaleString(undefined, { maximumFractionDigits: 2 }) + ' วินาที');   // thousands separators + unit
    const tr = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`;
    const a = [tr('ดาเมจ (ต่ำสุด ~ สูงสุด)', `${n(d.min)} ~ ${n(d.max)}`), tr('เฉลี่ย', `<b>${n(d.avg)}</b>`),
      d.crit ? tr('คริติคอล (เฉลี่ย)', n(d.crit.avg)) : '', tr('โอกาสโดน / คริ', `${d.chance.land}% / ${d.chance.crit}%`),
      tr('DPS', `<b>${n(d.dps)}</b> ดาเมจ/วินาที`), d.cast ? tr('ร่าย / ดีเลย์ / คูลดาวน์', `${n(d.cast.castTime)} / ${n(d.cast.delay)} / ${n(d.cast.cooldown)} ms`) : '',
      tr('ตีกี่ครั้งตาย', d.kill ? `${n(d.kill.hits)} ครั้ง (${sec(d.kill.seconds)})` : '-'),
      d.autospell?.length ? tr('Autospell / Proc', d.autospell.map((x) => `${skName(x.skill)} +${n(x.expectedPerAttack)}`).join('<br>')) : ''].join('');
    const b = [tr('มอนสเตอร์ตีเรา', `${n(df.min)} ~ ${n(df.max)}`), tr('โอกาสโดน', `${df.land}%`), tr('Flee / Perfect Dodge', `${df.hitRate}% โดน · PD ${df.perfectDodge}%`),
      tr('โดนกี่ครั้งตาย', `${n(df.hitsToDie)} ครั้ง (${sec(df.secondsToDie)})`),
      df.reflect?.percent ? tr('สะท้อนกลับ', `${df.reflect.percent}% (${n(df.reflect.avg)})`) : ''].join('');
    const steps = (d.steps || []).map(([k, v]) => tr(esc(STEP_TH[k] || k), esc(v))).join('');
    // every attack skill learned (or granted by equipment) against this monster, each at its learned level
    const rows = ['', ...learned, ...granted].map((sk) => {
      const lv = sk ? Math.max(S.skills[sk] || 0, build.equip.grantedSkills?.[sk]?.lv || 0) : 1;
      try {
        const x = sk === (S.atkSkill || '') && lv === S.atkLv ? d : calculateDamage(db, build, { mobId: S.mobId, skill: sk || undefined, level: lv, debuffs: S.debuffs });
        return { sk, lv, x };
      } catch { return null; }
    }).filter(Boolean).sort((p, q) => (q.x.dps || 0) - (p.x.dps || 0));
    const all = rows.map(({ sk, lv, x }) => `<tr data-atk="${sk}" class="${sk === (S.atkSkill || '') ? 'cur' : ''}"><td>${sk ? iconS(sk) + esc(skName(sk)) : 'ตีปกติ'}</td><td>${sk ? lv : '-'}</td>
      <td>${n(x.avg)}</td><td>${x.kill ? n(x.kill.hits) : '-'}</td><td>${n(x.dps)}</td><td>${x.kill?.seconds != null ? (+x.kill.seconds).toLocaleString(undefined, { maximumFractionDigits: 1 }) : '-'}</td></tr>`).join('');
    const ms = mobStatus(m, null, db);
    const md = d.mobStatus || ms;                               // with the debuffs that are on (and taken)
    const chg = (a, b) => (String(a) === String(b) ? String(a) : `${a} → <b class="bad">${b}</b>`);
    const cls = m.mvp ? 'MVP' : m.class === 'Boss' ? 'บอส' : 'ทั่วไป';
    const mi = [tr('ID', `#${m.base || S.mobId}`), tr('Lv', m.lv), tr('เผ่า', esc(m.race)), tr('ธาตุ', `${esc(m.ele)} ${m.eleLv}`), tr('ขนาด', SIZE_TH[m.size] || m.size),
      tr('ประเภท', cls), tr('HP', `<b>${m.hp.toLocaleString()}</b>`), tr('DEF', chg(`${m.def} + ${ms.def2}`, `${md.def} + ${md.def2}`)), tr('MDEF', chg(`${m.mdef} + ${ms.mdef2}`, `${md.mdef} + ${md.mdef2}`)),
      m.res || m.mres ? tr('RES / MRES', chg(`${m.res} / ${m.mres}`, `${md.res} / ${md.mres}`)) : '', tr('HIT ที่ต้องมี (โดน 100%)', chg(ms.flee + 100, md.flee + 100)), tr('FLEE ที่ต้องมี (หลบ 95%)', chg(ms.hit - 5, md.hit - 5)),
      md.debuffRefused?.length ? tr('ดีบัพที่ไม่ติด', `<span class="bad">${esc(md.debuffRefused.map(skName).join(', '))}</span>`) : '',
      m.dmgRate && m.dmgRate < 1 ? tr('รับดาเมจ', `${+(m.dmgRate * 100).toFixed(2)}%`) : ''].join('');
    // three equal columns: the monster / we hit it / it hits us; the skill list and the steps below, full width
    const ani = MOBANI[db.mobs[S.mobId]?.base || S.mobId];        // client sprite (drawn like the character); else RateMyServer GIF; else Divine Pride picture
    put(`<div class="mobstage" data-ani="${ani || ''}"><img class="mobbig" src="${MOB_GIF(S.mobId)}" alt="" onload="fitMob(this)"${ani ? ' hidden' : ''}
          onerror="if(!this.dataset.png){this.dataset.png=1;this.src='${MOB_IMG(S.mobId)}'}else this.style.display='none'"></div>
        ${m.levels ? `<div>${mobLevelSel(S.mobId)}</div>` : ''}${m.mech ? mobMechRadios(S.mobId, 'dmg') : ''}`,
      `<h4>ข้อมูลมอนสเตอร์ <b class="mobnm">${esc(m.name)}</b></h4><table>${mi}</table>`,
      `<h4>${esc(m.name)} ตีเรา</h4><table>${b}</table>
        <h4>เราตี ${esc(m.name)}${S.atkSkill ? ` ด้วย ${esc(skName(S.atkSkill))} Lv ${S.atkLv}` : ' (ตีปกติ)'}</h4><table>${a}</table>`,
      `<h4>ดาเมจทุกสกิลโจมตี <span class="muted">(เรียงตาม DPS · คลิกเพื่อเลือก)</span></h4>
        <table class="lvtab"><tr><th>สกิล</th><th>Lv</th><th>เฉลี่ย/ครั้ง</th><th>ตีกี่ทีตาย (ครั้ง)</th><th>DPS (ดาเมจ/วินาที)</th><th>ฆ่าได้ใน (วินาที)</th></tr>${all}</table>
        <details><summary class="muted">ขั้นตอนการคำนวณ</summary><table>${steps}</table></details>`);
    playMob(document.querySelector('.mobstage'));
  } catch (err) {
    put('', `<p class="bad">คำนวณไม่ได้: ${esc(err.message)}</p>`, '', '');
  }
}
/** step labels of calc/damage.js in Thai */
const STEP_TH = { 'Status ATK ×2': 'Status ATK ×2', 'Weapon ATK': 'ATK อาวุธ', 'Equip ATK': 'ATK อุปกรณ์', 'Mastery ATK': 'ATK จากสกิลติดตัว', 'ATK %': 'ATK %',
  'Skill ratio': 'ตัวคูณสกิล', 'Skill damage %': 'เพิ่มดาเมจสกิล %', 'Race/Element/Size/Class': 'เผ่า/ธาตุ/ขนาด/คลาส (การ์ด)', 'Size modifier': 'ผลของขนาดกับอาวุธ',
  Element: 'ธาตุ', DEF: 'DEF', 'DEF piercing': 'เจาะ DEF', 'Target DEF': 'DEF เป้าหมาย', 'Target MDEF': 'MDEF เป้าหมาย', 'Target RES': 'RES เป้าหมาย',
  'Target MRES': 'MRES เป้าหมาย', 'Target reductions (cards)': 'ลดดาเมจของเป้าหมาย (การ์ด)', 'Target skill reduction': 'เป้าหมายลดดาเมจสกิล',
  'Flat skill damage': 'ดาเมจคงที่ของสกิล', 'Special base damage': 'ดาเมจพื้นฐานพิเศษ', 'Final modifiers (target/caster status)': 'ตัวคูณสุดท้าย (สถานะเรา/เป้าหมาย)',
  'Your statuses (battle_calc_damage)': 'สถานะของเรา', 'Lex Aeterna': 'Lex Aeterna (×2)', 'Double attack': 'Double Attack', 'Dual wield': 'ถือสองมือ',
  'Katar off-hand': 'Katar มือซ้าย', Hits: 'จำนวนฮิต', 'HIT − FLEE': 'HIT − FLEE', 'Perfect Hit': 'Perfect Hit', MATK: 'MATK',
  'Autospell (expected per attack)': 'Autospell (เฉลี่ยต่อการตี)', 'Magic reflected (chance)': 'เวทสะท้อน (โอกาส)', 'Target reflects magic (chance)': 'เป้าหมายสะท้อนเวท (โอกาส)',
  'Reflected back to you': 'สะท้อนกลับมาที่เรา', 'Reflected to the monster': 'สะท้อนไปที่มอนสเตอร์', 'Monster ATK': 'ATK มอนสเตอร์', 'Monster MATK': 'MATK มอนสเตอร์',
  'Monster skill': 'สกิลมอนสเตอร์', 'Monster skill base': 'ดาเมจพื้นฐานสกิลมอนสเตอร์', 'Monster HIT − your FLEE': 'HIT มอน − FLEE เรา', 'Perfect Dodge': 'Perfect Dodge',
  'Your DEF': 'DEF ของเรา', 'Your RES': 'RES ของเรา', 'Damage reduction (cards)': 'ลดดาเมจ (การ์ด)', Map: 'แผนที่' };
$('dmgOut').addEventListener('click', (e) => {
  const r = e.target.closest('[data-atk]');
  if (!r) return;
  S.atkSkill = r.dataset.atk; S.atkLv = S.skills[S.atkSkill] || build.equip.grantedSkills?.[S.atkSkill]?.lv || 1; renderDamage(); save();
});
// ---- monster picker: filters (name / ID, map, race, element, size, class, level) + stat card
const MOB_IMG = (id) => `https://static.divine-pride.net/images/mobs/png/${db.mobs[id]?.base || id}.png`;     // Divine Pride monster pictures
const MOB_GIF = (id) => `https://file5s.ratemyserver.net/mobs/${db.mobs[id]?.base || id}.gif`;            // animated (RateMyServer); falls back to MOB_IMG
/** damage window: monster picture as big as its box allows (whole pixels look sharp: up to 3x) */
window.fitMob = (img) => {
  const box = img.parentNode, w = img.naturalWidth, h = img.naturalHeight;
  if (!w || !h || !box) return;
  const k = Math.min(3, (box.clientWidth - 8) / w, (box.clientHeight - 8) / h);
  const z = k >= 1 ? Math.min(3, k) : k;
  img.style.width = Math.floor(w * z) + 'px'; img.style.height = Math.floor(h * z) + 'px';
};
addEventListener('resize', () => { const mb = document.querySelector('.mobbig'); if (mb?.complete && !mb.hidden) fitMob(mb); else if (mobAnim.box) mobAnim.fit(); });
// ---- monster standing animation from the client sprite (sim/mobspr, tools/build_mob_ani.py), drawn with the costume renderer
const mobAnim = { key: null, timer: null, frames: null, delay: 100, box: null, cv: null, fit: () => {} };
const mobSprCache = new Map();
async function playMob(box) {
  const key = box?.dataset.ani;
  clearInterval(mobAnim.timer); mobAnim.box = null;
  if (!key) return;
  try {
    let data = mobSprCache.get(key);
    if (!data) {
      const m = await import('../costume/src/index.js');
      const load = async (ext) => {
        const r = await fetch(`mobspr/${key}.${ext}.gz`);
        if (!r.ok) throw new Error(r.status);
        return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      };
      const [sb, ab] = await Promise.all([load('spr'), load('act')]);
      const spr = new m.SprFile(sb), act = new m.ActFile(ab), action = act.getAction(0);
      const comp = new m.CharacterComposer({ canvasWidth: 640, canvasHeight: 640, originX: 320, originY: 480 });
      const raw = action.frames.map((_, i) => {
        const c = document.createElement('canvas'); c.width = 640; c.height = 640;
        comp.drawFrame(c.getContext('2d'), spr, act, 0, i, null);
        return c;
      });
      let x0 = 640, y0 = 640, x1 = -1, y1 = -1;               // one box around every frame: the monster does not jump
      for (const c of raw) {
        const d = c.getContext('2d').getImageData(0, 0, 640, 640).data;
        for (let y = 0; y < 640; y++) for (let x = 0; x < 640; x++) if (d[(y * 640 + x) * 4 + 3]) {
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
      if (x1 < 0) throw new Error('empty');
      data = { frames: raw, box: [x0, y0, x1 - x0 + 1, y1 - y0 + 1], delay: Math.max(20, action.delayMs || 100) };
      mobSprCache.set(key, data);
    }
    if (box.dataset.ani !== key || !box.isConnected) return;
    const [bx, by, bw, bh] = data.box;
    const cv = document.createElement('canvas'); cv.className = 'mobbig'; cv.width = bw; cv.height = bh;
    box.querySelector('img')?.remove(); box.append(cv);
    const ctx = cv.getContext('2d');
    let i = 0;
    const draw = () => { ctx.clearRect(0, 0, bw, bh); ctx.drawImage(data.frames[i % data.frames.length], bx, by, bw, bh, 0, 0, bw, bh); i++; };
    Object.assign(mobAnim, { key, box, cv, fit: () => {
      const k = Math.min(3, (box.clientWidth - 8) / bw, (box.clientHeight - 8) / bh);
      const z = k >= 1 ? Math.min(3, k) : k;
      cv.style.width = Math.floor(bw * z) + 'px'; cv.style.height = Math.floor(bh * z) + 'px';
    } });
    mobAnim.fit(); draw();
    if (data.frames.length > 1) mobAnim.timer = setInterval(draw, data.delay);
  } catch (e) {
    const img = box.querySelector('img'); if (img) img.hidden = false;     // no sprite: the picture
  }
}
const ELE_TH2 = { Neutral: 'Neutral', Water: 'Water', Earth: 'Earth', Fire: 'Fire', Wind: 'Wind', Poison: 'Poison', Holy: 'Holy', Dark: 'Dark', Ghost: 'Ghost', Undead: 'Undead' };
const RACE_LIST = ['Formless', 'Undead', 'Brute', 'Plant', 'Insect', 'Fish', 'Demon', 'Demihuman', 'Angel', 'Dragon'];
const SIZE_TH = { Small: 'เล็ก', Medium: 'กลาง', Large: 'ใหญ่' };
const mobKind = (m) => (m.mvp ? 'mvp' : m.class === 'Boss' ? 'boss' : m.class === 'Normal' ? 'normal' : 'other');
const KIND_TH = { normal: 'ปกติ', boss: 'บอส', mvp: 'MVP', other: 'อื่นๆ' };
// a memorial dungeon mode that changes a monster's values has its own entry (tools/md_modes.json -> SPAWN.variants)
// some also have levels the party picks inside the MD (OGH Challenge level, Betelgeuse challenge, ...): S.mobLv[id] = choice
const MOBVAR = {};
function expandLevelSpec(sp) {      // per-floor formula (tools/md_modes.json levelSpec) -> level list
  const out = [];
  for (let L = sp.range[0]; L <= sp.range[1]; L++) {
    const stats = {}, add = {};
    if (sp.hp) stats.hp = sp.hp[0] * (sp.hp[1] + L);
    for (const [k, [a, b]] of Object.entries(sp.add || {})) add[k] = a + b * L;
    if (sp.dmgTakenStep) stats.dmgRate = Math.max(1, 100 - Math.floor(L / 10) * sp.dmgTakenStep) / 100;
    out.push({ label: sp.label.replace('{L}', L), stats, add });
  }
  return out;
}
function applyMobLevel(sid) {
  const v = MOBVAR[sid], b = db.mobs[v.base];
  if (v.levelSpec && !v.levels) v.levels = expandLevelSpec(v.levelSpec);
  const m = { ...b, ...v.stats, name: `${b.name} (${v.mode})`, base: v.base, levels: v.levels, mech: v.mech };
  const L = v.levels?.[S.mobLv?.[sid] || 0];
  if (L) {
    for (const [k, p] of Object.entries(L.pct || {})) m[k] = Math.floor(m[k] * (100 + p) / 100);   // the script adds p % of the monster's value
    for (const [k, n] of Object.entries(L.add || {})) m[k] = (m[k] || 0) + n;
    Object.assign(m, L.stats || {});
    m.levelLabel = L.label;
  }
  const X = v.mech?.[S.mobMech?.[sid] || 0];      // fight mechanic picked with the radio buttons
  if (X) Object.assign(m, X.stats || {});
  db.mobs[sid] = m;
}
function mobLevelSel(id) {
  const m = db.mobs[id];
  if (!m?.levels) return '';
  return `<select class="mlv" data-mlv="${id}">${m.levels.map((l, i) => `<option value="${i}" ${i === (S.mobLv?.[id] || 0) ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}</select>`;
}
function mobMechRadios(id, where) {
  const m = db.mobs[id];
  if (!m?.mech) return '';
  return `<div class="mmech">${m.mech.map((x, i) => `<label><input type="radio" name="mmech-${where}-${id}" data-mmech="${id}" value="${i}" ${i === (S.mobMech?.[id] || 0) ? 'checked' : ''}>${esc(x.label)}</label>`).join('')}</div>`;
}
document.addEventListener('change', (e) => {
  const id = e.target.dataset?.mlv || e.target.dataset?.mmech;
  if (!id) return;
  if (e.target.dataset.mmech) S.mobMech = { ...(S.mobMech || {}), [id]: Number(e.target.value) };
  else S.mobLv = { ...(S.mobLv || {}), [id]: Number(e.target.value) };
  applyMobLevel(id); save();
  if (!$('mobModal').hidden && mobSel === Number(id)) $('mfCard').innerHTML = mobCard(mobSel);
  if (S.mobId === Number(id)) renderDamage();
});
for (const [sid, v] of Object.entries(SPAWN.variants || {})) {
  const b = db.mobs[v.base];
  if (!b) continue;
  MOBVAR[sid] = v; applyMobLevel(sid);
  if (!MOBPICK.size) MOBPICK.add(Number(sid));   // the picker list (data/mobpick.json) already has the mode entries
}
const HIDE_MOBS = new Set([1078, 1079, 1080, 1081, 1082, 1083, 1084, 1085]);   // plants / mushrooms: every hit does 1 (Illusion's Black Mushroom 3755 stays)
const zoneOf = (mp) => SPAWN.zones?.[mp] || [SPAWN.maps[mp] || mp, 'other'];
const MOBS = Object.entries(db.mobs).filter(([id]) => (MOBPICK.size ? MOBPICK.has(Number(id)) : !HIDE_MOBS.has(Number(id)))).map(([id, m]) => ({ id: Number(id), m, lc: m.name.toLowerCase(), kind: mobKind(m),
  race: String(m.race).toLowerCase() === 'demihuman' ? 'Demihuman' : m.race, maps: (SPAWN.mobs[id] || []).map(([mp]) => mp).filter((mp) => zoneOf(mp)[1] !== 'other') }));
const ZTYPE_TH = { field: 'ฟิลด์', dungeon: 'ดันเจี้ยน', memorial: 'Memorial Dungeon' };
const ZONES = {};                      // zone name -> { type, maps }
for (const mp of new Set(MOBS.flatMap((x) => x.maps))) { const [z, t] = zoneOf(mp); (ZONES[z] ||= { type: t, maps: [] }).maps.push(mp); }   // only maps with a listed monster
Object.values(ZONES).forEach((z) => z.maps.sort());
let mobQ = '', mobSel = null;
function mfState() {
  const f = (S.ui.mobF = { ztype: 'field', zone: '', map: '', race: '', ele: '', size: '', kind: '', lvMin: '', lvMax: '', sort: 'lv', ...(S.ui.mobF || {}) });
  if (!ZTYPE_TH[f.ztype]) { f.ztype = 'field'; f.zone = ''; f.map = ''; }   // no 'all types': default Field
  return f;
}
function mobFilter() {
  const f = mfState(), q = mobQ.trim().toLowerCase();
  return MOBS.filter((x) => (!q || x.lc.includes(q) || String(x.id) === q)
    && (!f.ztype || x.maps.some((mp) => zoneOf(mp)[1] === f.ztype)) && (!f.zone || x.maps.some((mp) => zoneOf(mp)[0] === f.zone)) && (!f.map || x.maps.includes(f.map))
    && (!f.race || x.race === f.race) && (!f.ele || x.m.ele === f.ele) && (!f.size || x.m.size === f.size) && (!f.kind || x.kind === f.kind)
    && (f.lvMin === '' || x.m.lv >= +f.lvMin) && (f.lvMax === '' || x.m.lv <= +f.lvMax));
}
function renderMobFilters() {
  const f = mfState();
  const sel = (id, cur, opts) => `<select id="${id}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const zones = Object.keys(ZONES).filter((z) => !f.ztype || ZONES[z].type === f.ztype).sort();
  const maps = ZONES[f.zone]?.maps.length > 1 ? ZONES[f.zone].maps : [];
  $('mfFilters').innerHTML = `<div class="cfrow"><input id="mQ" placeholder="ค้นหาชื่อหรือ ID…" value="${esc(mobQ)}"></div>
    <div class="cfrow"><span>พื้นที่</span>${sel('mfZType', f.ztype, Object.entries(ZTYPE_TH))}
      ${sel('mfZone', f.zone, [['', 'ทุกโซน'], ...zones.map((z) => [z, z])])}
      ${maps.length ? sel('mfMap', f.map, [['', 'ทุกแผนที่'], ...maps.map((m) => [m, m])]) : ''}</div>
    <div class="cfrow"><span>เผ่า</span>${sel('mfRace', f.race, [['', 'ทุกเผ่า'], ...RACE_LIST.map((r) => [r, r])])}
      <span>ธาตุ</span>${sel('mfEle', f.ele, [['', 'ทุกธาตุ'], ...Object.keys(ELE_TH2).map((e) => [e, e])])}</div>
    <div class="cfrow"><span>ขนาด</span>${sel('mfSize', f.size, [['', 'ทุกขนาด'], ...Object.entries(SIZE_TH).map(([k, t]) => [k, t])])}
      <span>ประเภท</span>${sel('mfKind', f.kind, [['', 'ทั้งหมด'], ...Object.entries(KIND_TH).map(([k, t]) => [k, t])])}</div>
    <div class="cfrow"><span>เลเวล</span><input type="number" id="mfLvMin" placeholder="ต่ำสุด" value="${f.lvMin}"> – <input type="number" id="mfLvMax" placeholder="สูงสุด" value="${f.lvMax}">
      <span>เรียง</span>${sel('mfSort', f.sort, [['lv', 'เลเวล'], ['name', 'ชื่อ'], ['hp', 'HP มาก→น้อย'], ['id', 'ID']])}</div>
    <div class="cfrow"><button id="mfReset">ล้างตัวกรอง</button></div>`;
}
function renderMobList() {
  const f = mfState(), list = mobFilter();
  const by = { lv: (a, b) => a.m.lv - b.m.lv || a.id - b.id, name: (a, b) => a.m.name.localeCompare(b.m.name), hp: (a, b) => b.m.hp - a.m.hp, id: (a, b) => a.id - b.id };
  list.sort(by[f.sort] || by.lv);
  $('mfList').innerHTML = list.map((x) => `<div data-mob="${x.id}" class="${x.id === mobSel ? 'sel' : ''}"><img class="mobimg" src="${MOB_IMG(x.id)}" loading="lazy" alt="" onerror="this.style.visibility='hidden'">
    <span class="nm">${esc(x.m.name)} <small class="muted">#${x.m.base || x.id}</small> ${x.kind !== 'normal' ? `<span class="mtag ${x.kind}">${KIND_TH[x.kind]}</span>` : ''}<br>
    <small class="muted">Lv ${x.m.lv} · HP ${x.m.hp.toLocaleString()} · ${esc(x.race)} · ${esc(x.m.ele)} ${x.m.eleLv} · ${SIZE_TH[x.m.size] || x.m.size}</small></span></div>`).join('')
    || '<div class="muted">ไม่พบมอนสเตอร์ตามตัวกรอง</div>';
  $('mfCount').textContent = `พบ ${list.length} ตัว`;
}
/** monster stat card (picker and damage window) */
function mobCard(id, small) {
  const m = db.mobs[id];
  if (!m) return '<p class="muted">เลือกมอนสเตอร์จากรายการ</p>';
  const ms = mobStatus(m, null, db), kind = mobKind(m);
  const byZone = {};
  for (const [mp, n] of (SPAWN.mobs[id] || [])) (byZone[zoneOf(mp)[0]] ||= []).push([mp, n]);
  const r = (k, v) => `<tr><td>${k}</td><td>${v}</td></tr>`;
  const flee100 = ms.flee + 100, dodge95 = ms.hit - 5;     // renewal hit rate = HIT - FLEE (is_attack_hitting, 5% .. 100%)
  return `<div class="mchead"><img class="mobbig" src="${MOB_IMG(id)}" alt="" onerror="this.style.visibility='hidden'">
      <div><b>${esc(m.name)}</b> <span class="muted">#${m.base || id} · ${esc(m.aegis)}</span> ${kind !== 'normal' ? `<span class="mtag ${kind}">${KIND_TH[kind]}</span>` : ''}<br>
      <span class="muted">Lv ${m.lv} · ${esc(m.race)} · ${esc(m.ele)} ${m.eleLv} · ${SIZE_TH[m.size] || m.size}</span></div></div>
    ${m.mech ? `<div class="mmechbox"><b>กลไกระหว่างสู้</b>${mobMechRadios(id, 'card')}</div>` : ''}<table class="mtab">${m.levels ? r('ระดับ', mobLevelSel(id)) : ''}${r('HP', m.hp.toLocaleString())}${r('ATK / MATK', `${m.atk.toLocaleString()} / ${m.atk2.toLocaleString()}`)}
      ${r('DEF / MDEF', `${m.def} + ${ms.def2} / ${m.mdef} + ${ms.mdef2}`)}${m.res || m.mres ? r('RES / MRES', `${m.res} / ${m.mres}`) : ''}
      ${r('HIT / FLEE', `${ms.hit} / ${ms.flee}`)}${r('STR AGI VIT', `${m.str} / ${m.agi} / ${m.vit}`)}${r('INT DEX LUK', `${m.int} / ${m.dex} / ${m.luk}`)}
      ${m.dmgRate && m.dmgRate < 1 ? r('รับดาเมจ', `<b>${+(m.dmgRate * 100).toFixed(2)}%</b> ของดาเมจที่ทำได้`) : ''}${m.srcServer ? r('ที่มาค่าสเตตัส', 'เซิร์ฟเวอร์ (Divine Pride ไม่มีข้อมูล)') : ''}${m.dp ? r('ที่มาค่าสเตตัส', m.server ? `Divine Pride (เซิร์ฟเวอร์เดิม: ${Object.entries(m.server).map(([k, v]) => `${k.toUpperCase()} ${typeof v === 'number' ? v.toLocaleString() : v}`).join(', ')})` : 'Divine Pride (เซิร์ฟเวอร์ยังไม่มีข้อมูล)') : ''}
      ${r('ระยะโจมตี', `${m.range} ช่อง · ASPD ${m.adelay} ms`)}
      ${r('HIT ที่ต้องมี (โดน 100%)', `<b>${flee100}</b>`)}${r('FLEE ที่ต้องมี (หลบ 95%)', `<b>${dodge95}</b>`)}</table>
    ${small ? '' : `<div class="mmaps"><b>เกิดที่</b>${Object.keys(byZone).length ? Object.entries(byZone).map(([z, l]) => `<div class="mzone"><b>${esc(z)}</b> <small class="muted">${ZTYPE_TH[zoneOf(l[0][0])[1]]}</small> ${l.map(([mp, n]) => `<span class="mmap">${mp.startsWith('md:') ? '' : esc(mp) + ' '}×${n}</span>`).join(' ')}</div>`).join('') : '<span class="muted">ไม่เกิดบนแผนที่ (ซัมมอน / อินสแตนซ์ / อีเวนต์)</span>'}</div>`}`;
}
function openMobPicker() {
  mobSel = S.mobId; $('mobModal').hidden = false;
  renderMobFilters(); renderMobList(); $('mfCard').innerHTML = mobCard(mobSel);
  $('mQ')?.focus();
}
$('mobPick').onclick = openMobPicker;
$('mfClose').onclick = () => { $('mobModal').hidden = true; };
$('mobModal').onclick = (e) => { if (e.target === $('mobModal')) $('mobModal').hidden = true; };
$('mfUse').onclick = () => { if (mobSel && db.mobs[mobSel]) { S.mobId = mobSel; save(); renderDamage(); } $('mobModal').hidden = true; };
$('mfFilters').addEventListener('input', (e) => { if (e.target.id === 'mQ') { mobQ = e.target.value; renderMobList(); } });
$('mfFilters').addEventListener('change', (e) => {
  const f = mfState(), t = e.target;
  const map = { mfZType: 'ztype', mfZone: 'zone', mfMap: 'map', mfRace: 'race', mfEle: 'ele', mfSize: 'size', mfKind: 'kind', mfLvMin: 'lvMin', mfLvMax: 'lvMax', mfSort: 'sort' };
  if (map[t.id]) { f[map[t.id]] = t.value; if (t.id === 'mfZType') f.zone = ''; if (t.id !== 'mfMap') f.map = ''; }
  else return;
  renderMobFilters(); renderMobList(); save();
});
$('mfFilters').addEventListener('click', (e) => { if (e.target.id === 'mfReset') { S.ui.mobF = null; mobQ = ''; renderMobFilters(); renderMobList(); save(); } });
$('mfList').addEventListener('click', (e) => {
  const d = e.target.closest('[data-mob]'); if (!d) return;
  mobSel = Number(d.dataset.mob);
  $('mfList').querySelectorAll('.sel').forEach((x) => x.classList.remove('sel')); d.classList.add('sel');
  $('mfCard').innerHTML = mobCard(mobSel);
});
$('mfList').addEventListener('dblclick', (e) => { if (e.target.closest('[data-mob]')) $('mfUse').click(); });
$('atkSkill').onchange = () => { S.atkSkill = $('atkSkill').value; S.atkLv = S.skills[S.atkSkill] || build.equip.grantedSkills?.[S.atkSkill]?.lv || 1; renderDamage(); save(); };
$('atkLv').onchange = () => { S.atkLv = Number($('atkLv').value) || 1; renderDamage(); save(); };

// ------------------------------------------------------------------ modal
let modalClick = null;
function openModal(title, html, onClick) { $('mTitle').textContent = title; $('mBody').innerHTML = html; modalClick = onClick; $('modal').hidden = false; }
function closeModal() { $('modal').hidden = true; modalClick = null; }
$('mBody').onclick = (e) => modalClick?.(e);
$('mClose').onclick = closeModal;
$('modal').onclick = (e) => { if (e.target === $('modal')) closeModal(); };

// ------------------------------------------------------------------ right click: item / skill windows like the client
const DESC = {};
async function itemDesc(id) {
  const b = Number(id) % 64;
  if (!DESC[b]) DESC[b] = await fetch(`../data/itemdesc/${b}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return DESC[b][id];
}
/** client text with ^RRGGBB colour codes -> HTML */
function roText(t) {
  let out = '', open = false;
  for (const part of String(t).split(/(\^[0-9a-fA-F]{6})/)) {
    if (/^\^[0-9a-fA-F]{6}$/.test(part)) {
      if (open) { out += '</span>'; open = false; }
      if (part.slice(1).toLowerCase() !== '000000') { out += `<span style="color:#${part.slice(1)}">`; open = true; }
    } else out += esc(part);
  }
  return out + (open ? '</span>' : '');
}
async function showItem(x) {
  const id = Number(x.id);
  const it = db.equip.items[id], c = db.consumables[id];
  const name = x.uid ? itemLabel(x) : (it?.name || c?.name || x.name || '#' + id);
  $('iiTitle').textContent = it?.name || c?.name || x.name || 'Item';
  const info = [];
  if (it) {
    info.push(`${esc(it.type)}${it.sub ? ' / ' + esc(it.sub) : ''}${it.slots ? ` · Slot ${it.slots}` : ''}`);
    if (it.atk) info.push(`ATK ${it.atk}${it.matk ? ` · MATK ${it.matk}` : ''}${it.wlv ? ` · Weapon Lv ${it.wlv}` : ''}`);
    else if (it.def || it.alv) info.push(`DEF ${it.def || 0}${it.alv ? ` · Armor Lv ${it.alv}` : ''}`);
    if (it.w) info.push(`น้ำหนัก ${it.w / 10}`);
    info.push(esc(reqText(it)));
    const u = itemUsableBy(db.equip, it, build.classId, build.status.baseLv);
    if (!u.ok) info.push(`<span class="bad">ใส่ไม่ได้: ${esc(u.reason)}</span>`);
  }
  const parts = [];
  if (x.cons && c) {
    const ca = consumableAvailability(db, build).find((y) => y.id === id);
    parts.push('ผล: ' + c.effects.map((ef) => scLabel(ef.group)).join(', '));
    if (ca && !ca.usable) parts.push('ใช้ไม่ได้: ' + ca.reason);
    if ((build.consumables?.replaced || []).includes(id)) parts.push('มีของที่แรงกว่าใช้อยู่ ไม่มีผล');
  }
  if (x.uid) {
    const n = (cid) => db.equip.items[cid]?.name || cid;
    if (x.cards?.some(Boolean)) parts.push('การ์ด: ' + x.cards.filter(Boolean).map(n).join(', '));   // effects listed below the description
    if (x.enchants?.some(Boolean)) parts.push('Enchant: ' + x.enchants.filter(Boolean).map(n).join(', '));
    if (x.options?.length) parts.push('ออฟ: ' + x.options.map(roLabel).filter(Boolean).join(', '));
  }
  $('itemInfo').innerHTML = `<div class="head">${iconI(id)}<div><b>${esc(name)}</b> <span class="muted">#${id}</span><div class="sub">${info.join('<br>')}</div></div></div>
    ${parts.length ? `<div class="now">${esc(parts.join('\n')).replace(/\n/g, '<br>')}</div>` : ''}<div class="d">กำลังโหลดคำอธิบาย…</div>
    ${it?.script ? `<details><summary class="muted">สคริปต์ของเซิร์ฟเวอร์</summary><div class="desc">${esc(it.script)}</div></details>` : ''}`;
  let act = '';
  if (x.uid) {
    const worn = Object.values(S.equipped).includes(x.uid);
    act = `<button data-ia="wear">${worn ? 'ถอด' : 'สวมใส่'}</button> <button data-ia="edit">แก้ไข</button> <button data-ia="dup">คัดลอก</button> <button data-ia="del" class="danger">ลบ</button>`;
  } else if (c && x.cons) act = `<button data-ia="use">${S.consumables.includes(id) ? 'เลิกใช้' : 'ใช้'}</button>`;
  if (act) $('itemInfo').insertAdjacentHTML('beforeend', `<p class="acts">${act}</p>`);
  itemCtx = x;
  $('wItemInfo').hidden = false;
  const d = (await itemDesc(id)) || x.desc;
  const box = $('itemInfo').querySelector('.d');
  if (box) box.innerHTML = d ? d.map(roText).join('\n') : '<span class="muted">ไม่มีคำอธิบายในไคลเอนต์</span>';
  const cards = (x.cards || []).filter(Boolean);
  if (cards.length && box) {
    box.insertAdjacentHTML('afterend', `<div class="cardsfx">${cards.map((cid) => `<div class="cfh">${iconI(cid)}<b>${esc(db.equip.items[cid]?.name || '#' + cid)}</b></div><div class="cardfx" data-cfx="${cid}"></div>`).join('')}</div>`);
    fillCardFx($('itemInfo'));
  }
}
/** right click on a pet egg: the egg's text + the pet bonus for each intimacy */
async function showPet(k) {
  const p = db.pets?.[k];
  if (!p) return;
  const lv = S.pet?.id === k ? S.pet.intimacy || 'loyal' : null;
  await showItem({ id: p.egg, name: p.eggName || p.name, desc: [`สัตว์เลี้ยง: ${p.name}`] });
  $('iiTitle').textContent = p.name;
  const extra = `<div class="now">${lv ? `พาไปด้วยอยู่ · ความสนิท ${esc(lv)}` : 'ดับเบิลคลิกไข่เพื่อพาไปด้วย'}${p.note ? '<br>' + esc(p.note) : ''}</div>` +
    (p.script ? `<details open><summary class="muted">โบนัสตามความสนิท (สคริปต์ของเซิร์ฟเวอร์)</summary><div class="desc">${esc(p.script)}</div></details>` : '<p class="muted">สัตว์เลี้ยงตัวนี้ไม่มีโบนัส</p>');
  $('itemInfo').querySelector('.d')?.insertAdjacentHTML('beforebegin', extra);
}
$('iiClose').onclick = () => { $('wItemInfo').hidden = true; };
let itemCtx = null;
$('itemInfo').addEventListener('click', (e) => {
  const a = e.target.dataset.ia, x = itemCtx;
  if (!a || !x) return;
  $('wItemInfo').hidden = true;
  if (a === 'use') return toggleCons(Number(x.id));
  if (a === 'wear') return toggleWear(x.uid);
  if (a === 'edit') { openCraft(structuredClone(x)); return; }
  if (a === 'dup') {
    if (S.inventory.length >= MAX_INV) return notice(`ช่องเก็บของเต็ม (${MAX_INV})`);
    S.inventory.splice(S.inventory.indexOf(x) + 1, 0, { ...structuredClone(x), uid: uid() }); refresh(); return;
  }
  if (a === 'del') {
    if (!confirm(`ลบ ${itemLabel(x)} ?`)) return;
    S.inventory = S.inventory.filter((y) => y !== x);
    for (const [s2, u2] of Object.entries(S.equipped)) if (u2 === x.uid) delete S.equipped[s2];
    if (editing?.uid === x.uid) editing = null;
    refresh();
  }
});
document.addEventListener('contextmenu', (e) => {
  const el = e.target.closest('[data-inv],[data-slot],[data-pick],[data-cons],[data-ammo],[data-charm],[data-talisman],[data-pet],.sk[data-n],.bf[data-n],[data-bf],[data-db],[data-mdi]');
  if (!el) return;
  e.preventDefault();
  $('tip').hidden = true;
  // open the window next to the mouse, on the side with room (like the client)
  const Z = ZOOM;
  const place = (w, width) => { w.style.left = Math.max(6, (e.clientX > innerWidth / 2 ? e.clientX - width * Z - 16 : e.clientX + 16) / Z) + 'px';
    w.style.top = Math.max(40, Math.min(e.clientY - 20, innerHeight - 320) / Z) + 'px'; };
  place($('wItemInfo'), 380); place($('wSkillInfo'), 430);
  const d = el.dataset;
  // right click on the same thing again closes its window (like the client)
  const charm = d.charm && CHARMS.find((c) => c[1] === d.charm);
  if (d.slot === 'pet' && !d.pet) return;
  const key = d.pet ? 'pet:' + d.pet : d.inv ? 'inv:' + d.inv : d.slot ? 'inv:' + (S.equipped[d.slot] || '') : d.pick ? 'id:' + d.pick : d.cons ? 'id:' + d.cons
    : d.ammo ? 'id:' + d.ammo : charm ? 'id:' + charm[0] : d.talisman ? 'id:' + TALISMAN[0] : d.pet ? 'pet:' + d.pet : d.mdi ? 'st:' + d.mdi : 'sk:' + (d.n || d.bf || d.db);
  const isSkill = key.startsWith('sk:');
  const win = isSkill ? $('wSkillInfo') : $('wItemInfo');
  if (!win.hidden && win.dataset.key === key) {
    win.hidden = true;
    if (isSkill) { skillSel = null; renderSkills(); }
    return;
  }
  win.dataset.key = key;
  if (d.inv) return showItem(invItem(d.inv));
  if (d.pet) return showPet(d.pet);
  if (d.slot) { const x = invItem(S.equipped[d.slot]); if (x) showItem(x); return; }
  if (d.pick) return showItem({ id: d.pick });
  if (d.cons) return showItem({ id: d.cons, cons: true });
  if (d.ammo) return showItem({ id: d.ammo });
  if (charm) return showItem({ id: charm[0], name: charm[2], desc: [`ยันต์ธาตุ${charm[3]} ของ Kagerou / Oboro`, 'ใช้กับสกิลอัญเชิญยันต์ (Kahu Enten ฯลฯ) — จำนวนยันต์เพิ่มดาเมจสกิลนินจาธาตุเดียวกัน และ Release Ninja Spell', 'ตั้งจำนวน 1–10 ได้ที่ด้านล่างของแท็บ ammo'] });
  if (d.talisman) return showItem({ id: TALISMAN[0], name: TALISMAN[1], desc: ['ยันต์ที่สกิลของ Soul Ascetic ใช้', 'ไม่มีผลต่อค่าสถานะ — ตัวจำลองไม่ได้เช็กจำนวนของที่สกิลใช้'] });
  if (d.pet) return showPet(d.pet);
  if (d.mdi) return showStatusInfo(d.mdi);
  const n = d.n || d.bf || d.db;
  if (n && SKILLINFO[n]) { skillSel = n; $('wSkillInfo').hidden = false; renderSkills(); }
  else if (n) showStatusInfo(null, n);                       // no skill window data: name / what it does / who casts it
});
/** Right-click window for a status a monster puts on us (sc) or a buff / debuff skill without skill window data (skill) */
function showStatusInfo(sc, skill) {
  const win = $('wItemInfo');
  const pd = sc && playerDebuffList(db, S.mobId).find((x) => x.sc === sc);
  const md = !pd && debuffList(db).find((x) => x.id === skill || x.skills.includes(skill));
  const bf = !pd && !md && avail?.find((b) => b.id === skill);
  const name = pd?.name || md?.name || bf?.name || skName(skill);
  const lines = [];
  if (pd) {
    lines.push('<b>ผลต่อตัวเรา:</b> ' + esc(pd.effect));
    lines.push('<b>มอนสเตอร์ทำให้ติดด้วยสกิล:</b> ' + esc([...new Set(pd.from.map(skName))].join(', ')));
    lines.push(pd.byMob.length ? `<span class="bad">${esc(db.mobs[S.mobId]?.name || '')} ใช้: ${esc(pd.byMob.map(skName).join(', '))}</span>`
      : `<span class="muted">${esc(db.mobs[S.mobId]?.name || '')} ไม่มีสกิลที่ทำให้ติดสถานะนี้</span>`);
    lines.push('<span class="muted">สถานะ ' + esc(pd.sc) + ' · ค่าตามโค้ด status_calc ของเซิร์ฟเวอร์</span>');
  } else if (md) {
    const no = debuffResist(db, db.mobs[S.mobId], md);
    lines.push('<b>ดีบัพที่ใส่ให้มอนสเตอร์</b> (สถานะ ' + esc(md.sc || '') + ')');
    lines.push('<b>จากสกิล:</b> ' + esc(md.skills.map(skName).join(', ')));
    lines.push(no ? `<span class="bad">${esc(db.mobs[S.mobId]?.name || '')}: ${esc(no)}</span>` : `<span class="muted">${esc(db.mobs[S.mobId]?.name || '')} ติดได้</span>`);
  } else {
    lines.push(esc(bf?.note || bf?.reason || 'ไม่มีคำอธิบายของสกิลนี้'));
  }
  $('iiTitle').textContent = name;
  $('itemInfo').innerHTML = `<div class="head">${iconS(pd ? (pd.byMob[0] || pd.from[0]) : skill)}<div><b>${esc(name)}</b></div></div><div class="d">${lines.join('<br>')}</div>`;
  win.hidden = false;
}
// both description windows can be dragged by their title bar
for (const w of [$('wItemInfo')]) {
  const h = w.querySelector('h2');
  h.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const r = w.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    const mv = (ev) => { w.style.left = (ev.clientX - dx) / ZOOM + 'px'; w.style.top = (ev.clientY - dy) / ZOOM + 'px'; };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });
}

// ------------------------------------------------------------------ refresh
/** equipment whose job / level condition no longer matches goes back to the inventory (like the game) */
function unequipLocked() {
  const cid = classIdOf(db, { jobId: S.jobId, trans: S.trans });
  const off = [];
  for (const [slot, uidv] of Object.entries(S.equipped)) {
    const x = invItem(uidv), it = x && db.equip.items[x.id];
    if (!it) { delete S.equipped[slot]; continue; }
    const u = itemUsableBy(db.equip, it, cid, S.baseLv);
    if (!u.ok) { delete S.equipped[slot]; off.push(`${itemLabel(x)} (${u.reason})`); }
  }
  if (off.length) notice('ถอดเก็บเข้า Inventory: ' + off.join(', '));
}
function notice(t) {
  const el = document.createElement('div');
  el.className = 'notice'; el.textContent = t;
  document.body.append(el);
  setTimeout(() => el.remove(), 5000);
}
/** 3rd class (JOBL_THIRD) or the expanded classes that change at Base Lv 99: Rebellion, Kagerou / Oboro, Star Emperor, Soul Reaper */
function isThirdJob() {
  const j = db.status.jobs.find((x) => x.id === S.jobId);
  if (!j || j.traits) return false;
  const mapid = db.equip.jobs?.[classIdOf(db, { jobId: S.jobId, trans: S.trans })]?.mapid ?? 0;
  return !!(mapid & 0x1000) || /Rebellion|Kagerou|Oboro|Star Emperor|Soul Reaper/i.test(j.name);
}
function refresh() {
  // 3rd jobs: only the line that went through the high (transcendent) classes; special jobs have no trans version
  S.trans = !!db.status.jobs.find((j) => j.id === S.jobId)?.transClass;
  if (db.status.jobs.find((j) => j.id === S.jobId)?.traits && S.baseLv < 200) S.baseLv = 200;   // a 4th job is at least Base Lv 200
  else if (isThirdJob() && S.baseLv < 99) S.baseLv = 99;                                            // 3rd jobs (and the expanded ones) from Base Lv 99
  pruneSkills();
  unequipLocked();
  compute();
  // levels are clamped by the job: show what the calculator used
  S.baseLv = build.status.baseLv; S.jobLv = build.status.jobLv;
  bindTop(); renderSkills(); renderStatus(); renderEquip(); renderEqStat(); renderInv(); renderCraft(); renderBuffs(); renderDamage();
  save();
}
$('loading').hidden = true; $('app').hidden = false; fitPage();
refresh();
