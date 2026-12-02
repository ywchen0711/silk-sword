// 絹上劍: a small RPG scene painted like a Song-dynasty scroll. One village to walk (painted map, walkable shapes in
// data.js), people to talk to, and a turn-based fight in the manner of the old Chinese RPGs.
import { MAP, FIELD, CAST, PARTY, FOES } from './data.js';

const W = 960, H = 540;
const cv = document.getElementById('cv'), g = cv.getContext('2d');
const ui = document.getElementById('ui'), stage = document.getElementById('stage');

// ---------- the stage fits the window, letterboxed ----------
function fit() {
  const s = Math.min(innerWidth / W, innerHeight / H);
  stage.style.transform = `translate(${-W * s / 2}px, ${-H * s / 2}px) scale(${s})`;
}
addEventListener('resize', fit); fit();

// ---------- pictures ----------
const img = {};
function load(name, src) {
  return new Promise((res) => { const i = new Image(); i.onload = () => { img[name] = i; res(); }; i.onerror = () => res(); i.src = src; });
}
async function loadAll() {
  const jobs = [load('village', 'art/game/village.jpg'), load('field', 'art/game/field.jpg')];
  for (const id of Object.keys(CAST)) {
    for (const v of ['front', 'side', 'back']) jobs.push(load(`${id}_${v}`, `art/game/${id}_${v}.png`));
    jobs.push(load(`${id}_face`, `art/game/${id}_face.jpg`));
  }
  await Promise.all(jobs);
}

// ---------- the silk: grain and a darkened edge laid over everything, like an old painting ----------
const silk = document.createElement('canvas'); silk.width = W; silk.height = H;
(function weave() {
  const s = silk.getContext('2d'), d = s.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      // threads: faint horizontal and vertical lines, and noise
      const v = 236 + ((y % 3 === 0) ? -6 : 0) + ((x % 4 === 0) ? -4 : 0) + (Math.random() * 14 - 7);
      d.data[i] = v; d.data[i + 1] = v - 6; d.data[i + 2] = v - 18; d.data[i + 3] = 255;
    }
  }
  s.putImageData(d, 0, 0);
  const r = s.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.62);
  r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(1, 'rgba(120,90,55,0.55)');
  s.fillStyle = r; s.fillRect(0, 0, W, H);
})();
function overSilk() {
  g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(silk, 0, 0); g.restore();
}

// ---------- sound: a plucked string (guqin-ish), made on the spot ----------
let ac = null;
function audio() { if (!ac) { try { ac = new AudioContext(); } catch (e) { /* none */ } } if (ac && ac.state === 'suspended') ac.resume(); return ac; }
function pluck(freq, vol = 0.12, len = 1.6) {
  const a = ac; if (!a) return;
  const t = a.currentTime, o = a.createOscillator(), o2 = a.createOscillator(), f = a.createBiquadFilter(), v = a.createGain();
  o.type = 'triangle'; o.frequency.value = freq; o2.type = 'sine'; o2.frequency.value = freq * 2.01;
  f.type = 'lowpass'; f.frequency.setValueAtTime(freq * 6, t); f.frequency.exponentialRampToValueAtTime(freq * 1.5, t + len);
  v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(vol, t + 0.01); v.gain.exponentialRampToValueAtTime(0.0008, t + len);
  o.connect(f); o2.connect(f); f.connect(v); v.connect(a.destination);
  o.start(t); o2.start(t); o.stop(t + len); o2.stop(t + len);
}
const SCALE = [196, 220, 262, 294, 330, 392, 440, 523];   // a pentatonic run
let tune = null;
function music(on, fast = false) {
  clearInterval(tune); tune = null;
  if (!on) return;
  tune = setInterval(() => {
    if (!ac || Math.random() < (fast ? 0.15 : 0.45)) return;
    pluck(SCALE[Math.floor(Math.random() * SCALE.length)] * (fast ? 0.5 : 1), fast ? 0.1 : 0.06, fast ? 0.8 : 2.4);
  }, fast ? 260 : 620);
}
function drum() {
  const a = ac; if (!a) return;
  const t = a.currentTime, o = a.createOscillator(), v = a.createGain();
  o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
  v.gain.setValueAtTime(0.4, t); v.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
  o.connect(v); v.connect(a.destination); o.start(t); o.stop(t + 0.3);
}

