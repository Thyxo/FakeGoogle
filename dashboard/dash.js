// Relæ-dashboard: status, rum, log, test og show-tilstand for relæet (Railway).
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
    room: 'keys', kbdMin: 60, sound: true, vibe: true, dim: false, wake: true, remember: true,
    checks: { relay: true, app: true, kbd: true, watch: true, fg: true, peek: false, rooms: true, inject: true },
    alarms: { relay: true, watch: true, fg: false, peek: false, app: false },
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

  // ---------- Enheder ----------
  const num = (v) => (typeof v === 'number' ? v : 0);
  const at = (st, k) => num(st && st[k] && st[k].at);
  const DEVICES = [
    { id: 'kbd', name: 'Tastatur', who: ['Keyboard'], note: 'Forbundet, mens det er åbent',
      fieldAt: (st) => Math.max(at(st, 'keysSeen'), at(st, 'keys'), st.google && /keys|cursor/.test(st.google.via || '') ? num(st.google.at) : 0) },
    { id: 'app', name: 'SecretKeys-app', who: ['SecretKeys'],
      fieldAt: (st) => Math.max(at(st, 'keysSync'), at(st, 'keysTest'), at(st, 'keysCmd'), at(st, 'lock')) },
    { id: 'watch', name: 'Ur', who: ['SecretKeysWatch', 'KeysWatch'], poll: true, fieldAt: () => 0 },
    { id: 'fg', name: 'Fake Google', who: ['browser-ios', 'browser'],
      fieldAt: (st) => Math.max(at(st, 'injectAck'), st.google && !st.google.via ? num(st.google.at) : 0, st.googleLive && !st.keys ? num(st.googleLive.at) : 0) },
    { id: 'peek', name: 'Peek', who: ['Peek'], fieldAt: () => 0 },
    { id: 'slomo', name: 'Hypnotisk lyd', who: ['Slomo'], fieldAt: (st) => at(st, 'slomo') },
  ];
  const KNOWN = new Set(DEVICES.flatMap((d) => d.who).concat(['dashboard']));
  const WHO_NAME = { Keyboard: 'Tastatur', SecretKeys: 'App', SecretKeysWatch: 'Ur', KeysWatch: 'Ur', Peek: 'Peek', Slomo: 'Hypnotisk lyd', musik: 'Relæ (musik)',
    'browser-ios': 'Fake Google/browser', browser: 'Browser', dashboard: 'Dashboard' };
  const whoName = (w) => WHO_NAME[w] || w;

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
  const fill = (el, kids) => { el.replaceChildren(...kids.filter(Boolean)); };
  function ago(t) {
    if (!t) return 'aldrig';
    const s = Math.max(0, Math.round((now() - t) / 1000));
    if (s < 5) return 'lige nu';
    if (s < 60) return `for ${s} s siden`;
    if (s < 3600) return `for ${Math.round(s / 60)} min siden`;
    if (s < 86400) return `for ${Math.round(s / 3600)} t siden`;
    return `for ${Math.round(s / 86400)} d siden`;
  }
  const clock = (t) => new Date(t).toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const dayClock = (t) => new Date(t).toLocaleString('da-DK', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const id8 = () => Math.random().toString(36).slice(2, 10);
  const dur = (ms) => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} t` : `${Math.round(m / 1440)} d`; };

  // ---------- Musik (relæets musik-kanal + Hypnotisk lyd) ----------
  function renderMusic() {
    const m = D.state.music, sl = D.state.slomo;
    const kids = [];
    if (!m) kids.push(h('div', { class: 's', style: 'color:var(--mute)' }, 'Ingen sang endnu. Skriv en sang med tastaturet (fx i Spotify).'));
    else if (m.ok === false) kids.push(h('div', { class: 't' }, `Ingen sang fundet for «${m.q}»`));
    else if (!m.title) kids.push(h('div', { class: 't' }, `Søger «${m.q}» …`));
    else kids.push(h('div', { class: 'music-row' }, m.art ? h('img', { src: m.art.replace('600x600', '100x100'), alt: '' }) : '',
      h('div', {}, h('div', { class: 't' }, m.title), h('div', { class: 's', style: 'color:var(--mute);font-size:13px' }, `${m.artist} · skrevet «${m.q}» · ${ago(m.at)}`))));
    const alts = m && Array.isArray(m.alts) ? m.alts.filter((a) => a.id !== m.id) : [];
    if (alts.length) kids.push(h('div', { class: 's', style: 'color:var(--mute);font-size:13px;margin-top:8px' }, 'Valgte de et forslag i Spotify? Tryk på den rigtige:'),
      h('div', { class: 'room-actions' }, ...alts.map((a) => h('button', { class: 'btn small', type: 'button', onclick: () => pickAlt(a) }, `${a.title} – ${a.artist}`))));
    kids.push(h('div', { class: 's', style: 'color:var(--mute);font-size:13px;margin-top:6px' },
      sl ? `Hypnotisk lyd: ${sl.state} · ${sl.speed}× · ${ago(sl.at)}` : 'Hypnotisk lyd er ikke åbnet i rummet'));
    if (sl && sl.title) kids.push(h('div', { class: 't', style: sl.typed ? 'color:var(--ok)' : '' },
      `${sl.state === 'spiller' ? 'Høres nu' : 'Klar'}: ${sl.typed ? `${sl.title} – ${sl.artist}` : 'standardlyden'}`));
    kids.push(h('div', { class: 'room-actions' },
      h('button', { class: 'btn small', type: 'button', onclick: () => slomo({ speed: 40, ramp: 8 }) }, 'Op til 40× (8 sek.)'),
      h('button', { class: 'btn small', type: 'button', onclick: () => slomo({ speed: 1, ramp: 2 }) }, 'Tilbage til 1×'),
      h('button', { class: 'btn small', type: 'button', onclick: () => slomo({ play: false }) }, 'Pause'),
      h('button', { class: 'btn small', type: 'button', onclick: resetSong }, 'Standardlyd'),
      h('button', { class: 'btn small', type: 'button', onclick: pickSong }, 'Vælg sang…')));
    $('musicBox').className = 'card';
    fill($('musicBox'), kids);
  }
  async function slomo(cmd) {
    try { await post(S.room, { slomoCmd: { id: id8(), at: now(), ...cmd } }); addLocalLog('Kommando sendt til Hypnotisk lyd'); } catch (_) { showBanner('Kunne ikke sende'); }
    schedulePoll(100);
  }
  // Klar til næste tilskuer: siden glider tilbage til standardlyden
  async function resetSong() {
    try { await post(S.room, { music: null, slomoCmd: { id: id8(), at: now(), reset: true, speed: 1, ramp: 2 } }); addLocalLog('Tilbage til standardlyden'); } catch (_) { showBanner('Kunne ikke sende'); }
    schedulePoll(100);
  }
  async function pickAlt(a) {
    const m = D.state.music || {};
    try { await post(S.room, { music: { q: m.q || a.title, at: now(), src: 'dash', ok: true, id: a.id, title: a.title, artist: a.artist, art: a.art || '', alts: m.alts || [] } }); addLocalLog(`Sang skiftet til ${a.title}`); }
    catch (_) { showBanner('Kunne ikke sende'); }
    schedulePoll(100);
  }
  async function pickSong() {
    const q = (prompt('Sang (søges i relæets musik-kanal):') || '').trim();
    if (!q) return;
    try { await post(S.room, { music: { q, at: now(), src: 'dash' } }); } catch (_) { showBanner('Kunne ikke sende'); }
    schedulePoll(400);
  }

  async function api(path, opt) {
    const sep = path.includes('?') ? '&' : '?';
    const r = await fetch(RELAY + path + sep + 'c=dashboard', { cache: 'no-store', ...opt });
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }
  const post = (room, patch) => api('/r/' + room, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(patch) });

  // ---------- PIN ----------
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
    addLocalLog('⚠︎ ' + text);
  }
  let bannerTimer = 0;
  function showBanner(text) {
    $('banner').textContent = text; $('banner').hidden = false;
    clearTimeout(bannerTimer); bannerTimer = setTimeout(() => { $('banner').hidden = true; }, 15000);
  }

  // ---------- Data ----------
  const D = { relayOk: null, latency: 0, started: 0, statusOk: null, rooms: [], room: null, state: {}, lastPoll: 0, sseOk: false };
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
    D.lastPoll = now();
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
      try { const d = JSON.parse(e.data); setState(d.state); schedulePoll(150); } catch (_) {}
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
    const fieldAt = d.fieldAt(D.state || {});
    const last = Math.max(seenAt, fieldAt);
    const polling = d.poll && seenAt && now() - seenAt < 8000;
    let level = 'off', text = last ? 'Set ' + ago(last) : 'Ikke set';
    if (listening) { level = 'ok'; text = d.id === 'kbd' ? 'Åben nu' : 'Forbundet nu'; }
    else if (polling) { level = 'ok'; text = 'Henter nu'; }
    else if (d.id === 'kbd' && D.state.keysSeen && now() - at(D.state, 'keysSeen') < S.kbdMin * 60000) {
      level = 'ok'; text = 'Åbnet ' + ago(at(D.state, 'keysSeen'));
    } else if (d.id === 'app' && D.state.keysSync) { level = 'ok'; text = 'Indstillinger lagt i rummet ' + ago(at(D.state, 'keysSync')); }
    else if (last && now() - last < 30 * 60000) level = 'warn';
    const extra = [];
    if (d.id === 'kbd' && D.state.keysSeen) extra.push(D.state.keysSeen.full ? 'Fuld adgang ✓' : 'Fuld adgang mangler');
    if (d.id === 'kbd' && !listening) extra.push(d.note);
    if (via === 'lukket' && !listening) extra.push('Lukkede forbindelsen ' + ago(seenAt));
    return { level, text, extra, listening, online: listening || polling, last };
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
    return { q: inj.q || '', at: inj.at, age, acked, live: age < 15 * 60000 };
  }

  // ---------- Tjekliste ----------
  const CHECK_NAMES = { relay: 'Relæet svarer', app: 'Appen har lagt indstillinger i rummet', kbd: 'Tastaturet åbnet med fuld adgang',
    watch: 'Uret henter', fg: 'Fake Google er åben i rummet', peek: 'Peek er forbundet', rooms: 'Ingen enheder i forkerte rum', inject: 'Intet gammelt inject i kø' };
  function checks() {
    const out = [];
    const add = (id, ok, detail, warnOnly) => { if (S.checks[id]) out.push({ id, ok, label: CHECK_NAMES[id], detail, warnOnly }); };
    add('relay', !!D.relayOk, D.relayOk ? `${D.latency} ms` : 'Ingen forbindelse');
    const st = D.state || {};
    add('app', !!st.keysSync, st.keysSync ? ago(at(st, 'keysSync')) : 'Åbn SecretKeys-appen');
    const ks = st.keysSeen, kOk = ks && ks.full && now() - num(ks.at) < S.kbdMin * 60000;
    add('kbd', !!kOk, ks ? (ks.full ? 'Åbnet ' + ago(ks.at) : 'Fuld adgang mangler') : 'Åbn tastaturet én gang');
    const dv = Object.fromEntries(DEVICES.map((d) => [d.id, devInfo(d)]));
    add('watch', dv.watch.online, dv.watch.online ? 'Henter nu' : dv.watch.text);
    add('fg', dv.fg.listening, dv.fg.listening ? 'Forbundet nu' : 'Åbn soeg.vercel.app/?r=' + S.room);
    add('peek', dv.peek.listening, dv.peek.text);
    const stray = strayDevices();
    add('rooms', !stray.length, stray.length ? stray.map((s) => `${whoName(s.who)} i "${s.room}"`).join(', ') : 'Alle i "' + S.room + '"');
    const inj = injectInfo();
    const badInj = inj && inj.live && !inj.acked;
    add('inject', !badInj, badInj ? `"${inj.q}" venter (${Math.ceil((15 * 60000 - inj.age) / 60000)} min tilbage)` : 'Tom');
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
        if (S.alarms[k]) alarm((k === 'relay' ? 'Relæet' : DEVICES.find((d) => d.id === k).name) + ' faldt ud');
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
    }
  }
  function ingestState(st) { for (const f of ['google', 'lock', 'inject']) histFrom(f, st[f], S.room); }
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
      case 'google': return `Søgning: «${v.q || ''}»` + (v.via ? ` (${v.via === 'keys' ? 'tastatur' : v.via === 'cursor' ? 'markør' : v.via})` : '');
      case 'keys': return (v.done ? 'Tastatur færdig: ' : 'Tastatur: ') + `«${v.text || ''}»` + (v.real && v.real !== v.text ? ` (tastet: ${v.real})` : '');
      case 'keysSeen': return 'Tastatur åbnet' + (v.full ? ' (fuld adgang)' : '');
      case 'keysSync': return 'Appens indstillinger synkroniseret';
      case 'keysTest': return 'Test af relæet fra appen';
      case 'keysCmd': return 'Kommando: ' + (v.force != null ? `force «${v.force}»` : v.ghost != null ? `spøgelse «${v.ghost}»` : v.insert != null ? `indsæt «${v.insert}»` : v.arm != null ? (v.arm ? 'force til' : 'force fra') : '?');
      case 'inject': return `Inject: «${v.q || ''}»`;
      case 'injectAck': return 'Inject hentet af Fake Google';
      case 'lock': return `Låseskærm: ${v.digits || ''}` + (v.done ? ' ✓' : '') + (v.text ? ` (${v.text})` : '') + (v.unlocked ? ' · låst op' : '');
      case 'dashPing': return 'Ping fra dashboardet';
      case 'music': return v.ok === false ? `Musik: ingen sang for «${v.q || ''}»` : v.title ? `Musik: ${v.title} – ${v.artist || ''}` : `Musik: søger «${v.q || ''}»`;
      case 'slomo': return `Hypnotisk lyd: ${v.state || ''}` + (v.title ? ` · ${v.title}` : '') + (v.speed ? ` · ${v.speed}×` : '');
      case 'slomoCmd': return 'Hypnotisk lyd: ' + (v.reset ? 'standardlyd ' : '') + (v.speed != null ? `fart ${v.speed}×` : '') + (v.play === true ? ' afspil' : v.play === false ? ' pause' : '');
      default: return `${f}: ${p.length > 70 ? p.slice(0, 69) + '…' : p}`;
    }
  }
  function logItem(e) {
    return Object.entries(e.fields || {}).map(([f, p]) => h('div', { class: 'item' },
      h('div', { class: 'time' }, clock(e.at)),
      h('div', { class: 'body' }, h('div', { class: 't' }, describe(f, p)), h('div', { class: 's' }, h('span', { class: 'tag who' }, whoName(e.who)), e.local ? '' : f))));
  }

  // ---------- Render ----------
  let tab = 'status', logFilter = 'alle', logMode = 'live';
  const openRooms = new Set();
  function render() {
    $('roomName').textContent = S.room;
    document.querySelectorAll('.cur-room').forEach((e) => { e.textContent = S.room; });
    $('relayDot').className = 'dot ' + (D.relayOk ? 'ok' : D.relayOk === false ? 'bad' : '');
    $('relayText').textContent = D.relayOk ? `Relæ ok · ${D.latency} ms` : D.relayOk === false ? 'Relæet svarer ikke' : 'Forbinder…';

    const ch = checks();
    const bad = ch.filter((c) => !c.ok);
    $('showDot').className = 'dot big ' + (bad.length ? 'bad' : 'ok');
    $('showSummary').textContent = bad.length ? `${bad.length} ting mangler: ${bad.map((c) => c.label.toLowerCase()).join(', ')}` : 'Alt klar';
    renderShow(ch);
    watchDropouts();

    if (tab === 'status') renderStatus(ch);
    if (tab === 'rooms') renderRooms();
    if (tab === 'log') renderLog();
    if (tab === 'more') renderInfo();
  }

  function renderStatus(ch) {
    const cards = DEVICES.map((d) => {
      const i = devInfo(d);
      return h('div', { class: 'dev ' + i.level },
        h('div', { class: 'name' }, h('span', { class: 'dot ' + i.level }), d.name),
        h('div', { class: 'sub' }, i.text), ...i.extra.map((x) => h('div', { class: 'sub' }, x)));
    });
    const r = D.room || {};
    for (const [w, s] of Object.entries(r.seen || {})) {
      if (KNOWN.has(w)) continue;
      cards.push(h('div', { class: 'dev' }, h('div', { class: 'name' }, h('span', { class: 'dot' }), w), h('div', { class: 'sub' }, 'Set ' + ago(s.at))));
    }
    if (D.statusOk === false) cards.push(h('div', { class: 'dev warn' }, h('div', { class: 'name' }, 'Relæet er gammelt'), h('div', { class: 'sub' }, 'Viser kun felterne i rummet')));
    fill($('devices'), cards);

    const inj = injectInfo();
    if (!inj) { $('injectBox').className = 'card muted'; fill($('injectBox'), ['Intet i kø']); }
    else {
      const left = Math.ceil((15 * 60000 - inj.age) / 60000);
      const state = inj.acked ? 'Hentet af Fake Google' : !inj.live ? 'Udløbet (over 15 min)' : devInfo(DEVICES[0]).listening ? `Tastaturet er åbent og har fået det (${left} min tilbage)` : `Venter · kører ved næste åbning (${left} min tilbage)`;
      $('injectBox').className = 'card';
      fill($('injectBox'), [h('div', { class: 't' }, `«${inj.q}»`), h('div', { class: 's', style: 'color:var(--mute);font-size:13px' }, `${state} · sendt ${ago(inj.at)}`),
        h('div', { class: 'room-actions' }, h('button', { class: 'btn small danger', type: 'button', onclick: () => send('injectCancel') }, 'Annullér'))]);
    }
    renderMusic();
    fill($('checks'), ch.map((c) => h('div', { class: 'item' }, h('span', { class: 'dot ' + (c.ok ? 'ok' : 'bad') }),
      h('div', { class: 'body' }, h('div', { class: 't' }, c.label), h('div', { class: 's' }, c.detail)))));
    const log = allLog().slice(-6).reverse();
    fill($('latest'), log.flatMap(logItem).slice(0, 6));
  }

  function allLog() {
    const log = ((D.room && D.room.log) || []).concat(localLog);
    return log.sort((a, b) => a.at - b.at);
  }

  function renderRooms() {
    const stray = new Set(strayDevices().map((s) => s.room));
    const list = D.rooms.length ? D.rooms : [{ id: S.room, listeners: [], seen: {}, fields: {}, rev: 0, touched: 0 }];
    fill($('rooms'), list.map((r) => {
      const lis = (r.listeners || []).filter((l) => l.who !== 'dashboard').map((l) => whoName(l.who));
      const nf = Object.keys(r.fields || {}).length;
      const isCur = r.id === S.room;
      const open = openRooms.has(r.id);
      const seen = Object.entries(r.seen || {}).filter(([w]) => w !== 'dashboard');
      return h('div', { class: 'item' + (isCur ? ' cur' : stray.has(r.id) ? ' warn' : '') },
        h('span', { class: 'dot ' + (lis.length ? 'ok' : stray.has(r.id) ? 'warn' : '') }),
        h('div', { class: 'body' },
          h('div', { class: 't', onclick: () => { open ? openRooms.delete(r.id) : openRooms.add(r.id); renderRooms(); } },
            r.id, ' ', isCur ? h('span', { class: 'tag g' }, 'mit rum') : null, stray.has(r.id) ? h('span', { class: 'tag y' }, 'forkert rum?') : null),
          h('div', { class: 's' }, `${nf} felter · ${lis.length ? 'lytter: ' + lis.join(', ') : 'ingen lytter'} · ${ago(r.touched)}`),
          open ? h('div', { class: 'room-detail' },
            h('div', null, 'Felter: ' + (Object.keys(r.fields || {}).join(', ') || 'ingen')),
            h('div', null, 'Set: ' + (seen.map(([w, s]) => `${whoName(w)} (${s.via}, ${ago(s.at)})`).join(', ') || 'ingen')),
            ...(r.log || []).slice(-5).reverse().flatMap((e) => Object.entries(e.fields).map(([f, p]) => h('div', null, `${clock(e.at)} ${whoName(e.who)}: ${describe(f, p)}`)))) : null,
          h('div', { class: 'room-actions' },
            isCur ? null : h('button', { class: 'btn small', type: 'button', onclick: () => setRoom(r.id) }, 'Brug som mit rum'),
            h('button', { class: 'btn small', type: 'button', onclick: () => confirmSheet(`Ryd alle felter i "${r.id}"? Enhederne bliver forbundet.`, () => clearRoom(r.id)) }, 'Ryd felter'),
            h('button', { class: 'btn small danger', type: 'button', onclick: () => confirmSheet(`Slet rummet "${r.id}" helt?`, () => deleteRoom(r.id)) }, 'Slet rum'))));
    }));
  }
  async function clearRoom(id) {
    try {
      const r = await api('/r/' + id);
      const patch = Object.fromEntries(Object.keys(r.state || {}).map((k) => [k, null]));
      if (Object.keys(patch).length) await post(id, patch);
      addLocalLog(`Ryddede rummet "${id}"`);
    } catch (_) { showBanner('Kunne ikke rydde rummet'); }
    schedulePoll(50);
  }
  async function deleteRoom(id) {
    try { await api('/r/' + id, { method: 'DELETE' }); addLocalLog(`Slettede rummet "${id}"`); } catch (_) { showBanner('Kunne ikke slette rummet'); }
    schedulePoll(50);
  }

  function renderLog() {
    $('logLive').hidden = logMode !== 'live'; $('logHist').hidden = logMode !== 'hist';
    document.querySelectorAll('#logSeg button').forEach((b) => b.classList.toggle('on', b.dataset.v === logMode));
    if (logMode === 'live') {
      const log = allLog();
      const whos = ['alle', ...new Set(log.map((e) => e.who))];
      fill($('logFilter'), whos.map((w) => h('button', { type: 'button', class: w === logFilter ? 'on' : null, onclick: () => { logFilter = w; renderLog(); } }, w === 'alle' ? 'Alle' : whoName(w))));
      fill($('logList'), log.filter((e) => logFilter === 'alle' || e.who === logFilter).reverse().flatMap(logItem));
    } else {
      fill($('histList'), HIST.slice().reverse().map((x) => h('div', { class: 'item' },
        h('div', { class: 'time' }, dayClock(x.at)),
        h('div', { class: 'body' }, h('div', { class: 't' }, x.text), h('div', { class: 's' }, [x.kind, x.who, x.room !== 'keys' ? 'rum ' + x.room : ''].filter(Boolean).join(' · '))))));
    }
  }

  function renderInfo() {
    fill($('relayInfo'), [
      h('div', null, D.relayOk ? `Svarer på ${D.latency} ms` : 'Svarer ikke'),
      D.started ? h('div', null, `Startet ${ago(D.started)} (${dayClock(D.started)}). Ved genstart er rummene tomme, til apps sender igen.`) : null,
      h('div', null, `${D.rooms.length} rum i hukommelsen`),
      h('div', null, `Live-forbindelse til "${S.room}": ${D.sseOk ? 'ja' : 'nej'}`),
    ]);
  }

  // ---------- Show-tilstand ----------
  let wakeLock = null;
  function renderShow(ch) {
    if ($('show').hidden) return;
    const bad = ch.filter((c) => !c.ok);
    $('showCircle').className = 'show-circle ' + (bad.length ? 'bad' : 'ok');
    $('showWord').textContent = bad.length ? 'IKKE KLAR' : 'KLAR';
    fill($('showReasons'), ch.map((c) => h('div', null, h('span', { class: 'dot ' + (c.ok ? 'ok' : 'bad') }), c.ok ? c.label : `${c.label}: ${c.detail}`)));
  }
  async function openShow() {
    $('show').hidden = false; render();
    if (S.wake && navigator.wakeLock) { try { wakeLock = await navigator.wakeLock.request('screen'); } catch (_) {} }
  }
  function closeShow() { $('show').hidden = true; if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } }

  // ---------- Test ----------
  async function send(kind) {
    const word = $('tWord').value.trim() || 'Kaffe';
    const n = $('tNum').value.replace(/\D/g, '') || '1234';
    const t = now(), id = id8();
    const room = S.room;
    const kbdOpen = devInfo(DEVICES[0]).listening;
    const kbdNote = kbdOpen ? 'Tastaturet er åbent: kører nu.' : 'Tastaturet er lukket: kører ved næste åbning (inden 15 min).';
    const res = (el, ok, text) => { $(el).className = 'res ' + (ok ? 'ok' : 'bad'); $(el).textContent = text; };
    try {
      switch (kind) {
        case 'force': await post(room, { keysCmd: { id, at: t, force: word } }); res('rKbd', true, `Force «${word}» sendt. ${kbdNote}`); break;
        case 'number': await post(room, { keysCmd: { id, at: t, force: n } }); res('rKbd', true, `Force «${n}» sendt. ${kbdNote}`); break;
        case 'ghost': await post(room, { keysCmd: { id, at: t, ghost: word } }); res('rKbd', true, `Spøgelse «${word}» sendt. ${kbdNote}`); break;
        case 'insert': await post(room, { keysCmd: { id, at: t, insert: word } }); res('rKbd', true, `Indsæt «${word}» sendt. ${kbdNote}`); break;
        case 'arm1': await post(room, { keysCmd: { id, at: t, arm: true } }); res('rKbd', true, `Force til sendt. ${kbdNote}`); break;
        case 'arm0': await post(room, { keysCmd: { id, at: t, arm: false } }); res('rKbd', true, `Force fra sendt. ${kbdNote}`); break;
        case 'inject': {
          await post(room, { inject: { id, q: word, at: t } });
          res('rFg', true, `Inject «${word}» sendt. Fake Google springer til Google, tastaturet bruger det efter appens indstilling.`);
          break;
        }
        case 'injectCancel': await post(room, { inject: null }); res('rFg', true, 'Inject fjernet fra rummet.'); break;
        case 'peekWord': await post(room, { google: { q: word, at: t, via: 'dash' }, googleLive: { q: word, at: t, done: true } }); res('rPeek', true, `«${word}» sendt. Uret vibrerer, Peek viser det.`); break;
        case 'peekNum': await post(room, { google: { q: n, at: t, via: 'dash' }, googleLive: { q: n, at: t, done: true } }); res('rPeek', true, `«${n}» sendt (også "tilskuerens tal" på låseskærmen).`); break;
        case 'cleanup': await post(room, { keysCmd: null, inject: null, dashPing: null, google: null, googleLive: null }); res('rClean', true, 'Testfelterne er ryddet.'); break;
      }
    } catch (_) {
      const el = { force: 'rKbd', number: 'rKbd', ghost: 'rKbd', insert: 'rKbd', arm1: 'rKbd', arm0: 'rKbd', inject: 'rFg', injectCancel: 'rFg', peekWord: 'rPeek', peekNum: 'rPeek', cleanup: 'rClean' }[kind];
      res(el, false, 'Kunne ikke sende. Svarer relæet?');
    }
    schedulePoll(100);
  }
  async function ping() {
    const t0 = performance.now();
    try {
      const t = now();
      const r = await post(S.room, { dashPing: { at: t } });
      const ms = Math.round(performance.now() - t0);
      const back = r.state && r.state.dashPing && r.state.dashPing.at === t;
      await post(S.room, { dashPing: null });
      $('rPing').className = 'res ok';
      $('rPing').textContent = `Skrev og læste igen på ${ms} ms${back ? '' : ' (men værdien kom ikke tilbage)'}. ${D.room ? (D.room.listeners || []).length : 0} lytter i "${S.room}".`;
    } catch (_) { $('rPing').className = 'res bad'; $('rPing').textContent = 'Relæet svarer ikke.'; }
  }

  // ---------- Bekræft ----------
  let sheetYes = null;
  function confirmSheet(text, yes) { $('sheetText').textContent = text; sheetYes = yes; $('sheet').hidden = false; }

  // ---------- Indstillinger ----------
  function setRoom(r) {
    r = cleanRoom(r);
    if (r.length < 3 || r === S.room) return;
    S.room = r; save(); $('sRoom').value = r;
    D.room = null; D.state = {};
    connectSSE(); schedulePoll(0);
  }
  function buildSettings() {
    $('sRoom').value = S.room;
    $('sRoom').addEventListener('change', () => setRoom($('sRoom').value));
    $('sKbdMin').value = String(S.kbdMin);
    $('sKbdMin').addEventListener('change', () => { S.kbdMin = Number($('sKbdMin').value); save(); render(); });
    fill($('sChecks'), Object.entries(CHECK_NAMES).map(([k, label]) => h('label', { class: 'item' }, h('div', { class: 'body' }, label),
      h('input', { type: 'checkbox', checked: S.checks[k], onchange: (e) => { S.checks[k] = e.target.checked; save(); render(); } }))));
    const AL = { relay: 'Relæet', watch: 'Uret', fg: 'Fake Google', peek: 'Peek', app: 'SecretKeys-app' };
    fill($('sAlarms'), Object.entries(AL).map(([k, label]) => h('label', { class: 'item' }, h('div', { class: 'body' }, label),
      h('input', { type: 'checkbox', checked: S.alarms[k], onchange: (e) => { S.alarms[k] = e.target.checked; save(); } }))));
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
  function start() {
    if (started) return; started = true;
    document.body.classList.toggle('dim', S.dim);
    buildSettings();
    document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => {
      tab = b.dataset.tab;
      document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
      document.querySelectorAll('.tab').forEach((s) => { s.hidden = s.dataset.tab !== tab; });
      window.scrollTo(0, 0); render();
    }));
    document.querySelectorAll('#logSeg button').forEach((b) => b.addEventListener('click', () => { logMode = b.dataset.v; renderLog(); }));
    document.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => send(b.dataset.t)));
    $('tPing').onclick = ping;
    $('roomPill').onclick = () => document.querySelector('#tabs button[data-tab="more"]').click();
    $('showBtn').onclick = () => { unlockAudio(); openShow(); };
    $('showClose').onclick = closeShow;
    $('sheetNo').onclick = () => { $('sheet').hidden = true; };
    $('sheetYes').onclick = () => { $('sheet').hidden = true; if (sheetYes) sheetYes(); };
    $('histClear').onclick = () => confirmSheet('Ryd hele historikken på denne telefon?', () => { HIST = []; histKeys.clear(); localStorage.removeItem('dash.hist'); renderLog(); });
    $('histCopy').onclick = async () => {
      const txt = HIST.map((x) => `${dayClock(x.at)}\t${x.kind}\t${x.text}\t${x.who}`).join('\n');
      try { await navigator.clipboard.writeText(txt); $('histCopy').textContent = 'Kopieret ✓'; } catch (_) { $('histCopy').textContent = 'Kunne ikke kopiere'; }
      setTimeout(() => { $('histCopy').textContent = 'Kopiér'; }, 1500);
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { connectSSE(); schedulePoll(0); } });
    setInterval(() => { if (D.room) ingestLog(D.room.log, S.room); }, 5000);
    setInterval(render, 1000);
    connectSSE(); schedulePoll(0);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/dashboard/sw.js', { scope: '/dashboard/' }).catch(() => {});
  }

  buildPad();
  const until = Number(localStorage.getItem('dash.until') || 0);
  if (sessionStorage.getItem('dash.open') || until > now()) unlock(false);
})();
