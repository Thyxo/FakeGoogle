// Relæ-dashboard: kort over relæet (relæet i midten, enheder rundt om), log, rum og show-tjek.
// Læser /status og /status/:rum (relæets dashboard-endpoints) + SSE på det valgte rum.
// Alle kald sender ?c=dashboard, så relæet ikke forveksler dashboardet med Fake Google.
(() => {
  'use strict';
  const C = window.FG_CONFIG || {};
  const RELAY = (C.relay || 'https://relay-production-03f5.up.railway.app').replace(/\/$/, '');
  const $ = (id) => document.getElementById(id);
  const now = () => Date.now();

  // ---------- Indstillinger ----------
  const DEF = {
    room: 'keys', kbdMin: 60, sound: true, vibe: true, dim: false, wake: true, remember: true, word: 'Kaffe', num: '1234',
    checks: { relay: true, app: true, kbd: true, watch: true, fg: true, peek: false, rooms: true, inject: true },
    alarms: { relay: true, watch: true, fg: false, peek: false, app: false, slomo: false },
  };
  const S = (() => {
    try {
      const s = JSON.parse(localStorage.getItem('dash.settings') || '{}');
      return { ...DEF, ...s, checks: { ...DEF.checks, ...(s.checks || {}) }, alarms: { ...DEF.alarms, ...(s.alarms || {}) } };
    } catch (_) { return JSON.parse(JSON.stringify(DEF)); }
  })();
  const save = () => localStorage.setItem('dash.settings', JSON.stringify(S));
  const cleanRoom = (r) => (r || '').replace(/[^a-zA-Z0-9-]/g, '').toLowerCase();
  if (cleanRoom(S.room).length < 3) S.room = 'keys';

  // ---------- Ikoner (24×24, streg) ----------
  const ICONS = {
    hub: '<circle cx="12" cy="12" r="2.2"/><path d="M8 8a5.7 5.7 0 0 0 0 8M16 8a5.7 5.7 0 0 1 0 8M5.2 5.2a9.6 9.6 0 0 0 0 13.6M18.8 5.2a9.6 9.6 0 0 1 0 13.6"/>',
    keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M7.5 14h9"/>',
    phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
    watch: '<rect x="6" y="6" width="12" height="12" rx="3.5"/><path d="M9 6l.8-3.5h4.4L15 6M9 18l.8 3.5h4.4L15 18M12 9.5V12l1.5 1"/>',
    search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>',
    eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    wave: '<path d="M3.5 10v4M7.5 7v10M11.5 4v16M15.5 8v8M19.5 10.5v3"/>',
    list: '<path d="M8.5 6.5h12M8.5 12h12M8.5 17.5h12M4 6.5h.01M4 12h.01M4 17.5h.01"/>',
    grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    cross: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    chev: '<path d="M9 5.5l6.5 6.5L9 18.5"/>',
    bolt: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6l1-8z"/>',
    music: '<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  };
  const svgMarkup = (name) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  function ico(name, color, cls) {
    const e = document.createElement('span');
    e.className = 'ico' + (cls ? ' ' + cls : '');
    e.style.background = color;
    e.innerHTML = svgMarkup(name);
    return e;
  }
  function glyph(name, cls) { const e = document.createElement('span'); e.className = cls || ''; e.innerHTML = svgMarkup(name); return e; }

  // ---------- Enheder ----------
  const num = (v) => (typeof v === 'number' ? v : 0);
  const at = (st, k) => num(st && st[k] && st[k].at);
  const DEVICES = [
    { id: 'kbd', name: 'Tastatur', short: 'Tastatur', icon: 'keyboard', color: '#0a84ff', who: ['Keyboard'],
      fieldAt: (st) => Math.max(at(st, 'keysSeen'), at(st, 'keys'), st.google && /keys|cursor/.test(st.google.via || '') ? num(st.google.at) : 0) },
    { id: 'app', name: 'SecretKeys-app', short: 'App', icon: 'phone', color: '#ff9f0a', who: ['SecretKeys'],
      fieldAt: (st) => Math.max(at(st, 'keysSync'), at(st, 'keysTest'), at(st, 'keysCmd'), at(st, 'lock')) },
    { id: 'watch', name: 'Ur', short: 'Ur', icon: 'watch', color: '#ff375f', who: ['SecretKeysWatch', 'KeysWatch'], poll: true, fieldAt: () => 0 },
    { id: 'fg', name: 'Fake Google', short: 'Fake Google', icon: 'search', color: '#5e5ce6', who: ['browser-ios', 'browser'],
      fieldAt: (st) => Math.max(at(st, 'injectAck'), st.google && !st.google.via ? num(st.google.at) : 0, st.googleLive && !st.keys ? num(st.googleLive.at) : 0) },
    { id: 'peek', name: 'Peek', short: 'Peek', icon: 'eye', color: '#32ade6', who: ['Peek'], fieldAt: () => 0 },
    { id: 'slomo', name: 'Hypnotisk lyd', short: 'Hypnotisk lyd', icon: 'wave', color: '#bf5af2', who: ['Slomo'], fieldAt: (st) => at(st, 'slomo') },
  ];
  const devById = Object.fromEntries(DEVICES.map((d) => [d.id, d]));
  const devOfWho = (w) => DEVICES.find((d) => d.who.includes(w));
  const KNOWN = new Set(DEVICES.flatMap((d) => d.who).concat(['dashboard']));
  const WHO_NAME = { Keyboard: 'Tastatur', SecretKeys: 'App', SecretKeysWatch: 'Ur', KeysWatch: 'Ur', Peek: 'Peek', Slomo: 'Hypnotisk lyd', musik: 'Relæet (musik)',
    'browser-ios': 'Fake Google', browser: 'Browser', dashboard: 'Dashboard' };
  const whoName = (w) => WHO_NAME[w] || w;
  function whoIcon(w) {
    const d = devOfWho(w);
    if (d) return ico(d.icon, d.color);
    if (w === 'dashboard') return ico('hub', '#636366');
    if (w === 'musik') return ico('music', '#ff2d55');
    return ico('bolt', '#48484a');
  }

  // ---------- Hjælpere ----------
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : String(c));
    return e;
  }
  const fill = (el, kids) => { el.replaceChildren(...kids.flat().filter(Boolean)); };
  function ago(t) {
    if (!t) return 'aldrig';
    const s = Math.max(0, Math.round((now() - t) / 1000));
    if (s < 5) return 'lige nu';
    if (s < 60) return `for ${s} s siden`;
    if (s < 3600) return `for ${Math.round(s / 60)} min siden`;
    if (s < 86400) return `for ${Math.round(s / 3600)} t siden`;
    return `for ${Math.round(s / 86400)} d siden`;
  }
  function shortAgo(t) {
    if (!t) return 'aldrig';
    const s = Math.max(0, Math.round((now() - t) / 1000));
    if (s < 10) return 'nu';
    if (s < 60) return `${s} s`;
    if (s < 3600) return `${Math.round(s / 60)} min`;
    if (s < 86400) return `${Math.round(s / 3600)} t`;
    return `${Math.round(s / 86400)} d`;
  }
  const clock = (t) => new Date(t).toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit' });
  const dayClock = (t) => new Date(t).toLocaleString('da-DK', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const id8 = () => Math.random().toString(36).slice(2, 10);

  // Rækker i iOS-stil
  function row(opts) {
    const { icon, title, sub, val, valCls, chevron, onclick, time } = opts;
    const tag = onclick ? 'button' : 'div';
    return h(tag, { class: 'row' + (icon ? ' has-ico' : ''), type: onclick ? 'button' : null, onclick },
      time != null ? h('span', { class: 'time' }, time) : null,
      icon || null,
      h('div', { class: 'grow' }, h('div', { class: 't' }, title), sub ? h('div', { class: 's' }, sub) : null),
      val != null ? h('span', { class: 'val' + (valCls ? ' ' + valCls : '') }, val) : null,
      chevron ? glyph('chev', 'chev') : null);
  }
  const actionRow = (label, onclick, red) => h('button', { class: 'row action' + (red ? ' red' : ''), type: 'button', onclick }, label);

  async function api(path, opt) {
    const sep = path.includes('?') ? '&' : '?';
    const r = await fetch(RELAY + path + sep + 'c=dashboard', { cache: 'no-store', ...opt });
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }
  const post = (room, patch) => api('/r/' + room, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(patch) });

  // ---------- Kode ----------
  async function pinHash(s) {
    if (crypto.subtle) {
      const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('relae:' + s));
      return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
    }
    return 'plain:' + s;
  }
  // SHA-256("relae:2700")
  const GOOD = '561107d857c8760f8f51a20ab005a17b9e8376fd67cbb034406efdf8a2104b25';
  let entered = '';
  function buildPad() {
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'];
    fill($('pad'), keys.map((k) => h('button', {
      type: 'button', class: k === '' ? 'blank' : k === '⌫' ? 'txt' : null,
      onpointerdown: (e) => { e.preventDefault(); unlockAudio(); press(k); },
    }, k === '⌫' ? 'Slet' : k)));
  }
  async function press(k) {
    if (k === '') return;
    if (k === '⌫') entered = entered.slice(0, -1);
    else if (entered.length < 4) entered += k;
    [...$('dots').children].forEach((d, i) => d.classList.toggle('on', i < entered.length));
    if (entered.length === 4) {
      const hsh = await pinHash(entered);
      if (hsh === GOOD || hsh === 'plain:2700') { entered = ''; unlock(true); }
      else {
        $('dots').classList.add('shake');
        if (navigator.vibrate) navigator.vibrate(200);
        setTimeout(() => { $('dots').classList.remove('shake'); entered = ''; [...$('dots').children].forEach((d) => d.classList.remove('on')); }, 420);
      }
    }
  }
  function unlock(fresh) {
    if (fresh) localStorage.setItem('dash.until', String(S.remember ? now() + 7 * 864e5 : 0));
    sessionStorage.setItem('dash.open', '1');
    $('lock').hidden = true; $('app').hidden = false;
    start();
  }
  function lockNow() {
    localStorage.removeItem('dash.until'); sessionStorage.removeItem('dash.open');
    location.reload();
  }

  // ---------- Lyd og vibration ----------
  let actx = null;
  function unlockAudio() {
    try { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (_) {}
  }
  function alarm(text) {
    showBanner(text);
    if (S.vibe && navigator.vibrate) navigator.vibrate([300, 120, 300, 120, 300]);
    if (S.sound && actx) {
      try {
        const t0 = actx.currentTime;
        for (let i = 0; i < 3; i++) {
          const o = actx.createOscillator(), g = actx.createGain();
          o.type = 'square'; o.frequency.value = 880;
          g.gain.setValueAtTime(0.0001, t0 + i * 0.3);
          g.gain.exponentialRampToValueAtTime(0.25, t0 + i * 0.3 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.3 + 0.2);
          o.connect(g).connect(actx.destination); o.start(t0 + i * 0.3); o.stop(t0 + i * 0.3 + 0.22);
        }
      } catch (_) {}
    }
    addLocalLog(text);
  }
  let bannerTimer = 0;
  function showBanner(text) {
    $('banner').textContent = text; $('banner').hidden = false;
    clearTimeout(bannerTimer); bannerTimer = setTimeout(() => { $('banner').hidden = true; }, 8000);
  }

  // ---------- Data ----------
  const D = { relayOk: null, latency: 0, started: 0, statusOk: null, rooms: [], room: null, state: {}, sseOk: false };
  const localLog = [];
  function addLocalLog(text) { localLog.push({ at: now(), who: 'dashboard', rev: 0, fields: { '!': text }, local: true }); if (localLog.length > 30) localLog.shift(); }

  async function poll() {
    const t0 = performance.now();
    try {
      const hd = await api('/health');
      D.latency = Math.round(performance.now() - t0);
      D.relayOk = !!hd.ok; D.started = hd.started || 0;
    } catch (_) { D.relayOk = false; }
    if (D.relayOk) {
      try {
        const [all, one] = await Promise.all([api('/status'), api('/status/' + S.room)]);
        D.statusOk = true;
        D.rooms = all.rooms || [];
        D.room = one.room;
        if (one.room && one.room.state) setState(one.room.state);
      } catch (_) {
        // Ældre relæ uden /status: kun felterne i rummet
        D.statusOk = false;
        try { const r = await api('/r/' + S.room); setState(r.state || {}); } catch (_) {}
        D.room = { id: S.room, listeners: [], seen: {}, log: [], state: D.state };
        D.rooms = [];
      }
    }
    if (D.room) { ingestLog(D.room.log, S.room); pulseNew(D.room.log); }
    render();
  }
  function setState(st) { D.state = st || {}; ingestState(D.state); }

  let es = null;
  function connectSSE() {
    if (es) es.close();
    es = new EventSource(RELAY + '/r/' + S.room + '/events?c=dashboard');
    es.onopen = () => { D.sseOk = true; };
    es.onerror = () => { D.sseOk = false; };
    es.onmessage = (e) => {
      try { const d = JSON.parse(e.data); setState(d.state); schedulePoll(120); } catch (_) {}
    };
  }
  let pollTimer = 0;
  function schedulePoll(ms) {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(async () => { await poll(); schedulePoll(document.hidden ? 10000 : 2000); }, ms);
  }

  // ---------- Enhedsstatus ----------
  function devInfo(d) {
    const r = D.room || { listeners: [], seen: {} };
    const listening = (r.listeners || []).some((l) => d.who.includes(l.who));
    let seenAt = 0, via = '';
    for (const w of d.who) { const s = r.seen && r.seen[w]; if (s && s.at > seenAt) { seenAt = s.at; via = s.via; } }
    const st = D.state || {};
    const fieldAt = d.fieldAt(st);
    const last = Math.max(seenAt, fieldAt);
    const polling = !!(d.poll && seenAt && now() - seenAt < 8000);
    let level = 'off', text = last ? 'Set ' + ago(last) : 'Ikke set', short = shortAgo(last);
    if (listening) { level = 'ok'; text = d.id === 'kbd' ? 'Åben nu' : 'Forbundet nu'; short = d.id === 'kbd' ? 'åben' : 'forbundet'; }
    else if (polling) { level = 'ok'; text = 'Henter nu'; short = 'henter'; }
    else if (d.id === 'kbd' && st.keysSeen && now() - at(st, 'keysSeen') < S.kbdMin * 60000) { level = 'ok'; text = 'Åbnet ' + ago(at(st, 'keysSeen')); }
    else if (d.id === 'app' && st.keysSync) { level = 'ok'; text = 'Indstillinger lagt i rummet ' + ago(at(st, 'keysSync')); }
    else if (last && now() - last < 30 * 60000) level = 'warn';
    const stray = strayDevices().filter((s) => d.who.includes(s.who) && (s.live || s.at > last));
    return { level, text, short, listening, polling, online: listening || polling, last, seenAt, via, stray: stray[0] || null };
  }
  function strayDevices() {
    const out = [];
    for (const r of D.rooms) {
      if (r.id === S.room) continue;
      const lis = new Set((r.listeners || []).map((l) => l.who));
      for (const [w, s] of Object.entries(r.seen || {})) {
        if (w === 'dashboard' || !KNOWN.has(w)) continue;
        if (lis.has(w) || now() - s.at < 30 * 60000) out.push({ room: r.id, who: w, at: s.at, live: lis.has(w) });
      }
    }
    return out;
  }
  function injectInfo() {
    const inj = D.state.inject;
    if (!inj || !inj.at) return null;
    const age = now() - inj.at;
    const acked = D.state.injectAck && D.state.injectAck.id === inj.id;
    return { q: inj.q || '', at: inj.at, age, acked, live: age < 15 * 60000, left: Math.ceil((15 * 60000 - age) / 60000) };
  }

  // ---------- Klar til show ----------
  const CHECK_NAMES = { relay: 'Relæet svarer', app: 'Appen har lagt indstillinger i rummet', kbd: 'Tastaturet åbnet med fuld adgang',
    watch: 'Uret henter', fg: 'Fake Google er åben', peek: 'Peek er forbundet', rooms: 'Ingen enheder i forkerte rum', inject: 'Intet gammelt inject i kø' };
  function checks() {
    const out = [];
    const add = (id, ok, detail) => { if (S.checks[id]) out.push({ id, ok, label: CHECK_NAMES[id], detail }); };
    add('relay', !!D.relayOk, D.relayOk ? `${D.latency} ms` : 'Ingen forbindelse');
    const st = D.state || {};
    add('app', !!st.keysSync, st.keysSync ? shortAgo(at(st, 'keysSync')) : 'Åbn appen');
    const ks = st.keysSeen, kOk = ks && ks.full && now() - num(ks.at) < S.kbdMin * 60000;
    add('kbd', !!kOk, ks ? (ks.full ? shortAgo(ks.at) : 'Fuld adgang mangler') : 'Åbn tastaturet');
    const dv = Object.fromEntries(DEVICES.map((d) => [d.id, devInfo(d)]));
    add('watch', dv.watch.online, dv.watch.online ? 'Henter' : 'Åbn appen på uret');
    add('fg', dv.fg.listening, dv.fg.listening ? 'Forbundet' : '?r=' + S.room);
    add('peek', dv.peek.listening, dv.peek.listening ? 'Forbundet' : 'Åbn Peek');
    const stray = strayDevices();
    add('rooms', !stray.length, stray.length ? stray.map((s) => `${whoName(s.who)} i ${s.room}`).join(', ') : 'Alle i ' + S.room);
    const inj = injectInfo();
    const badInj = inj && inj.live && !inj.acked;
    add('inject', !badInj, badInj ? `«${inj.q}» venter` : 'Tom');
    return out;
  }

  // ---------- Alarm ved udfald ----------
  const prevOnline = {}, offCount = {};
  function watchDropouts() {
    const cur = { relay: !!D.relayOk };
    for (const d of DEVICES) if (d.id !== 'kbd') cur[d.id] = devInfo(d).online;
    for (const [k, on] of Object.entries(cur)) {
      if (on) { offCount[k] = 0; prevOnline[k] = true; continue; }
      offCount[k] = (offCount[k] || 0) + 1;
      if (prevOnline[k] && offCount[k] >= 2) {
        prevOnline[k] = false;
        if (S.alarms[k]) alarm((k === 'relay' ? 'Relæet' : devById[k].name) + ' faldt ud');
      }
    }
  }

  // ---------- Historik ----------
  let HIST = [];
  try { HIST = JSON.parse(localStorage.getItem('dash.hist') || '[]'); } catch (_) { HIST = []; }
  const histKeys = new Set(HIST.map((x) => x.k));
  function histAdd(item) {
    if (!item.text || histKeys.has(item.k)) return;
    histKeys.add(item.k); HIST.push(item);
    HIST.sort((a, b) => a.at - b.at);
    if (HIST.length > 500) HIST.splice(0, HIST.length - 500);
    localStorage.setItem('dash.hist', JSON.stringify(HIST));
  }
  function histFrom(field, v, room) {
    if (!v || typeof v !== 'object' || !v.at) return;
    if (field === 'google' && v.q) {
      const who = v.via === 'keys' ? 'Tastatur' : v.via === 'cursor' ? 'Tastatur (markør)' : v.via === 'dash' ? 'Dashboard' : 'Fake Google';
      histAdd({ k: 'g' + v.at, at: v.at, kind: 'Søgning', text: v.q, who, room });
    } else if (field === 'lock' && v.done && v.digits) {
      histAdd({ k: 'l' + v.at, at: v.at, kind: 'Låseskærm', text: v.digits + (v.text ? ' · ' + v.text : ''), who: 'App', room });
    } else if (field === 'inject' && v.q) {
      histAdd({ k: 'i' + v.at, at: v.at, kind: 'Inject', text: v.q, who: '', room });
    } else if (field === 'music' && v.title) {
      histAdd({ k: 'm' + v.at, at: v.at, kind: 'Sang', text: `${v.title} – ${v.artist || ''}`, who: v.q ? `skrev «${v.q}»` : '', room });
    }
  }
  function ingestState(st) { for (const f of ['google', 'lock', 'inject', 'music']) histFrom(f, st[f], S.room); }
  function ingestLog(log, room) {
    for (const e of log || []) for (const [f, p] of Object.entries(e.fields || {})) {
      if (p === '∅') continue;
      try { histFrom(f, JSON.parse(p), room); } catch (_) {}
    }
  }

  // ---------- Log-tekst ----------
  function parseVal(p) { try { return JSON.parse(p); } catch (_) { return null; } }
  function describe(f, p) {
    if (f === '!') return p;
    if (f === '*') return 'Rummet blev ryddet';
    if (p === '∅') return `${f} slettet`;
    const v = parseVal(p) || {};
    switch (f) {
      case 'googleLive': return v.done ? `Færdig: «${v.q || ''}»` : `Skriver: «${v.q || ''}»`;
      case 'google': return `Søgning: «${v.q || ''}»` + (v.via === 'cursor' ? ' (markør)' : '');
      case 'keys': return (v.done ? 'Færdig: ' : 'Skriver: ') + `«${v.text || ''}»` + (v.real && v.real !== v.text ? ` (tastet ${v.real})` : '');
      case 'keysSeen': return 'Tastaturet åbnet' + (v.full ? '' : ' uden fuld adgang');
      case 'keysSync': return 'Indstillinger synkroniseret';
      case 'keysTest': return 'Test af relæet';
      case 'keysCmd': return v.force != null ? `Force «${v.force}»` : v.ghost != null ? `Spøgelse «${v.ghost}»` : v.insert != null ? `Indsæt «${v.insert}»` : v.arm != null ? (v.arm ? 'Force til' : 'Force fra') : 'Kommando';
      case 'inject': return `Inject «${v.q || ''}»`;
      case 'injectAck': return 'Inject hentet';
      case 'lock': return `Kode ${v.digits || ''}` + (v.text ? ` (${v.text})` : '') + (v.unlocked ? ', låst op' : '');
      case 'dashPing': return 'Ping';
      case 'music': return v.ok === false ? `Ingen sang for «${v.q || ''}»` : v.title ? `Sang: ${v.title} – ${v.artist || ''}` : `Søger sang «${v.q || ''}»`;
      case 'slomo': return `${v.state || 'Status'}` + (v.title ? ` · ${v.title}` : '') + (v.speed ? ` · ${v.speed}×` : '');
      case 'slomoCmd': return (v.reset ? 'Standardlyd' : v.speed != null ? `Fart ${v.speed}×` : '') + (v.play === true ? ' Afspil' : v.play === false ? ' Pause' : '');
      default: return `${f}: ${p.length > 60 ? p.slice(0, 59) + '…' : p}`;
    }
  }
  const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
  const HIDE_LOG = new Set(['dashPing']);
  function logRows(e) {
    return Object.entries(e.fields || {}).filter(([f]) => !HIDE_LOG.has(f)).map(([f, p]) =>
      row({ time: clock(e.at), icon: whoIcon(e.who), title: cap(describe(f, p)), sub: whoName(e.who) }));
  }
  function allLog() {
    const log = ((D.room && D.room.log) || []).concat(localLog);
    return log.sort((a, b) => a.at - b.at);
  }

  // ---------- Flowet: afsender → relæet → modtager ----------
  // Relæet er en postkasse med faste "bokse" (felter). Hver boks har faste afsendere og modtagere.
  const NS = 'http://www.w3.org/2000/svg';
  function s(tag, attrs) { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); return e; }
  const ME = { id: 'dash', name: 'Dig', short: 'Dig (her)', icon: 'hub', color: '#636366', who: ['dashboard'], fieldAt: () => 0 };
  const pick = (id) => (id === 'dash' ? ME : devById[id]);
  const firstText = (st) => {
    const c = [['google', 'q'], ['keys', 'text'], ['googleLive', 'q']].map(([f, k]) => st[f] && st[f][k] ? { v: st[f][k], at: num(st[f].at) } : null).filter(Boolean);
    c.sort((a, b) => b.at - a.at);
    return c[0] ? c[0].v : '';
  };
  const CHANNELS = [
    { id: 'text', name: 'Tekst', fields: ['keys', 'google', 'googleLive'], from: ['kbd', 'fg', 'dash'], to: ['watch', 'peek', 'app'],
      what: 'Det tilskueren skriver. Tastaturet og Fake Google lægger teksten her, mens der skrives. Uret, Peek og appen henter den med det samme.',
      value: (st) => firstText(st) },
    { id: 'inject', name: 'Inject', fields: ['inject', 'injectAck'], from: ['peek', 'kbd', 'dash'], to: ['fg', 'kbd'],
      what: 'Et ord du sender ud. Fake Google springer til en ægte Google-søgning med ordet, og tastaturet bruger det efter appens indstilling. Det gælder i 15 min.',
      value: (st) => st.inject ? `${st.inject.q || ''}${st.injectAck && st.injectAck.id === st.inject.id ? ' · hentet' : ''}` : '' },
    { id: 'cmd', name: 'Kommando', fields: ['keysCmd'], from: ['app', 'dash'], to: ['kbd'],
      what: 'Besked til tastaturet: force et ord, lad spøgelset skrive, indsæt tekst eller slå force til og fra. Kører med det samme, hvis tastaturet er åbent, ellers ved næste åbning.',
      value: (st) => st.keysCmd ? describe('keysCmd', JSON.stringify(st.keysCmd)) : '' },
    { id: 'sync', name: 'Indstillinger', fields: ['keysSync'], from: ['app'], to: ['kbd'],
      what: 'Appens indstillinger (force-ord, greb osv.). Appen lægger dem her, når den åbnes, og tastaturet henter dem.',
      value: (st) => st.keysSync ? 'Version ' + (st.keysSync.rev || '?') : '' },
    { id: 'seen', name: 'Tastatur klar', fields: ['keysSeen'], from: ['kbd'], to: ['app'],
      what: 'Tastaturet melder sig, hver gang det åbnes med fuld adgang. Appens Klar-tjek bruger det.',
      value: (st) => st.keysSeen ? (st.keysSeen.full ? 'Fuld adgang' : 'Mangler fuld adgang') : '' },
    { id: 'lock', name: 'Kode', fields: ['lock'], from: ['app'], to: ['watch'],
      what: 'Koden tilskueren taster på den falske låseskærm i appen. Uret viser den.',
      value: (st) => st.lock ? (st.lock.digits || '') + (st.lock.text ? ` · ${st.lock.text}` : '') : '' },
    { id: 'music', name: 'Sang', fields: ['music', 'slomoCmd', 'slomo'], from: ['kbd', 'dash'], to: ['slomo'],
      what: 'Skriver tilskueren en sang på tastaturet, finder relæet den og lægger den her. Hypnotisk lyd spiller den. Du kan styre farten herfra.',
      value: (st) => st.music && st.music.title ? st.music.title : st.music ? st.music.q || '' : st.slomo ? `${st.slomo.state || ''} ${st.slomo.speed || 1}×` : '' },
  ];
  const chanOfField = (f) => CHANNELS.find((c) => c.fields.includes(f));
  const SENDERS = ['kbd', 'fg', 'app', 'peek', 'dash'];
  const RECEIVERS = ['kbd', 'fg', 'app', 'watch', 'peek', 'slomo'];
  const FLOW = { w: 360, top: 34, rowH: 60, lx: 38, rx: 322, bx: 112, bw: 136, bh: 46 };
  FLOW.h = FLOW.top + CHANNELS.length * FLOW.rowH + 10;
  const MAP = {};
  let selected = null; // valgt boks eller enhed (fremhæver dens linjer)

  function colY(i, n) { const span = CHANNELS.length * FLOW.rowH; return FLOW.top + span * (i + 0.5) / n; }
  const chanY = (i) => FLOW.top + FLOW.rowH * (i + 0.5);
  function curve(x1, y1, x2, y2) { const mx = (x1 + x2) / 2; return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`; }
  function devIsActive(id) { if (id === 'dash') return true; const i = devInfo(devById[id]); return i.online || i.level === 'ok'; }

  function tileNode(dev, x, y, side) {
    const g = s('g', { class: 'node', transform: `translate(${x},${y})` });
    const hit = s('rect', { x: -36, y: -22, width: 72, height: 50, fill: 'transparent' });
    const tile = s('rect', { x: -16, y: -16, width: 32, height: 32, rx: 8, fill: dev.color, class: 'tile' });
    const gl = s('svg', { x: -10, y: -10, width: 20, height: 20, viewBox: '0 0 24 24', class: 'glyph' });
    gl.innerHTML = ICONS[dev.icon];
    for (const [k, v] of [['fill', 'none'], ['stroke', '#fff'], ['stroke-width', '2'], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round']]) gl.setAttribute(k, v);
    const badge = s('circle', { cx: 14, cy: -14, r: 5, fill: '#636366', stroke: '#000', 'stroke-width': 2 });
    const label = s('text', { y: 29, class: 'label small' }); label.textContent = dev.short;
    g.append(hit, tile, gl, badge, label);
    g.addEventListener('click', (e) => { e.stopPropagation(); tapFlow(dev.id); });
    return { g, badge, x, y, side };
  }

  function buildMap() {
    const svg = $('map');
    svg.setAttribute('viewBox', `0 0 ${FLOW.w} ${FLOW.h}`);
    svg.replaceChildren();
    const heads = s('g'), wires = s('g'), pulses = s('g'), boxes = s('g'), nodes = s('g');
    for (const [x, t] of [[FLOW.lx, 'Sender'], [FLOW.bx + FLOW.bw / 2, 'Relæet'], [FLOW.rx, 'Modtager']]) {
      const e = s('text', { x, y: 14, class: 'head' }); e.textContent = t; heads.append(e);
    }
    // Relæets ramme om boksene
    boxes.append(s('rect', { x: FLOW.bx - 8, y: FLOW.top - 8, width: FLOW.bw + 16, height: CHANNELS.length * FLOW.rowH + 6, rx: 16, class: 'relay-frame' }));
    MAP.left = {}; MAP.right = {}; MAP.boxes = {}; MAP.edges = []; MAP.pulses = pulses;
    SENDERS.forEach((id, i) => { const n = tileNode(pick(id), FLOW.lx, colY(i, SENDERS.length), 'l'); MAP.left[id] = n; nodes.append(n.g); });
    RECEIVERS.forEach((id, i) => { const n = tileNode(pick(id), FLOW.rx, colY(i, RECEIVERS.length), 'r'); MAP.right[id] = n; nodes.append(n.g); });
    CHANNELS.forEach((c, i) => {
      const y = chanY(i);
      const g = s('g', { class: 'box', transform: `translate(${FLOW.bx},${y - FLOW.bh / 2})` });
      const r = s('rect', { width: FLOW.bw, height: FLOW.bh, rx: 10, class: 'box-bg' });
      const t = s('text', { x: 12, y: 19, class: 'box-title' }); t.textContent = c.name;
      const age = s('text', { x: FLOW.bw - 10, y: 19, class: 'box-age' });
      const v = s('text', { x: 12, y: 36, class: 'box-val' });
      g.append(r, t, age, v);
      g.addEventListener('click', (e) => { e.stopPropagation(); tapFlow(c.id); });
      boxes.append(g);
      MAP.boxes[c.id] = { g, r, age, v, y };
      for (const f of c.from) {
        const n = MAP.left[f];
        const p = s('path', { d: curve(n.x + 17, n.y, FLOW.bx, y), class: 'wire' });
        wires.append(p); MAP.edges.push({ p, chan: c.id, dev: f, side: 'l', d: p.getAttribute('d') });
      }
      for (const tId of c.to) {
        const n = MAP.right[tId];
        const p = s('path', { d: curve(FLOW.bx + FLOW.bw, y, n.x - 17, n.y), class: 'wire' });
        wires.append(p); MAP.edges.push({ p, chan: c.id, dev: tId, side: 'r', d: p.getAttribute('d') });
      }
    });
    svg.append(heads, wires, boxes, pulses, nodes);
    svg.addEventListener('click', clearSel);
  }

  function chanAt(c) { return Math.max(0, ...c.fields.map((f) => at(D.state, f))); }
  function renderMap() {
    const st = D.state || {};
    for (const [side, set] of [['l', MAP.left], ['r', MAP.right]]) for (const [id, n] of Object.entries(set)) {
      const lvl = id === 'dash' ? 'ok' : devInfo(devById[id]).level;
      const stray = id !== 'dash' && devInfo(devById[id]).stray;
      n.badge.setAttribute('fill', stray ? '#ffd60a' : lvl === 'ok' ? '#30d158' : lvl === 'warn' ? '#ffd60a' : '#636366');
      n.g.classList.toggle('dim', !!selected && !isSel(id));
      void side;
    }
    for (const c of CHANNELS) {
      const b = MAP.boxes[c.id], t = chanAt(c);
      const val = c.value(st);
      b.v.textContent = val ? (val.length > 19 ? val.slice(0, 18) + '…' : val) : 'tom';
      b.v.setAttribute('class', 'box-val' + (val ? '' : ' empty'));
      b.age.textContent = t ? shortAgo(t) : '';
      b.g.classList.toggle('fresh', !!t && now() - t < 4000);
      b.g.classList.toggle('dim', !!selected && !isSel(c.id));
      b.g.classList.toggle('sel', selected === c.id);
    }
    for (const e of MAP.edges) {
      // Grøn kun hvor der lige er sendt noget (de sidste 10 sek.), så flowet kan følges
      const ct = chanAt(CHANNELS.find((c) => c.id === e.chan));
      const active = devIsActive(e.dev) && ct && now() - ct < 10000;
      const lw = e.side === 'l' ? chanLastWho(e.chan) : null;
      const fromOk = !lw || lw === e.dev;
      const sel = selected && (selected === e.chan || selected === e.dev);
      e.p.setAttribute('class', 'wire' + (sel ? ' sel' : selected ? ' dim' : active && fromOk ? ' live' : ''));
    }
  }
  // Første tryk fremhæver linjerne og viser en kort forklaring under flowet. Andet tryk åbner arket.
  function tapFlow(id) {
    if (selected === id) { openSelected(); return; }
    selected = id;
    renderMap(); renderFlowInfo();
    setTimeout(() => { const b = $('flowInfo'); if (b && !b.hidden) b.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 30);
  }
  function clearSel() { if (!selected) return; selected = null; renderMap(); renderFlowInfo(); }
  function openSelected() {
    const id = selected;
    if (!id) return;
    if (CHANNELS.some((c) => c.id === id)) openChannel(id);
    else if (id === 'dash') openRelay();
    else openDevice(id);
  }
  function renderFlowInfo() {
    const box = $('flowInfo');
    if (!box) return;
    if (!selected) { box.replaceChildren(); box.hidden = true; return; }
    box.hidden = false;
    const c = CHANNELS.find((x) => x.id === selected);
    const names = (ids) => ids.map((x) => pick(x).name).join(', ');
    if (c) {
      const v = c.value(D.state || {}), t = chanAt(c);
      fill(box, [
        h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 't bold' }, c.name), h('div', { class: 's' }, c.what))),
        row({ title: 'Sendes af', val: names(c.from) }),
        row({ title: 'Hentes af', val: names(c.to) }),
        row({ title: 'Indhold', val: v ? `${v} · ${shortAgo(t)}` : 'Tom' }),
        h('button', { class: 'row action', type: 'button', onclick: openSelected }, 'Vis log og detaljer'),
      ]);
    } else {
      const d = pick(selected);
      const sends = CHANNELS.filter((x) => x.from.includes(selected)).map((x) => x.name).join(', ') || 'Intet';
      const gets = CHANNELS.filter((x) => x.to.includes(selected)).map((x) => x.name).join(', ') || 'Intet';
      const st = selected === 'dash' ? 'Det er dig' : devInfo(d).text;
      const r1 = row({ icon: ico(d.icon, d.color), title: d.name, sub: st }); r1.classList.add('has-ico');
      fill(box, [r1, row({ title: 'Sender', val: sends }), row({ title: 'Henter', val: gets }),
        h('button', { class: 'row action', type: 'button', onclick: openSelected }, selected === 'dash' ? 'Åbn relæet' : 'Åbn ' + d.name)]);
    }
  }

  // Hvem skrev sidst i boksen (fra relæets log)
  function chanLastWho(chanId) {
    const c = CHANNELS.find((x) => x.id === chanId);
    const log = (D.room && D.room.log) || [];
    for (let i = log.length - 1; i >= 0; i--) {
      if (Object.keys(log[i].fields || {}).some((f) => c.fields.includes(f))) {
        const w = log[i].who;
        return w === 'dashboard' ? 'dash' : w === 'musik' ? 'kbd' : (devOfWho(w) || {}).id || null;
      }
    }
    return null;
  }
  function isSel(id) {
    if (!selected) return true;
    if (selected === id) return true;
    const c = CHANNELS.find((x) => x.id === selected);
    if (c) return c.from.includes(id) || c.to.includes(id);
    const d = selected;
    const ch = CHANNELS.find((x) => x.id === id);
    if (ch) return ch.from.includes(d) || ch.to.includes(d);
    return false;
  }
  // En prik løber fra afsenderen ind i boksen og videre ud til modtagerne
  let lastRev = -1;
  function pulseNew(log) {
    if (!log || !MAP.pulses) return;
    const newest = log.length ? log[log.length - 1].rev : 0;
    if (lastRev < 0 || newest < lastRev) { lastRev = newest; return; }
    const fresh = log.filter((e) => e.rev > lastRev);
    lastRev = newest;
    if (document.hidden || tab !== 'map') return;
    fresh.slice(-3).forEach((e, k) => {
      const chans = new Set(Object.keys(e.fields || {}).map(chanOfField).filter(Boolean));
      let from = e.who === 'dashboard' ? 'dash' : e.who === 'musik' ? 'kbd' : (devOfWho(e.who) || {}).id;
      for (const c of chans) {
        const delay = k * 300;
        const inEdge = MAP.edges.find((x) => x.chan === c.id && x.side === 'l' && x.dev === from);
        if (inEdge) setTimeout(() => runPulse(inEdge.d), delay);
        for (const out of MAP.edges.filter((x) => x.chan === c.id && x.side === 'r' && x.dev !== from)) {
          if (devIsActive(out.dev)) setTimeout(() => runPulse(out.d), delay + (inEdge ? 550 : 0));
        }
      }
    });
  }
  function runPulse(path) {
    const c = s('circle', { r: 3.5, class: 'pulse' });
    const am = s('animateMotion', { dur: '0.55s', path, fill: 'freeze', begin: 'indefinite' });
    c.append(am); MAP.pulses.append(c);
    try { am.beginElement(); } catch (_) { c.remove(); return; }
    setTimeout(() => c.remove(), 650);
  }

  function openChannel(id) {
    const c = CHANNELS.find((x) => x.id === id);
    openSheet(c.name, (body) => {
      const info = h('div', { class: 'group' });
      const logG = h('div', { class: 'group' });
      const names = (ids) => ids.map((x) => pick(x).name).join(', ');
      body.append(
        h('div', { class: 'hero' }, ico('hub', '#ff9f0a', 'big'), h('div', { class: 't' }, c.name), h('div', { class: 's' }, 'Boks i relæet')),
        h('div', { class: 'group' }, h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 't' }, c.what)))),
        h('div', { class: 'group' },
          row({ title: 'Sendes af', val: names(c.from) }),
          row({ title: 'Hentes af', val: names(c.to) })),
        h('div', { class: 'group-title' }, 'Lige nu'), info,
        h('div', { class: 'group-title' }, 'Seneste'), logG);
      return () => {
        const t = chanAt(c), v = c.value(D.state || {});
        fill(info, [row({ title: 'Indhold', val: v || 'Tom' }), row({ title: 'Opdateret', val: t ? ago(t) : 'Aldrig' })]);
        const rows = allLog().filter((e) => Object.keys(e.fields || {}).some((f) => c.fields.includes(f))).slice(-6).reverse().flatMap(logRows);
        fill(logG, rows.length ? rows : [row({ title: 'Intet endnu' })]);
      };
    });
    if (sheetLive) sheetLive();
  }

  // ---------- Overblik ----------
  let tab = 'map';
  function renderOverview(ch) {
    renderMap();
    renderFlowInfo();
    const bad = ch.filter((c) => !c.ok);
    const rows = [row({
      icon: ico(bad.length ? 'cross' : 'check', bad.length ? '#ff453a' : '#30d158', 'has'),
      title: bad.length ? 'Ikke klar til show' : 'Klar til show',
      sub: bad.length ? bad.map((c) => c.label).join(' · ') : 'Alt er tjekket',
      chevron: true, onclick: openShow,
    })];
    const inj = injectInfo();
    if (inj && (inj.live || inj.acked)) {
      rows.push(row({ icon: ico('search', '#5e5ce6'), title: `Inject «${inj.q}»`,
        sub: inj.acked ? 'Hentet af Fake Google' : `Venter i ${inj.left} min`, chevron: true, onclick: () => openDevice('fg') }));
    }
    const m = D.state.music, sl = D.state.slomo;
    if (m || sl) {
      const title = sl && sl.title ? (sl.typed ? `${sl.title} – ${sl.artist}` : 'Standardlyden') : m && m.title ? `${m.title} – ${m.artist || ''}` : m ? `Søger «${m.q}»` : 'Hypnotisk lyd';
      const icon = m && m.art && m.title ? h('img', { class: 'cover', src: m.art.replace('600x600', '100x100'), alt: '', style: 'width:29px;height:29px;border-radius:7px' }) : ico('wave', '#bf5af2');
      rows.push(row({ icon, title, sub: sl ? `${sl.state === 'spiller' ? 'Høres nu' : 'Klar'} · ${sl.speed || 1}×` : 'Musik', chevron: true, onclick: () => openDevice('slomo') }));
    }
    rows.forEach((r) => r.classList.add('has-ico'));
    fill($('nowGroup'), rows);
    fill($('latest'), allLog().slice(-8).reverse().flatMap(logRows).slice(0, 5));
  }

  // ---------- Log ----------
  let logFilter = 'alle', logMode = 'live';
  function renderLog() {
    $('logLive').hidden = logMode !== 'live'; $('logHist').hidden = logMode !== 'hist';
    document.querySelectorAll('#logSeg button').forEach((b) => b.classList.toggle('on', b.dataset.v === logMode));
    if (logMode === 'live') {
      const log = allLog();
      const whos = ['alle', ...new Set(log.map((e) => e.who))];
      fill($('logFilter'), whos.map((w) => h('button', { type: 'button', class: w === logFilter ? 'on' : null, onclick: () => { logFilter = w; renderLog(); } }, w === 'alle' ? 'Alle' : whoName(w))));
      const rows = log.filter((e) => logFilter === 'alle' || e.who === logFilter).reverse().flatMap(logRows);
      fill($('logList'), rows.length ? rows : [row({ title: 'Intet endnu' })]);
    } else {
      const rows = HIST.slice().reverse().map((x) => row({ title: x.text, sub: [dayClock(x.at), x.kind, x.who, x.room !== 'keys' ? 'rum ' + x.room : ''].filter(Boolean).join(' · ') }));
      fill($('histList'), rows.length ? rows : [row({ title: 'Ingen historik endnu' })]);
    }
  }

  // ---------- Rum ----------
  function renderRooms() {
    const stray = new Set(strayDevices().map((x) => x.room));
    const list = D.rooms.length ? D.rooms : [{ id: S.room, listeners: [], seen: {}, fields: {}, rev: 0, touched: 0 }];
    fill($('rooms'), list.map((r) => {
      const lis = [...new Set((r.listeners || []).filter((l) => l.who !== 'dashboard').map((l) => whoName(l.who)))];
      const isCur = r.id === S.room;
      const color = isCur ? '#ff9f0a' : stray.has(r.id) ? '#ffd60a' : lis.length ? '#30d158' : '#48484a';
      const el = row({ icon: ico('hub', color), title: r.id,
        sub: (lis.length ? lis.join(', ') + ' forbundet' : 'Ingen forbundet') + ' · ' + ago(r.touched),
        val: isCur ? 'Mit rum' : stray.has(r.id) ? 'Forkert rum?' : null, valCls: stray.has(r.id) && !isCur ? 'warn' : null,
        chevron: true, onclick: () => openRoom(r.id) });
      return el;
    }));
  }
  async function clearRoom(id) {
    try {
      const r = await api('/r/' + id);
      const patch = Object.fromEntries(Object.keys(r.state || {}).map((k) => [k, null]));
      if (Object.keys(patch).length) await post(id, patch);
      addLocalLog(`Ryddede rummet ${id}`);
    } catch (_) { showBanner('Kunne ikke rydde rummet'); }
    schedulePoll(50);
  }
  async function deleteRoom(id) {
    try { await api('/r/' + id, { method: 'DELETE' }); addLocalLog(`Slettede rummet ${id}`); } catch (_) { showBanner('Kunne ikke slette rummet'); }
    schedulePoll(50);
  }

  // ---------- Ark ----------
  let sheetLive = null; // funktion der opdaterer arkets levende del
  function openSheet(title, build) {
    $('sheetTitle').textContent = title;
    $('sheetBody').replaceChildren();
    $('sheetBody').scrollTop = 0;
    sheetLive = build($('sheetBody')) || null;
    $('sheet').hidden = false;
    setTimeout(() => $('sheet').classList.add('open'), 10);
  }
  function closeSheet() {
    $('sheet').classList.remove('open');
    sheetLive = null;
    setTimeout(() => { if (!$('sheet').classList.contains('open')) $('sheet').hidden = true; }, 380);
  }
  function sheetDrag() {
    const box = $('sheetBox'), head = $('sheetHead');
    let y0 = null, dy = 0;
    const down = (e) => { if (e.target.closest('button')) return; y0 = e.clientY; dy = 0; box.classList.add('dragging'); head.setPointerCapture(e.pointerId); };
    const move = (e) => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); box.style.transform = `translateY(${dy}px)`; };
    const up = () => { if (y0 == null) return; y0 = null; box.classList.remove('dragging'); box.style.transform = ''; if (dy > 110) closeSheet(); };
    head.addEventListener('pointerdown', down); head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up);
    box.querySelector('.grabber').addEventListener('pointerdown', (e) => { y0 = e.clientY; dy = 0; box.classList.add('dragging'); head.setPointerCapture(e.pointerId); });
  }

  function textField(label, key, numeric) {
    const inp = h('input', { value: S[key], autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', inputmode: numeric ? 'numeric' : null,
      oninput: (e) => { S[key] = e.target.value; save(); } });
    return h('label', { class: 'row field' }, h('span', { class: 'grow' }, label), inp);
  }
  const word = () => (S.word || '').trim() || 'Kaffe';
  const number = () => (S.num || '').replace(/\D/g, '') || '1234';
  function result(el, ok, text) { el.className = 'res ' + (ok ? 'ok' : 'bad'); el.textContent = text; }
  async function sendPatch(patch, el, okText) {
    try { await post(S.room, patch); result(el, true, okText); } catch (_) { result(el, false, 'Kunne ikke sende. Svarer relæet?'); }
    schedulePoll(100);
  }

  function statusRows(d) {
    const i = devInfo(d), st = D.state;
    const rows = [row({ title: 'Status', val: i.text, valCls: i.level === 'ok' ? 'ok' : i.level === 'warn' ? 'warn' : null })];
    if (i.stray) rows.push(row({ title: 'Ses i et andet rum', val: `${i.stray.room} · ${shortAgo(i.stray.at)}`, valCls: 'warn' }));
    if (d.id === 'kbd' && st.keysSeen) rows.push(row({ title: 'Fuld adgang', val: st.keysSeen.full ? 'Ja' : 'Nej', valCls: st.keysSeen.full ? 'ok' : 'bad' }));
    if (d.id === 'kbd' && st.keys && st.keys.text) rows.push(row({ title: st.keys.done ? 'Sidst skrevet' : 'Skriver nu', val: st.keys.text }));
    if (d.id === 'app' && st.lock && st.lock.digits) rows.push(row({ title: 'Seneste kode', val: st.lock.digits + (st.lock.text ? ` · ${st.lock.text}` : '') }));
    if (d.id === 'fg' && st.google && !st.google.via) rows.push(row({ title: 'Sidste søgning', val: st.google.q }));
    if (i.last) rows.push(row({ title: 'Sidst set', val: ago(i.last) }));
    return rows;
  }
  function deviceLog(d) {
    const rows = allLog().filter((e) => d.who.includes(e.who)).slice(-5).reverse().flatMap(logRows);
    return rows.length ? rows : [row({ title: 'Intet endnu' })];
  }

  function openDevice(id) {
    const d = devById[id];
    openSheet(d.name, (body) => {
      const hero = h('div', { class: 'hero' }, ico(d.icon, d.color, 'big'), h('div', { class: 't' }, d.name), h('div', { class: 's', id: 'heroSub' }));
      const status = h('div', { class: 'group' });
      const extra = h('div');
      const logG = h('div', { class: 'group' });
      body.append(hero, status, extra);
      const kbdNote = () => devInfo(devById.kbd).listening ? 'Tastaturet er åbent og kører det nu.' : 'Kører, næste gang tastaturet åbnes (inden 15 min).';

      if (id === 'kbd') {
        const res = h('div', { class: 'res' });
        const cmd = (c, label) => () => sendPatch({ keysCmd: { id: id8(), at: now(), ...c() } }, res, `${label(c())} sendt. ${kbdNote()}`);
        extra.append(h('div', { class: 'group-title' }, 'Send til tastaturet'),
          h('div', { class: 'group' }, textField('Ord', 'word'), textField('Tal', 'num', true)),
          h('div', { class: 'group' },
            actionRow('Force ordet', cmd(() => ({ force: word() }), (c) => `Force «${c.force}»`)),
            actionRow('Force tallet', cmd(() => ({ force: number() }), (c) => `Force «${c.force}»`)),
            actionRow('Spøgelse skriver ordet', cmd(() => ({ ghost: word() }), (c) => `Spøgelse «${c.ghost}»`)),
            actionRow('Indsæt ordet', cmd(() => ({ insert: word() }), (c) => `Indsæt «${c.insert}»`))),
          h('div', { class: 'group' },
            actionRow('Slå force til', cmd(() => ({ arm: true }), () => 'Force til')),
            actionRow('Slå force fra', cmd(() => ({ arm: false }), () => 'Force fra'))),
          res);
      } else if (id === 'fg') {
        const res = h('div', { class: 'res' });
        extra.append(h('div', { class: 'group-title' }, 'Inject'),
          h('div', { class: 'group' }, textField('Ord', 'word')),
          h('div', { class: 'group' },
            actionRow('Inject ordet', () => sendPatch({ inject: { id: id8(), q: word(), at: now() } }, res, `Inject «${word()}» sendt. Siden springer til Google.`)),
            actionRow('Annullér inject', () => sendPatch({ inject: null }, res, 'Inject fjernet.'), true)),
          res, h('div', { class: 'foot' }, `Åbn siden med ?r=${S.room}, så den er i dit rum.`));
      } else if (id === 'watch' || id === 'peek') {
        const res = h('div', { class: 'res' });
        const sendQ = (q) => sendPatch({ google: { q, at: now(), via: 'dash' }, googleLive: { q, at: now(), done: true } }, res, `«${q}» sendt.`);
        extra.append(h('div', { class: 'group-title' }, 'Test'),
          h('div', { class: 'group' }, textField('Ord', 'word'), textField('Tal', 'num', true)),
          h('div', { class: 'group' }, actionRow('Send ordet', () => sendQ(word())), actionRow('Send tallet', () => sendQ(number()))),
          res, h('div', { class: 'foot' }, id === 'watch' ? 'Uret vibrerer to gange ved ny tekst.' : 'Peek viser teksten med det samme.'));
      } else if (id === 'slomo') {
        extra.append(h('div', { class: 'group-title' }, 'Musik'), h('div', { id: 'musicBox' }));
      } else if (id === 'app') {
        extra.append(h('div', { class: 'foot' }, 'Åbn appen, så lægger den indstillingerne i rummet.'));
      }
      body.append(h('div', { class: 'group-title' }, 'Seneste'), logG);

      let musicKey = '';
      return () => {
        const i = devInfo(d);
        $('heroSub').textContent = i.text;
        $('heroSub').className = 's' + (i.level === 'ok' ? ' ok' : '');
        fill(status, statusRows(d));
        fill(logG, deviceLog(d));
        if (id === 'slomo') {
          const k = JSON.stringify([D.state.music, D.state.slomo]);
          if (k !== musicKey) { musicKey = k; renderMusic($('musicBox')); }
        }
      };
    });
    if (sheetLive) sheetLive();
  }

  // Musik (relæets musik-kanal + Hypnotisk lyd)
  function renderMusic(box) {
    const m = D.state.music, sl = D.state.slomo;
    const res = h('div', { class: 'res' });
    const g1 = h('div', { class: 'group' });
    if (!m) g1.append(row({ title: 'Ingen sang endnu', sub: 'Skriv en sang med tastaturet, fx i Spotify.' }));
    else if (m.ok === false) g1.append(row({ title: `Ingen sang fundet for «${m.q}»` }));
    else if (!m.title) g1.append(row({ title: `Søger «${m.q}» …` }));
    else {
      const r = row({ icon: m.art ? h('img', { class: 'cover', src: m.art.replace('600x600', '100x100'), alt: '' }) : ico('music', '#ff2d55'),
        title: m.title, sub: `${m.artist || ''} · skrevet «${m.q}» · ${shortAgo(m.at)}` });
      g1.append(r);
    }
    if (sl) g1.append(row({ title: sl.state === 'spiller' ? 'Høres nu' : 'Klar', val: sl.title ? (sl.typed ? `${sl.title}` : 'Standardlyden') : `${sl.speed || 1}×`, valCls: sl.typed ? 'ok' : null }));
    const kids = [g1];
    const alts = m && Array.isArray(m.alts) ? m.alts.filter((a) => a.id !== m.id) : [];
    if (alts.length) {
      kids.push(h('div', { class: 'group-title' }, 'Valgte de et forslag?'),
        h('div', { class: 'group' }, ...alts.map((a) => row({ title: a.title, sub: a.artist, chevron: true, onclick: () => pickAlt(a, res) }))));
    }
    kids.push(h('div', { class: 'group-title' }, 'Styring'),
      h('div', { class: 'group' },
        actionRow('Op til 40× på 8 sek.', () => slomo({ speed: 40, ramp: 8 }, res)),
        actionRow('Tilbage til 1×', () => slomo({ speed: 1, ramp: 2 }, res)),
        actionRow('Pause', () => slomo({ play: false }, res)),
        actionRow('Tilbage til standardlyden', () => resetSong(res))));
    const songInp = h('input', { placeholder: 'Sang', autocomplete: 'off', autocapitalize: 'off' });
    kids.push(h('div', { class: 'group' }, h('label', { class: 'row field' }, h('span', { class: 'grow' }, 'Vælg sang'), songInp),
      actionRow('Søg og brug sangen', () => pickSong(songInp.value, res))), res);
    fill(box, kids);
  }
  async function slomo(cmd, res) { await sendPatch({ slomoCmd: { id: id8(), at: now(), ...cmd } }, res, 'Sendt til Hypnotisk lyd.'); }
  async function resetSong(res) { await sendPatch({ music: null, slomoCmd: { id: id8(), at: now(), reset: true, speed: 1, ramp: 2 } }, res, 'Tilbage til standardlyden.'); }
  async function pickAlt(a, res) {
    const m = D.state.music || {};
    await sendPatch({ music: { q: m.q || a.title, at: now(), src: 'dash', ok: true, id: a.id, title: a.title, artist: a.artist, art: a.art || '', alts: m.alts || [] } }, res, `Skiftet til ${a.title}.`);
  }
  async function pickSong(q, res) {
    q = (q || '').trim();
    if (!q) return;
    await sendPatch({ music: { q, at: now(), src: 'dash' } }, res, `Søger «${q}» …`);
  }

  function openRelay() {
    openSheet('Relæet', (body) => {
      const hero = h('div', { class: 'hero' }, ico('hub', '#ff9f0a', 'big'), h('div', { class: 't' }, 'Relæet'), h('div', { class: 's', id: 'heroSub' }));
      const info = h('div', { class: 'group' });
      const res = h('div', { class: 'res' });
      body.append(hero, info,
        h('div', { class: 'group' }, actionRow('Ping relæet', () => ping(res)),
          actionRow('Ryd testfelterne', () => sendPatch({ keysCmd: null, inject: null, dashPing: null, google: null, googleLive: null }, res, 'Testfelterne er ryddet.'))),
        res, h('div', { class: 'foot' }, 'Ved genstart er rummene tomme, til apps sender igen.'));
      return () => {
        $('heroSub').textContent = D.relayOk ? 'Svarer' : D.relayOk === false ? 'Svarer ikke' : 'Forbinder…';
        $('heroSub').className = 's' + (D.relayOk ? ' ok' : '');
        const lis = ((D.room && D.room.listeners) || []).filter((l) => l.who !== 'dashboard');
        fill(info, [
          row({ title: 'Mit rum', val: S.room }),
          row({ title: 'Svartid', val: D.relayOk ? `${D.latency} ms` : '–' }),
          row({ title: 'Forbundet i rummet', val: String(lis.length) }),
          row({ title: 'Startet', val: D.started ? ago(D.started) : '–' }),
          row({ title: 'Rum i alt', val: String(D.rooms.length) }),
          row({ title: 'Live-opdatering', val: D.sseOk ? 'Ja' : 'Nej', valCls: D.sseOk ? 'ok' : null }),
        ]);
      };
    });
    if (sheetLive) sheetLive();
  }
  async function ping(res) {
    const t0 = performance.now();
    try {
      const t = now();
      const r = await post(S.room, { dashPing: { at: t } });
      const ms = Math.round(performance.now() - t0);
      const back = r.state && r.state.dashPing && r.state.dashPing.at === t;
      await post(S.room, { dashPing: null });
      result(res, back, back ? `Skrev og læste igen på ${ms} ms.` : `Svarede på ${ms} ms, men værdien kom ikke tilbage.`);
    } catch (_) { result(res, false, 'Relæet svarer ikke.'); }
  }

  function openRoom(id) {
    openSheet(id, (body) => {
      const info = h('div', { class: 'group' });
      const logG = h('div', { class: 'group' });
      const isCur = id === S.room;
      body.append(h('div', { class: 'hero' }, ico('hub', isCur ? '#ff9f0a' : '#48484a', 'big'), h('div', { class: 't' }, id), h('div', { class: 's' }, isCur ? 'Mit rum' : 'Andet rum')),
        info, h('div', { class: 'group-title' }, 'Seneste'), logG,
        h('div', { class: 'group' },
          isCur ? null : actionRow('Brug som mit rum', () => { setRoom(id); closeSheet(); }),
          actionRow('Ryd felterne', () => confirmSheet(`Alle felter i ${id} slettes. Enhederne forbliver forbundet.`, 'Ryd felterne', () => clearRoom(id)), true),
          actionRow('Slet rummet', () => confirmSheet(`Rummet ${id} slettes helt.`, 'Slet rummet', () => { deleteRoom(id); closeSheet(); }), true)));
      return () => {
        const r = D.rooms.find((x) => x.id === id) || (isCur && D.room) || { listeners: [], seen: {}, fields: {}, log: [] };
        const seen = Object.entries(r.seen || {}).filter(([w]) => w !== 'dashboard');
        const lis = new Set((r.listeners || []).map((l) => l.who));
        fill(info, [
          row({ title: 'Felter', val: String(Object.keys(r.fields || r.state || {}).length) }),
          ...seen.map(([w, sv]) => row({ icon: whoIcon(w), title: whoName(w), val: lis.has(w) ? 'Forbundet' : shortAgo(sv.at), valCls: lis.has(w) ? 'ok' : null })),
        ].map((x) => { if (x.querySelector('.ico')) x.classList.add('has-ico'); return x; }));
        const rows = (r.log || []).slice(-5).reverse().flatMap(logRows);
        fill(logG, rows.length ? rows : [row({ title: 'Intet endnu' })]);
      };
    });
    if (sheetLive) sheetLive();
  }

  // ---------- Bekræft ----------
  let confirmYes = null;
  function confirmSheet(text, yesLabel, yes) {
    $('confirmText').textContent = text; $('confirmYes').textContent = yesLabel; confirmYes = yes; $('confirm').hidden = false;
  }

  // ---------- Show ----------
  let wakeLock = null;
  function renderShow(ch) {
    if ($('show').hidden) return;
    const bad = ch.filter((c) => !c.ok);
    $('showCircle').className = 'show-circle ' + (bad.length ? 'bad' : 'ok');
    $('showGlyph').innerHTML = svgMarkup(bad.length ? 'cross' : 'check');
    $('showWord').textContent = bad.length ? 'Ikke klar' : 'Klar';
    fill($('showReasons'), ch.map((c) => row({ icon: ico(c.ok ? 'check' : 'cross', c.ok ? '#30d158' : '#ff453a'), title: c.label, val: c.ok ? null : c.detail, valCls: 'bad' }))
      .map((x) => { x.classList.add('has-ico'); return x; }));
  }
  async function openShow() {
    $('show').hidden = false; render();
    if (S.wake && navigator.wakeLock) { try { wakeLock = await navigator.wakeLock.request('screen'); } catch (_) {} }
  }
  function closeShow() { $('show').hidden = true; if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } }

  // ---------- Render ----------
  function render() {
    $('relayDot').className = 'dot ' + (D.relayOk ? 'ok' : D.relayOk === false ? 'bad' : '');
    $('relayText').textContent = D.relayOk ? `Forbundet · rum ${S.room}` : D.relayOk === false ? 'Relæet svarer ikke' : 'Forbinder…';
    const ch = checks();
    renderShow(ch);
    watchDropouts();
    if (tab === 'map') renderOverview(ch);
    if (tab === 'rooms') renderRooms();
    if (tab === 'log') renderLog();
    if (sheetLive && !$('sheet').hidden) sheetLive();
  }

  // ---------- Indstillinger ----------
  function setRoom(r) {
    r = cleanRoom(r);
    if (r.length < 3 || r === S.room) return;
    S.room = r; save(); $('sRoom').value = r;
    D.room = null; D.state = {}; lastRev = -1;
    connectSSE(); schedulePoll(0);
  }
  function switchRow(label, obj, key, after) {
    return h('label', { class: 'row' }, h('span', { class: 'grow' }, label),
      h('input', { type: 'checkbox', class: 'sw', checked: obj[key], onchange: (e) => { obj[key] = e.target.checked; save(); if (after) after(); } }));
  }
  function buildSettings() {
    $('sRoom').value = S.room;
    $('sRoom').addEventListener('change', () => setRoom($('sRoom').value));
    $('sKbdMin').value = String(S.kbdMin);
    $('sKbdMin').addEventListener('change', () => { S.kbdMin = Number($('sKbdMin').value); save(); render(); });
    fill($('sChecks'), Object.entries(CHECK_NAMES).map(([k, label]) => switchRow(label, S.checks, k, render)));
    const AL = { relay: 'Relæet', watch: 'Uret', fg: 'Fake Google', peek: 'Peek', app: 'SecretKeys-app', slomo: 'Hypnotisk lyd' };
    fill($('sAlarms'), Object.entries(AL).map(([k, label]) => switchRow(label, S.alarms, k)));
    for (const [id, key] of [['sSound', 'sound'], ['sVibe', 'vibe'], ['sDim', 'dim'], ['sWake', 'wake'], ['sRemember', 'remember']]) {
      $(id).checked = !!S[key];
      $(id).addEventListener('change', () => {
        S[key] = $(id).checked; save();
        if (key === 'dim') document.body.classList.toggle('dim', S.dim);
        if (key === 'remember') localStorage.setItem('dash.until', String(S.remember ? now() + 7 * 864e5 : 0));
      });
    }
    $('sTestAlarm').onclick = () => { unlockAudio(); alarm('Prøvealarm'); };
    $('sLock').onclick = lockNow;
  }

  // ---------- Start ----------
  let started = false;
  function showTab(t) {
    tab = t;
    document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x.dataset.tab === t));
    document.querySelectorAll('.tab').forEach((sec) => { sec.hidden = sec.dataset.tab !== t; });
    $('scroller').scrollTop = 0; render();
  }
  function start() {
    if (started) return; started = true;
    document.querySelectorAll('[data-icon]').forEach((e) => { e.innerHTML = svgMarkup(e.dataset.icon); });
    document.body.classList.toggle('dim', S.dim);
    buildSettings();
    buildMap();
    sheetDrag();
    document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
    document.querySelectorAll('#logSeg button').forEach((b) => b.addEventListener('click', () => { logMode = b.dataset.v; renderLog(); }));
    $('toLog').onclick = () => showTab('log');
    $('sheetDone').onclick = closeSheet;
    $('scrim').onclick = closeSheet;
    $('showClose').onclick = closeShow;
    $('confirmNo').onclick = () => { $('confirm').hidden = true; };
    $('confirmYes').onclick = () => { $('confirm').hidden = true; if (confirmYes) confirmYes(); };
    $('histClear').onclick = () => confirmSheet('Hele historikken på denne telefon slettes.', 'Ryd historikken', () => { HIST = []; histKeys.clear(); localStorage.removeItem('dash.hist'); renderLog(); });
    $('histCopy').onclick = async () => {
      const txt = HIST.map((x) => `${dayClock(x.at)}\t${x.kind}\t${x.text}\t${x.who}`).join('\n');
      try { await navigator.clipboard.writeText(txt); $('histCopy').textContent = 'Kopieret'; } catch (_) { $('histCopy').textContent = 'Kunne ikke kopiere'; }
      setTimeout(() => { $('histCopy').textContent = 'Kopiér historikken'; }, 1500);
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { connectSSE(); schedulePoll(0); } });
    setInterval(render, 1000);
    connectSSE(); schedulePoll(0);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/dashboard/sw.js', { scope: '/dashboard/' }).catch(() => {});
  }

  // ---------- Sort bar-fix (fra Thyxo/guides/skabeloner/viewport-fix.js) ----------
  // iOS 26-hjemmeskærm-apps kan melde et vindue, der slutter ~60 pt for tidligt. Brug den største kendte højde.
  const lvhProbe = document.createElement('div');
  lvhProbe.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:100lvh;visibility:hidden;pointer-events:none';
  document.body.appendChild(lvhProbe);
  let viewportInfo = {};
  function statusBarHeight(screenH) {
    if (screenH === 874 || screenH === 956) return 62;
    if (screenH === 852 || screenH === 932) return 59;
    return 47;
  }
  function fitViewport() {
    const vv = window.visualViewport;
    const cand = { inner: window.innerHeight, client: document.documentElement.clientHeight, vv: vv ? Math.round(vv.height + vv.offsetTop) : 0, lvh: lvhProbe.offsetHeight };
    let height = Math.max(...Object.values(cand));
    const standalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
    const portrait = window.screen.height > window.screen.width;
    let full = 0;
    if (standalone && portrait) {
      full = window.screen.height - statusBarHeight(window.screen.height);
      const missing = full - height;
      if (missing > 20 && missing < 90) height = full;
    }
    document.documentElement.style.setProperty('--app-h', `${height}px`);
    viewportInfo = { ...cand, screen: window.screen.height, full, used: height, standalone };
    const dg = document.getElementById('diag');
    if (dg) {
      const cs = getComputedStyle(document.documentElement);
      dg.textContent = `skærm ${screen.width}×${screen.height} · vindue ${innerWidth}×${innerHeight} · brugt ${height} · safe ${cs.getPropertyValue('--safe-top').trim() || 0}/${cs.getPropertyValue('--safe-bottom').trim() || 0} · ${standalone ? 'hjemmeskærm' : 'browser'}`;
    }
  }
  fitViewport();
  ['resize', 'orientationchange', 'pageshow', 'focusout'].forEach((type) =>
    window.addEventListener(type, () => window.setTimeout(fitViewport, type === 'focusout' ? 350 : 0)));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', fitViewport);
  document.addEventListener('visibilitychange', () => window.setTimeout(fitViewport, 100));

  buildPad();
  const until = Number(localStorage.getItem('dash.until') || 0);
  if (sessionStorage.getItem('dash.open') || until > now()) unlock(false);
})();