// ---------- input: keys, and taps on the stage ----------
const keys = new Set();
let pressed = null;          // a waiting promise's resolver for "next" (Space, Enter, a tap)
let act = false;             // the talk key was pressed on the map (kept until the next frame reads it)
addEventListener('keydown', (e) => {
  audio();
  keys.add(e.key.toLowerCase());
  if (![' ', 'enter', 'z'].includes(e.key.toLowerCase())) return;
  e.preventDefault();
  if (pressed) { const p = pressed; pressed = null; p(); } else if (!e.repeat) act = true;
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
let tap = null;              // the last tap on the map, in stage pixels
cv.addEventListener('pointerdown', (e) => {
  audio();
  const r = cv.getBoundingClientRect();
  tap = { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  if (pressed) { const p = pressed; pressed = null; p(); tap = null; }
});
const next = () => new Promise((res) => { pressed = res; });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- the page's HTML parts ----------
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function clearUI() { ui.innerHTML = ''; }

// one line of dialogue (or narration when no speaker), shown a character at a time; resolves when dismissed
async function say(who, text) {
  const box = el('div', 'talk' + (who ? '' : ' narr'));
  if (who) {
    const face = el('div', 'face'); const c = CAST[who];
    if (img[`${who}_face`]) face.style.backgroundImage = `url(${img[`${who}_face`].src})`;
    box.append(face);
    const b = el('div', 'body'); b.append(el('div', 'name', c.name)); b.append(el('div', 'text')); box.append(b);
  } else box.append(el('div', 'text'));
  const t = box.querySelector('.text'), more = el('div', 'more', '▼');
  ui.append(box);
  let shown = 0, done = false;
  const skip = new Promise((res) => { box.onclick = () => res('tap'); });
  pluck(who ? 330 : 262, 0.05, 1.2);
  // the typing can be hurried by a tap or key
  await Promise.race([
    (async () => { while (shown < text.length && !done) { shown++; t.textContent = text.slice(0, shown); await wait(28); } })(),
    Promise.race([skip, next()]),
  ]);
  done = true; t.textContent = text; box.append(more);
  pressed = null;
  await Promise.race([new Promise((res) => { box.onclick = res; }), next()]);
  pressed = null;
  box.remove();
}

// a list of choices; resolves with the index picked
function choose(items, { x = 40, y = 40, tip = '' } = {}) {
  return new Promise((res) => {
    const m = el('div', 'menu'); m.style.left = x + 'px'; m.style.top = y + 'px';
    let at = items.findIndex((i) => !i.disabled);
    const bs = items.map((it, k) => {
      const b = el('button', '', it.label); b.disabled = !!it.disabled;
      b.onclick = (e) => { e.stopPropagation(); finish(k); };
      b.onmouseenter = () => { at = k; mark(); };
      m.append(b); return b;
    });
    if (tip) m.append(el('div', 'tip', tip));
    const mark = () => bs.forEach((b, k) => b.classList.toggle('on', k === at));
    const onKey = (e) => {
      const k = e.key.toLowerCase();
      if (k === 'arrowdown' || k === 's') { do at = (at + 1) % items.length; while (items[at].disabled); mark(); }
      if (k === 'arrowup' || k === 'w') { do at = (at + items.length - 1) % items.length; while (items[at].disabled); mark(); }
      if (k === ' ' || k === 'enter' || k === 'z') { e.preventDefault(); e.stopImmediatePropagation(); finish(at); }
      if ((k === 'escape' || k === 'x') && items.back != null) finish(items.back);
    };
    function finish(k) { removeEventListener('keydown', onKey, true); m.remove(); pluck(392, 0.05, 0.6); res(k); }
    addEventListener('keydown', onKey, true);
    mark(); ui.append(m);
  });
}

// ---------- shapes: where feet may stand ----------
function inPoly(x, y, p) {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const free = (x, y) => MAP.walk.some((p) => inPoly(x, y, p)) && !MAP.block.some((p) => inPoly(x, y, p));

// ---------- people on the map ----------
// a figure: painted views (front, side looking left, back), a size, where it stands and which way it looks
function figure(id, x, y, dir = 'down') { return { id, x, y, dir, walk: 0, moving: false }; }
const scaleAt = (y) => MAP.near[0] + (MAP.near[1] - MAP.near[0]) * Math.max(0, Math.min(1, (y - MAP.far) / (MAP.h - MAP.far)));

function drawFigure(f, ox, oy, t) {
  const view = f.dir === 'up' ? 'back' : (f.dir === 'left' || f.dir === 'right') ? 'side' : 'front';
  const pic = img[`${f.id}_${view}`]; if (!pic) return;
  const h = CAST[f.id].h * scaleAt(f.y), w = pic.width * h / pic.height;
  const x = f.x - ox, y = f.y - oy;
  // a wash of ink under the feet
  g.save(); g.globalAlpha = 0.22; g.fillStyle = '#3a3026';
  g.beginPath(); g.ellipse(x, y, w * 0.38, h * 0.06, 0, 0, Math.PI * 2); g.fill(); g.restore();
  // walking: a bob and a sway; standing: breathing
  const step = f.moving ? f.walk : 0;
  const bob = f.moving ? -Math.abs(Math.sin(step)) * h * 0.045 : Math.sin(t * 2 + f.x) * h * 0.004;
  const sway = f.moving ? Math.sin(step) * 0.045 : 0;
  g.save(); g.translate(x, y + bob); g.rotate(sway);
  if (f.dir === 'right') g.scale(-1, 1);       // the side views look left
  g.drawImage(pic, -w / 2, -h, w, h);
  g.restore();
}

// ---------- the map ----------
const hero = figure('hero', MAP.start[0], MAP.start[1], 'up');
const follower = figure('girl', 0, 0);
const trail = [];
const npcs = MAP.npcs.map((n) => Object.assign(figure(n.id, n.x, n.y, n.dir), { talk: n.talk }));
const S = { joined: false, metOld: false, metGirl: false, fought: false };
let cam = { x: 0, y: 0 }, target = null, busy = false;

function camera() {
  cam.x = Math.max(0, Math.min(MAP.w - W, hero.x - W / 2));
  cam.y = Math.max(0, Math.min(MAP.h - H, hero.y - H * 0.58));
}

function drawMap(t) {
  g.fillStyle = '#e9dcc3'; g.fillRect(0, 0, W, H);
  if (img.village) g.drawImage(img.village, -cam.x, -cam.y, MAP.w, MAP.h);
  const all = [...npcs.filter((n) => !(n.id === 'girl' && S.joined)), hero];
  if (S.joined) all.push(follower);
  all.sort((a, b) => a.y - b.y).forEach((f) => drawFigure(f, cam.x, cam.y, t));
  // a hint of where to go next, a red dot like a seal's mark
  if (target) {
    g.save(); g.globalAlpha = 0.5; g.strokeStyle = '#a8402e'; g.lineWidth = 2;
    g.beginPath(); g.ellipse(target.x - cam.x, target.y - cam.y, 14, 5, 0, 0, Math.PI * 2); g.stroke(); g.restore();
  }
  overSilk();
  if (DEBUG) debugShapes();
}

function stepMap(dt) {
  let dx = 0, dy = 0;
  if (keys.has('arrowleft') || keys.has('a')) dx--;
  if (keys.has('arrowright') || keys.has('d')) dx++;
  if (keys.has('arrowup') || keys.has('w')) dy--;
  if (keys.has('arrowdown') || keys.has('s')) dy++;
  if (dx || dy) target = null;
  if (tap && !busy) {
    const p = { x: tap.x + cam.x, y: tap.y + cam.y }; tap = null;
    // a tap on someone: walk over and talk
    const who = npcs.find((n) => !(n.id === 'girl' && S.joined) && Math.abs(n.x - p.x) < 40 && p.y < n.y + 10 && p.y > n.y - CAST[n.id].h * scaleAt(n.y));
    target = who ? { x: who.x + (hero.x < who.x ? -50 : 50), y: who.y + 6, who } : p;
  }
  if (target && !dx && !dy) {
    const tx = target.x - hero.x, ty = target.y - hero.y, d = Math.hypot(tx, ty);
    if (d < 6) { const who = target.who; target = null; if (who) { face(hero, who); return who; } }
    else { dx = tx / d; dy = ty / d; }
  }
  const len = Math.hypot(dx, dy);
  hero.moving = len > 0;
  if (!len) return null;
  const sp = 190 * dt * scaleAt(hero.y);
  const mx = dx / len * sp, my = dy / len * sp;
  const before = { x: hero.x, y: hero.y };
  if (free(hero.x + mx, hero.y + my)) { hero.x += mx; hero.y += my; }
  else if (free(hero.x + mx, hero.y)) hero.x += mx;
  else if (free(hero.x, hero.y + my)) hero.y += my;
  else if (target) target = null;          // walked into a wall: give up the tap
  hero.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
  const moved = Math.hypot(hero.x - before.x, hero.y - before.y);
  hero.walk += moved * 0.09;
  if (moved > 0) {
    trail.unshift({ x: hero.x, y: hero.y, dir: hero.dir });
    if (trail.length > 400) trail.length = 400;
    // the follower keeps about 60 px behind
    let acc = 0, k = 0;
    for (; k < trail.length - 1 && acc < 60; k++) acc += Math.hypot(trail[k].x - trail[k + 1].x, trail[k].y - trail[k + 1].y);
    const p = trail[k]; follower.moving = true; follower.walk += moved * 0.09;
    Object.assign(follower, { x: p.x, y: p.y, dir: p.dir });
  } else follower.moving = false;
  return null;
}
function face(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  a.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down');
}
// the "talk" key: whoever stands right in front of the hero
function inFront() {
  return npcs.find((n) => !(n.id === 'girl' && S.joined) && Math.hypot(n.x - hero.x, n.y - hero.y) < 80);
}

// ---------- the story ----------
async function talkTo(n) {
  busy = true; hero.moving = false; follower.moving = false;
  face(hero, n); face(n, hero);
  await n.talk(S, say);
  n.dir = MAP.npcs.find((m) => m.id === n.id).dir;
  // she joins: from where she stood, she falls in behind
  if (n.id === 'girl' && S.joined) {
    Object.assign(follower, { x: n.x, y: n.y, dir: n.dir });
    trail.length = 0;
    for (let k = 0; k <= 30; k++) trail.push({ x: hero.x + (n.x - hero.x) * k / 30, y: hero.y + (n.y - hero.y) * k / 30, dir: hero.dir });
  }
  busy = false;
  keys.clear();
}
async function spotEvents() {
  for (const s of MAP.spots) {
    if (s.done || Math.hypot(hero.x - s.x, hero.y - s.y) > s.r) continue;
    if (s.when && !s.when(S)) {
      if (s.refuse && !s.refused) { s.refused = true; busy = true; hero.moving = false; await s.refuse(S, say); busy = false; keys.clear(); }
      continue;
    }
    s.done = true; busy = true; hero.moving = false; follower.moving = false;
    // a run that ends in false can happen again (a lost fight)
    if (await s.run(S, say, { battle, ending }) === false) { s.done = false; s.refused = true; }
    busy = false; keys.clear();
  }
  for (const s of MAP.spots) if (s.refused && Math.hypot(hero.x - s.x, hero.y - s.y) > s.r + 40) s.refused = false;
}

// ---------- the fight ----------
async function battle() {
  mode = 'battle'; music(true, true); drum();
  const party = PARTY.filter((p) => p.id === 'hero' || S.joined).map((p) => ({ ...p, hp: p.max, mp: p.mmax, guard: false }));
  const foes = FOES.map((f) => ({ ...f, hp: f.max }));
  const pos = (u) => u.side === 'foe'
    ? { x: 250 - u.slot * 40, y: 330 + u.slot * 110 }
    : { x: 690 + u.slot * 60, y: 310 + u.slot * 120 };
  party.forEach((u, i) => Object.assign(u, { side: 'pc', slot: i, dx: 0, flash: 0 }));
  foes.forEach((u, i) => Object.assign(u, { side: 'foe', slot: i, dx: 0, flash: 0 }));
  let items = 3, log = '';
  BAT = { party, foes, pos, get log() { return log; } };

  const gauges = el('div', 'party'); const logEl = el('div', 'log');
  const showGauges = (turn) => {
    gauges.innerHTML = '';
    party.forEach((u) => {
      const c = el('div', 'pc' + (u === turn ? ' turn' : ''));
      c.innerHTML = `<div class="n">${CAST[u.id].name}</div>氣血 ${u.hp}/${u.max}<div class="bar"><i style="width:${100 * u.hp / u.max}%"></i></div>` +
        (u.mmax ? `真元 ${u.mp}/${u.mmax}<div class="bar mp"><i style="width:${100 * u.mp / u.mmax}%"></i></div>` : '');
      gauges.append(c);
    });
  };
  const say2 = (s) => { log = s; logEl.textContent = s; logEl.style.display = s ? '' : 'none'; };
  ui.append(gauges, logEl); say2('狐妖現身！');
  await wait(900);

  const popAt = (u, n, heal) => {
    const p = pos(u), e = el('div', 'pop' + (heal ? ' heal' : ''), (heal ? '+' : '') + n);
    e.style.left = p.x + 'px'; e.style.top = (p.y - 190) + 'px'; ui.append(e); setTimeout(() => e.remove(), 1000);
  };
  const hurt = (u, n) => {
    if (u.guard) n = Math.ceil(n / 2);
    u.hp = Math.max(0, u.hp - n); u.flash = 1; popAt(u, n); drum();
  };
  const lunge = async (u, toward) => {
    const dir = toward.side === 'foe' ? -1 : 1;
    for (let k = 0; k < 8; k++) { u.dx += dir * 14; await wait(16); }
    await wait(90);
    for (let k = 0; k < 8; k++) { u.dx -= dir * 14; await wait(16); }
  };
  const alive = (l) => l.filter((u) => u.hp > 0);

  while (alive(party).length && alive(foes).length) {
    // the party's turn: one order each
    for (const u of party) {
      if (u.hp <= 0 || !alive(foes).length) continue;
      u.guard = false; showGauges(u); say2(`${CAST[u.id].name}——`);
      let done = false;
      while (!done) {
        const skills = u.skills || [];
        const k = await choose([
          { label: '攻擊' }, { label: '仙術', disabled: !skills.length }, { label: '物品', disabled: !items }, { label: '防禦' }, { label: '逃跑' },
        ], { x: 395, y: 275 });
        if (k === 0) {
          const t = await pickFoe(foes); if (!t) continue;
          say2(`${CAST[u.id].name}出手！`); await lunge(u, t);
          hurt(t, Math.round(u.atk * (0.85 + Math.random() * 0.3))); done = true;
        } else if (k === 1) {
          const list = skills.map((s) => ({ label: `${s.name}　${s.mp}`, disabled: u.mp < s.mp }));
          list.push({ label: '返回' }); list.back = list.length - 1;
          const j = await choose(list, { x: 395, y: 240, tip: skills.map((s) => s.tip).join('；') });
          if (j === list.length - 1 || j < 0) continue;
          const s = skills[j];
          if (s.kind === 'heal') {
            const t = await pickAlly(party); if (!t) continue;
            u.mp -= s.mp; say2(`${CAST[u.id].name}：${s.name}！`); await wait(300);
            const n = Math.min(t.max - t.hp, s.power); t.hp += n; popAt(t, n, true); pluck(523, 0.1, 1.5);
          } else if (s.kind === 'all') {
            u.mp -= s.mp; say2(`${CAST[u.id].name}：${s.name}！`); await lunge(u, foes[0]);
            for (const t of alive(foes)) hurt(t, Math.round(s.power * (0.9 + Math.random() * 0.2)));
          } else {
            const t = await pickFoe(foes); if (!t) continue;
            u.mp -= s.mp; say2(`${CAST[u.id].name}：${s.name}！`); await lunge(u, t);
            hurt(t, Math.round(s.power * (0.9 + Math.random() * 0.2)));
          }
          done = true;
        } else if (k === 2) {
          const t = await pickAlly(party); if (!t) continue;
          items--; const n = Math.min(t.max - t.hp, 50); t.hp += n; popAt(t, n, true);
          say2(`金創藥（剩 ${items}）`); done = true;
        } else if (k === 3) {
          u.guard = true; say2(`${CAST[u.id].name}凝神防禦。`); done = true;
        } else if (k === 4) {
          say2('狐妖擋住了退路，逃不掉！'); await wait(900); done = true;
        }
        showGauges(u); await wait(650);
      }
    }
    // the foes' turn
    for (const f of foes) {
      if (f.hp <= 0 || !alive(party).length) continue;
      showGauges(null);
      const targets = alive(party);
      if (f.skill && Math.random() < f.skill.chance) {
        say2(`${f.name}：${f.skill.name}！`); await lunge(f, targets[0]);
        for (const t of targets) hurt(t, Math.round(f.skill.power * (0.85 + Math.random() * 0.3)));
      } else {
        const t = targets[Math.floor(Math.random() * targets.length)];
        say2(`${f.name}撲向${CAST[t.id].name}！`); await lunge(f, t);
        hurt(t, Math.round(f.atk * (0.85 + Math.random() * 0.3)));
      }
      showGauges(null); await wait(700);
    }
  }
  const won = alive(party).length > 0;
  say2(won ? '狐妖敗走。' : '眼前一黑……');
  await wait(1400);
  clearUI(); BAT = null; mode = 'map'; music(true);
  if (!won) { party.forEach((u) => { u.hp = u.max; }); }
  return won;
}
// pick a target with the arrow keys or a tap on it
function pickFoe(foes) {
  const l = foes.filter((f) => f.hp > 0);
  if (l.length === 1) return Promise.resolve(l[0]);
  return choose([...l.map((f) => ({ label: f.name })), { label: '返回' }], { x: 395, y: 275 }).then((k) => l[k] || null);
}
function pickAlly(party) {
  const l = party.filter((u) => u.hp > 0);
  return choose([...l.map((u) => ({ label: CAST[u.id].name })), { label: '返回' }], { x: 395, y: 275 }).then((k) => l[k] || null);
}

// a figure washed with vermilion (a hit), drawn off-stage so only the figure's own pixels are coloured
const tint = document.createElement('canvas');
function tinted(pic, k) {
  tint.width = pic.width; tint.height = pic.height;
  const c = tint.getContext('2d');
  c.drawImage(pic, 0, 0);
  c.globalCompositeOperation = 'source-atop'; c.globalAlpha = k * 0.6; c.fillStyle = '#a8402e'; c.fillRect(0, 0, pic.width, pic.height);
  return tint;
}

function drawBattle(t) {
  g.fillStyle = '#e9dcc3'; g.fillRect(0, 0, W, H);
  if (img.field) {
    const s = Math.max(W / img.field.width, H / img.field.height);
    g.drawImage(img.field, (W - img.field.width * s) / 2, (H - img.field.height * s) / 2, img.field.width * s, img.field.height * s);
  }
  const { party, foes, pos } = BAT;
  [...foes, ...party].sort((a, b) => pos(a).y - pos(b).y).forEach((u) => {
    if (u.hp <= 0 && u.side === 'foe') return;
    const p = pos(u), pic = img[`${u.id}_side`]; if (!pic) return;
    const h = (u.side === 'foe' ? u.h : CAST[u.id].h) * 1.45, w = pic.width * h / pic.height;
    g.save(); g.globalAlpha = 0.22; g.fillStyle = '#3a3026';
    g.beginPath(); g.ellipse(p.x + u.dx, p.y, w * 0.4, h * 0.06, 0, 0, Math.PI * 2); g.fill(); g.restore();
    g.save();
    const shake = u.flash > 0 ? Math.sin(t * 80) * 6 * u.flash : 0;
    g.translate(p.x + u.dx + shake, p.y + Math.sin(t * 2.4 + u.slot) * 2);
    if (u.side === 'foe') g.scale(-1, 1);     // foes face right, toward the party
    if (u.hp <= 0) { g.globalAlpha = 0.45; g.rotate(u.side === 'pc' ? -1.2 : 1.2); }
    g.drawImage(u.flash > 0 ? tinted(pic, u.flash) : pic, -w / 2, -h, w, h);
    g.restore();
    u.flash = Math.max(0, u.flash - 0.04);
  });
  overSilk();
}

// ---------- endings and the title ----------
async function ending() {
  mode = 'card'; music(false);
  const c = el('div', 'card', '<b>絹上劍</b><div>柳渡村的夜，又安靜了下來。<br>但狐妖逃往的北山上，還有更深的事。</div><small>試作樣本到此為止 · 點一下重新開始</small>');
  clearUI(); ui.append(c);
  await new Promise((res) => { c.onclick = res; pressed = res; });
  location.reload();
}

async function title() {
  mode = 'title';
  const t = el('div', 'title', '<h1>絹上劍</h1><div class="seal">宋畫試作</div><button class="go">入　畫</button><div class="hint">方向鍵或點地面行走 · 空白鍵／點人物交談</div>');
  ui.append(t);
  await new Promise((res) => { t.querySelector('.go').onclick = res; pressed = res; });
  audio(); clearUI(); pressed = null;
  mode = 'map'; music(true);
  busy = true;
  for (const line of MAP.intro) await say(null, line);
  busy = false;
}

// ---------- the loop ----------
let mode = 'loading', BAT = null, last = performance.now();
const DEBUG = new URLSearchParams(location.search).has('debug');
function debugShapes() {
  g.save(); g.lineWidth = 2;
  for (const [list, col] of [[MAP.walk, '#2a7'], [MAP.block, '#c33']]) {
    g.strokeStyle = col;
    for (const p of list) { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x - cam.x, y - cam.y) : g.moveTo(x - cam.x, y - cam.y))); g.closePath(); g.stroke(); }
  }
  g.fillStyle = '#000'; g.font = '16px monospace'; g.fillText(`${Math.round(hero.x)},${Math.round(hero.y)}`, 10, 20);
  g.restore();
}
async function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = now / 1000;
  if (mode === 'map' || mode === 'title' || mode === 'card') {
    if (mode === 'map' && !busy) {
      const who = stepMap(dt);
      if (who) talkTo(who);
      else if (act && inFront()) { act = false; talkTo(inFront()); }
      else spotEvents();
    }
    act = false;
    camera(); drawMap(t);
  } else if (mode === 'battle' && BAT) { act = false; drawBattle(t); }
  requestAnimationFrame(frame);
}

(async () => {
  g.fillStyle = '#e9dcc3'; g.fillRect(0, 0, W, H);
  await loadAll();
  camera();
  requestAnimationFrame(frame);
  await title();
  window.T = { S, hero, MAP, battle };   // for tests
})();
