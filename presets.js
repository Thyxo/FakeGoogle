// Presets til Inject (send.html / list.html). Samme koder som Peek-appen.
// Format: { id, name, mode?, items: [{ seq: "UU", value: "Jupiter" }] }   seq: U=op, R=højre, D=ned, L=venstre
(() => {
  const DIG = { 1: 'U', 2: 'R', 3: 'D', 4: 'L' };

  // 20-liste: numrene 1–4 og 11–44 (cifre 1–4) → swipes.
  const NUM20 = [1, 2, 3, 4, 11, 12, 13, 14, 21, 22, 23, 24, 31, 32, 33, 34, 41, 42, 43, 44];
  const numSeq = (n) => String(n).split('').map((d) => DIG[d]).join('');
  function list20(id, name, names, mode) {
    return { id, name, mode, items: NUM20.slice(0, names.length).map((n, i) => ({ seq: numSeq(n), value: names[i], n })) };
  }

  // Kort (53): 1. swipe = kulør, resten = værdi. Kun kulør = konge. DDD = joker.
  function cards() {
    const suits = [['U', 'spar'], ['R', 'hjerter'], ['D', 'klør'], ['L', 'ruder']];
    const vals = [['U', 'es'], ['R', '2'], ['D', '3'], ['L', '4'], ['UU', '5'], ['UR', '6'], ['UD', '7'], ['UL', '8'],
                  ['RU', '9'], ['RR', '10'], ['RD', 'knægt'], ['RL', 'dame']];
    const items = [];
    for (const [s, sn] of suits) {
      for (const [v, vn] of vals) items.push({ seq: s + v, value: sn + ' ' + vn });
      items.push({ seq: s, value: sn + ' konge' });
    }
    items.push({ seq: 'DDD', value: 'joker' });
    return { id: 'kort', name: 'Kort (53)', mode: 'images', items };
  }

  const BUILTIN = [
    { id: 'planeter', name: 'Planeter', mode: 'images', items: [
      { seq: 'U', value: 'Merkur' }, { seq: 'R', value: 'Venus' }, { seq: 'D', value: 'Jorden' }, { seq: 'L', value: 'Mars' },
      { seq: 'UU', value: 'Jupiter' }, { seq: 'RR', value: 'Saturn' }, { seq: 'DD', value: 'Uranus' }, { seq: 'LL', value: 'Neptun' },
      { seq: 'UD', value: 'Pluto' } ] },
    cards(),
    list20('byer', 'Byer (20)', ['København', 'Paris', 'London', 'Rom', 'Berlin', 'Madrid', 'Amsterdam', 'Stockholm', 'Oslo', 'Wien',
      'Prag', 'Barcelona', 'New York', 'Tokyo', 'Sydney', 'Dubai', 'Istanbul', 'Venedig', 'Lissabon', 'Reykjavik'], 'images'),
  ];
  BUILTIN.forEach((p) => { p.builtin = true; });

  const KEY = 'fg_presets';
  function custom() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } }
  function saveCustom(arr) { try { localStorage.setItem(KEY, JSON.stringify(arr)); } catch (e) {} }
  function all() { return BUILTIN.concat(custom()); }
  function get(id) { return all().find((p) => p.id === id) || null; }

  // Retning ud fra bevægelse. Dominerende akse vinder; under min-afstand → null.
  function direction(dx, dy, min = 30) {
    if (Math.hypot(dx, dy) < min) return null;
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : (dy > 0 ? 'D' : 'U');
  }
  function decode(seq, preset) {
    const it = preset && preset.items.find((i) => i.seq === seq);
    return it ? it.value : null;
  }

  window.FG_PRESETS = { BUILTIN, NUM20, numSeq, list20, all, get, custom, saveCustom, direction, decode };
})();
