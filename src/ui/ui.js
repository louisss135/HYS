// DOM UI: main menu, HUD (prompt, toasts, feed, stats, hotbar, clock), speech bubbles, pause, settings, about, inventory.
import * as THREE from 'three';
import { Settings, saveSettings, Progress, resetProgress } from '../core/settings.js';
import { G, applyQuality } from '../render/renderer.js';
import { ITEM_INFO } from '../chars/items.js';

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};

export const UI = {
  root: null,
  layers: {},
  bubbles: new Map(),
  state: 'menu',
  handlers: {},
  init(handlers) {
    this.handlers = handlers;
    this.root = $('#ui');
    for (const n of ['hud', 'bubbles', 'menu', 'panel', 'fade']) {
      const l = el('div', 'layer ' + (n === 'panel' ? 'panels' : n));
      this.root.appendChild(l);
      this.layers[n] = l;
    }
    this.layers.fade.style.cssText = 'background:#000;opacity:0;transition:opacity .6s;pointer-events:none';
    this.buildHud();
  },
  // ------------------------------------------------ menu
  showMenu() {
    this.state = 'menu';
    const m = this.layers.menu;
    m.innerHTML = '';
    m.className = 'layer menu';
    m.style.display = 'flex';
    this.layers.hud.style.display = 'none';
    const logo = el('div', 'logo display', '<div class="flame"></div><div class="l1">HELL YEAH</div><div class="l2">SIMULATOR</div>');
    m.appendChild(logo);
    const items = [['PLAY', () => this.handlers.play()], ['SETTINGS', () => this.showSettings()], ['ABOUT', () => this.showAbout()]];
    for (const [label, fn] of items) {
      const b = el('button', 'mbtn display', label);
      b.onclick = () => {
        this.handlers.click && this.handlers.click();
        fn();
      };
      b.onmouseenter = () => this.handlers.hover && this.handlers.hover();
      m.appendChild(b);
    }
    m.appendChild(el('div', 'tagline', 'Beer. Bikes. Bonfires. Monster trucks. Dinosaurs.<br>The most ridiculously entertaining place on Earth.'));
    m.appendChild(el('div', 'ver', 'v0.5 · all systems loud'));
  },
  hideMenu() {
    this.layers.menu.style.display = 'none';
    this.layers.menu.innerHTML = '';
  },
  // ------------------------------------------------ panels
  closePanel() {
    this.layers.panel.innerHTML = '';
    if (this.onPanelClose) {
      const f = this.onPanelClose;
      this.onPanelClose = null;
      f();
    }
  },
  panel(html, onClose) {
    this.layers.panel.innerHTML = '';
    const p = el('div', 'panel', html);
    this.layers.panel.appendChild(p);
    this.onPanelClose = onClose || null;
    return p;
  },
  showSettings(fromPause) {
    const q = Settings;
    const p = this.panel(`
      <h2 class="display">Settings</h2>
      <h3 class="display">Audio</h3>
      <div class="row"><label>Master volume</label><input type="range" min="0" max="1" step="0.05" data-k="master" value="${q.master}"></div>
      <div class="row"><label>Music</label><input type="range" min="0" max="1" step="0.05" data-k="music" value="${q.music}"></div>
      <div class="row"><label>Effects</label><input type="range" min="0" max="1" step="0.05" data-k="sfx" value="${q.sfx}"></div>
      <h3 class="display">Graphics</h3>
      <div class="row"><label>Quality</label><select data-k="quality">${['low', 'medium', 'high', 'ultra'].map((v) => `<option ${v === q.quality ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="row"><label>Shadows</label><input type="checkbox" data-k="shadows" ${q.shadows ? 'checked' : ''}></div>
      <div class="row"><label>Bloom</label><input type="checkbox" data-k="bloom" ${q.bloom ? 'checked' : ''}></div>
      <div class="row"><label>Field of view</label><input type="range" min="60" max="100" step="1" data-k="fov" value="${q.fov}"></div>
      <div class="row"><label>Show FPS</label><input type="checkbox" data-k="showFps" ${q.showFps ? 'checked' : ''}></div>
      <div class="row"><label>Fullscreen</label><button class="btn ghost" style="margin:0;font-size:15px;padding:6px 14px" data-fs>Toggle</button></div>
      <h3 class="display">Controls</h3>
      <div class="row"><label>Mouse sensitivity</label><input type="range" min="0.2" max="3" step="0.05" data-k="sensitivity" value="${q.sensitivity}"></div>
      <div class="row"><label>Invert Y</label><input type="checkbox" data-k="invertY" ${q.invertY ? 'checked' : ''}></div>
      <div class="keys" style="margin-top:12px">
        <span><span class="kbd">W A S D</span></span><span>Move</span>
        <span><span class="kbd">SHIFT</span></span><span>Sprint</span>
        <span><span class="kbd">SPACE</span></span><span>Jump / Handbrake</span>
        <span><span class="kbd">E</span></span><span>Interact / Enter vehicle</span>
        <span><span class="kbd">F</span></span><span>Use selected item / Punch</span>
        <span><span class="kbd">1-5</span> / wheel</span><span>Select item</span>
        <span><span class="kbd">G</span></span><span>Drop item</span>
        <span><span class="kbd">TAB</span></span><span>Inventory</span>
        <span><span class="kbd">C</span></span><span>Vehicle camera</span>
        <span><span class="kbd">H</span></span><span>Horn / Shout "HELL YEAH!"</span>
        <span><span class="kbd">ESC</span></span><span>Pause</span>
      </div>
      <button class="btn" data-close>Done</button>
      <button class="btn ghost" data-reset>Reset progress</button>
    `);
    p.querySelectorAll('[data-k]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const k = inp.dataset.k;
        Settings[k] = inp.type === 'checkbox' ? inp.checked : inp.tagName === 'SELECT' ? inp.value : parseFloat(inp.value);
        saveSettings();
        this.handlers.settingsChanged && this.handlers.settingsChanged(k);
      });
      inp.addEventListener('change', () => inp.dispatchEvent(new Event('input')));
    });
    p.querySelector('[data-fs]').onclick = () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
      else document.exitFullscreen && document.exitFullscreen();
    };
    p.querySelector('[data-close]').onclick = () => this.closePanel();
    p.querySelector('[data-reset]').onclick = () => {
      resetProgress();
      this.toast('Progress reset', 'Fresh start, rookie.');
    };
  },
  showAbout() {
    const p = this.panel(`
      <h2 class="display">About</h2>
      <p><b>HELL YEAH Simulator</b> is an absurd, loud, first-person sandbox. No story, no checklist: just the most ridiculously entertaining place on Earth.</p>
      <p>Drink at the Saloon, arm-wrestle bikers, ride the mechanical bull, drive monster trucks through the Beast Arena, visit Dino World (and pray nothing escapes), party at Beer Lake, wrench in the Garage District and crash backyard barbecues.</p>
      <p>The world runs on its own: a World Director stages bar fights, races, concerts, derbies, fireworks and the occasional prehistoric incident. Stand still and watch, or jump right in.</p>
      <p style="opacity:.7;margin-top:14px">Everything you see and hear is generated in your browser: no downloads, no servers. Built with WebGL2 + Web Audio.</p>
      <button class="btn" data-close>Back</button>`);
    p.querySelector('[data-close]').onclick = () => this.closePanel();
  },
  showPause() {
    const p = this.panel(`
      <h2 class="display">Paused</h2>
      <p style="opacity:.8">Cash: <b>$${Progress.cash}</b> · HELL YEAH rep: <b>${Progress.hellYeah}</b> · Beers: ${Progress.stats.beers} · Wins: ${Progress.stats.wins}</p>
      <div id="achv" style="margin-top:10px;font-size:14px;max-height:180px;overflow:auto"></div>
      <button class="btn" data-resume>Resume</button>
      <button class="btn ghost" data-settings>Settings</button>
      <button class="btn ghost" data-menu>Main menu</button>`);
    const list = p.querySelector('#achv');
    const A = this.handlers.achievements ? this.handlers.achievements() : [];
    list.innerHTML = '<b class="display" style="color:#ffc533">Achievements ' + A.filter((a) => a.done).length + '/' + A.length + '</b><br>' + A.map((a) => `<span style="opacity:${a.done ? 1 : 0.45}">${a.done ? '★' : '☆'} <b>${a.name}</b> — ${a.desc}</span>`).join('<br>');
    p.querySelector('[data-resume]').onclick = () => this.handlers.resume();
    p.querySelector('[data-settings]').onclick = () => this.showSettings(true);
    p.querySelector('[data-menu]').onclick = () => this.handlers.toMenu();
  },
  showInventory(inv, onSelect) {
    const p = this.panel(`<h2 class="display">Inventory</h2><p style="opacity:.8">Cash: <b>$${Progress.cash}</b>. Click an item to select it. Press <span class="kbd">TAB</span> to close.</p><div class="grid"></div><button class="btn" data-close>Close</button>`);
    const g = p.querySelector('.grid');
    p.classList.add('inv');
    inv.forEach((it, i) => {
      const s = el('div', 'slot', it ? `${ITEM_INFO[it.id]?.icon || '?'}<s>${it.n > 1 ? 'x' + it.n : ''}</s>` : '');
      s.title = it ? ITEM_INFO[it.id]?.name : 'Empty';
      s.onclick = () => onSelect(i);
      g.appendChild(s);
    });
    p.querySelector('[data-close]').onclick = () => this.handlers.resume();
  },
  // ------------------------------------------------ HUD
  buildHud() {
    const h = this.layers.hud;
    h.innerHTML = `
      <div class="cross"></div>
      <div class="prompt" style="display:none"></div>
      <div class="feed"></div>
      <div class="clock display"></div>
      <div class="stats"><div class="cash display" style="font-size:22px;color:#ffc533"></div><div class="rep"></div><div>Stamina</div><div class="bar st"><i></i></div><div class="drunkl" style="display:none">Buzz</div><div class="bar dr" style="display:none"><i style="background:#ffc533"></i></div></div>
      <div class="hotbar"></div>
      <div class="mg" style="display:none"></div>
      <div class="speed display" style="display:none"></div>
      <div class="fps" style="position:absolute;left:8px;top:6px;font:12px monospace;opacity:.7"></div>
      <div class="zonebox"></div>
      <div class="toastbox"></div>`;
    this.hud = {
      cross: $('.cross', h),
      prompt: $('.prompt', h),
      feed: $('.feed', h),
      clock: $('.clock', h),
      cash: $('.cash', h),
      rep: $('.rep', h),
      st: $('.bar.st i', h),
      dr: $('.bar.dr i', h),
      drl: $('.drunkl', h),
      drb: $('.bar.dr', h),
      hotbar: $('.hotbar', h),
      mg: $('.mg', h),
      speed: $('.speed', h),
      fps: $('.fps', h),
      zone: $('.zonebox', h),
      toast: $('.toastbox', h),
    };
    h.style.display = 'none';
  },
  showHud(v = true) {
    this.layers.hud.style.display = v ? 'block' : 'none';
  },
  prompt(key, text, sub) {
    const p = this.hud.prompt;
    if (!text) {
      if (p.style.display !== 'none') p.style.display = 'none';
      this.hud.cross.classList.remove('on');
      this._prompt = null;
      return;
    }
    const k = key + text + (sub || '');
    if (this._prompt !== k) {
      p.innerHTML = `<span class="kbd">${key}</span>${text}${sub ? `<div class="sub">${sub}</div>` : ''}`;
      this._prompt = k;
    }
    p.style.display = 'block';
    this.hud.cross.classList.add('on');
  },
  toast(title, sub, dur = 2600) {
    const t = el('div', 'toast display', `${title}${sub ? `<small>${sub}</small>` : ''}`);
    this.hud.toast.innerHTML = '';
    this.hud.toast.appendChild(t);
    clearTimeout(this._tt);
    this._tt = setTimeout(() => t.remove(), dur);
  },
  lockHint(on) {
    if (on === !!this._lh) return;
    if (on) this.layers.hud.appendChild((this._lh = el('div', 'lockhint display', 'Click to take control')));
    else {
      this._lh.remove();
      this._lh = null;
    }
  },
  intro(text, dur = 6000) {
    const d = el('div', 'intro display', text);
    this.layers.hud.appendChild(d);
    setTimeout(() => d.classList.add('out'), dur - 900);
    setTimeout(() => d.remove(), dur);
  },
  feed(text) {
    const d = el('div', '', text);
    this.hud.feed.appendChild(d);
    while (this.hud.feed.children.length > 6) this.hud.feed.firstChild.remove();
    setTimeout(() => d.remove(), 9000);
  },
  zoneName(name) {
    this.hud.zone.innerHTML = '';
    this.hud.zone.appendChild(el('div', 'zone display', name));
  },
  hotbar(inv, sel) {
    const key = JSON.stringify(inv) + sel;
    if (this._hb === key) return;
    this._hb = key;
    this.hud.hotbar.innerHTML = '';
    for (let i = 0; i < 5; i++) {
      const it = inv[i];
      const s = el('div', 'slot' + (i === sel ? ' sel' : ''), `<b>${i + 1}</b>${it ? ITEM_INFO[it.id]?.icon || '?' : ''}${it && it.n > 1 ? `<s>x${it.n}</s>` : ''}`);
      this.hud.hotbar.appendChild(s);
    }
  },
  stats(p, fps) {
    const h = this.hud;
    const cash = '$' + Progress.cash;
    if (h.cash.textContent !== cash) h.cash.textContent = cash;
    const rep = 'HELL YEAH rep: ' + Progress.hellYeah;
    if (h.rep.textContent !== rep) h.rep.textContent = rep;
    h.st.style.width = Math.round(p.stamina * 100) + '%';
    const dk = p.drunk > 0.02;
    h.drl.style.display = h.drb.style.display = dk ? 'block' : 'none';
    if (dk) h.dr.style.width = Math.round(Math.min(1, p.drunk) * 100) + '%';
    const hr = Math.floor(G.time), mn = Math.floor((G.time % 1) * 60);
    const clk = `${((hr + 11) % 12) + 1}:${String(mn).padStart(2, '0')} ${hr < 12 ? 'AM' : 'PM'}`;
    if (h.clock.textContent !== clk) h.clock.textContent = clk;
    h.fps.textContent = Settings.showFps ? fps + ' fps' : '';
  },
  speedo(v) {
    if (!v) {
      this.hud.speed.style.display = 'none';
      return;
    }
    this.hud.speed.style.display = 'block';
    this.hud.speed.innerHTML = `${Math.round(v.speed * 3.6 * 0.62)}<small> MPH</small><br><small>${v.spec.name}</small>`;
  },
  minigame(html) {
    const m = this.hud.mg;
    if (!html) {
      m.style.display = 'none';
      return;
    }
    m.style.display = 'block';
    m.innerHTML = html;
  },
  // ------------------------------------------------ speech bubbles
  bubble(id, text, worldPos, dist) {
    let b = this.bubbles.get(id);
    if (!text) {
      if (b) {
        b.remove();
        this.bubbles.delete(id);
      }
      return;
    }
    if (!b) {
      b = el('div', 'bark');
      this.layers.bubbles.appendChild(b);
      this.bubbles.set(id, b);
    }
    if (b._t !== text) {
      b.textContent = text;
      b._t = text;
    }
    _p.copy(worldPos);
    _p.project(G.camera);
    if (_p.z > 1 || _p.z < -1) {
      b.style.display = 'none';
      return;
    }
    b.style.display = 'block';
    const x = (_p.x * 0.5 + 0.5) * innerWidth, y = (-_p.y * 0.5 + 0.5) * innerHeight;
    const s = Math.max(0.55, Math.min(1.1, 8 / dist));
    b.style.transform = `translate(-50%,-100%) translate(${x}px,${y}px) scale(${s})`;
    b.style.left = '0px';
    b.style.top = '0px';
    b.style.opacity = Math.min(1, (22 - dist) / 6);
  },
  clearBubbles(keep) {
    for (const [id, b] of this.bubbles)
      if (!keep.has(id)) {
        b.remove();
        this.bubbles.delete(id);
      }
  },
  fade(v) {
    this.layers.fade.style.opacity = v;
  },
};
const _p = new THREE.Vector3();
