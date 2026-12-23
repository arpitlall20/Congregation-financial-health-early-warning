// Warning-sign rules. No page code here, so the same file runs in the browser and in the tests.
const Engine = (() => {
  const FIELDS = ['congregation','year','offerings','property_income','grants','other_income','one_off_income',
    'ministry_costs','property_costs','other_costs','available_reserves','restricted_funds','regular_givers','days_late'];
  const OPTIONAL = ['restricted_funds','regular_givers','days_late'];

  // [level that raises a sign, level that makes it strong]. Starting assumptions, meant to be changed.
  const DEFAULTS = {
    index: 3,
    cover: [6, 3], runway: [5, 2], deficits: [2, 3], offerings: [4, 8], givers: [5, 10],
    ministry: [90, 60], reliance: [45, 65], property: [35, 50], late: [60, 180],
    points: [2, 6]
  };

  const money = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-AU');
  const one = n => (Math.round(n * 10) / 10).toLocaleString('en-AU');
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  const regular = r => r.offerings + r.property_income + r.grants + r.other_income;
  const spending = r => r.ministry_costs + r.property_costs + r.other_costs;
  const underlying = r => regular(r) - spending(r);
  const cover = r => spending(r) > 0 ? r.available_reserves / (spending(r) / 12) : null;

  // Yearly % change: the median of every pairwise growth rate, so one odd year cannot create a trend.
  function trend(rows, key, indexRate) {
    const v = rows.filter(r => r[key] != null).slice(-5);
    if (v.length < 3) return null;
    const s = [];
    for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++)
      s.push((Math.log(Math.max(v[j][key], 1)) - Math.log(Math.max(v[i][key], 1))) / (v[j].year - v[i].year) - Math.log(1 + indexRate / 100));
    return { rate: (Math.exp(median(s)) - 1) * 100, from: v[0].year, to: v.at(-1).year, a: v[0][key], b: v.at(-1)[key] };
  }

  const low = (v, [w, s]) => v < s ? 2 : v < w ? 1 : 0;    // trouble when small
  const high = (v, [w, s]) => v >= s ? 2 : v >= w ? 1 : 0; // trouble when large

  function assess(rows, T = DEFAULTS, latestYear) {
    rows = [...rows].sort((a, b) => a.year - b.year);
    const last = rows.at(-1), three = rows.slice(-3), signs = [];
    const add = (id, name, sev, fact, ask) => { if (sev) signs.push({ id, name, sev, fact, ask }); };
    latestYear ??= last.year;

    // Late, missing and skipped returns are looked at even when there is too little history for the rest.
    if (last.year < latestYear)
      add('late', 'Return not received', latestYear - last.year > 1 ? 2 : 1, `No ${latestYear} return. The figures here stop at ${last.year}.`,
        'Is the treasurer role filled, and would help completing the return be welcome?');
    else if (last.days_late != null)
      add('late', 'Return came in late', high(last.days_late, T.late), `The ${last.year} return arrived ${last.days_late} days after it was due.`,
        'Is the treasurer role filled, and is anyone sharing the load?');
    if (rows.length < 3)
      return { level: 'short', points: 0, signs, last, cover: cover(last), runway: null, rows };

    const res = three.map(underlying), avg = mean(res), c = cover(last), span = `${three[0].year} to ${last.year}`;
    const runway = avg < 0 ? last.available_reserves / -avg : null;
    if (runway != null)
      add('runway', 'Reserves are running down', low(runway, T.runway),
        `Regular income fell short of spending by ${money(-avg)} a year on average, ${span}. At that rate, available reserves of ${money(last.available_reserves)} last about ${one(runway)} years.`,
        'Was any of this shortfall a planned use of reserves, such as a one-off repair or a new ministry?');
    if (c != null)
      add('cover', 'Thin reserves', low(c, T.cover),
        `Available reserves of ${money(last.available_reserves)} cover ${one(c)} months of spending.`,
        'Are there other funds the congregation could properly use that the return does not show?');
    const def = three.filter(r => underlying(r) < -0.02 * spending(r)).length;
    add('deficits', 'Repeated shortfalls', high(def, T.deficits), `Regular income fell more than 2% short of spending in ${def} of the last 3 returns.`,
      'Does the church council know about the shortfalls, and does it have a plan?');
    const o = trend(rows, 'offerings', T.index);
    if (o) add('offerings', 'Offerings falling', high(-o.rate, T.offerings),
      `Offerings went from ${money(o.a)} in ${o.from} to ${money(o.b)} in ${o.to}. After ${one(T.index)}% a year for rising costs, that is a fall of about ${one(-o.rate)}% a year.`,
      'What has changed in the congregation: people moving, illness, deaths, or how people give?');
    const g = trend(rows, 'regular_givers', 0);
    if (g) add('givers', 'Fewer regular givers', high(-g.rate, T.givers),
      `Regular givers went from ${g.a} in ${g.from} to ${g.b} in ${g.to}.`,
      'Is giving now resting on a few households, and is that known to the leaders?');
    if (last.ministry_costs > 0) {
      const m = last.offerings / last.ministry_costs * 100;
      add('ministry', 'Offerings do not cover ministry', low(m, T.ministry), `Offerings paid for ${Math.round(m)}% of ministry costs in ${last.year}.`,
        'Is the current ministry placement still the right size, or could it be shared?');
    }
    const inc = regular(last);
    if (inc > 0) {
      const [what, v] = last.property_income >= last.grants ? ['property income', last.property_income] : ['grants', last.grants];
      add('reliance', `Relies on ${what}`, high(v / inc * 100, T.reliance), `${what[0].toUpperCase() + what.slice(1)} made up ${Math.round(v / inc * 100)}% of regular income in ${last.year}.`,
        what === 'grants' ? 'When does each grant end, and what happens then?' : 'When does each lease or hire agreement end, and how secure is the tenant?');
    }
    const sp = spending(last);
    if (sp > 0) add('property', 'Property costs are heavy', high(last.property_costs / sp * 100, T.property),
      `Property took ${Math.round(last.property_costs / sp * 100)}% of spending in ${last.year}.`, 'Was this a one-off repair, or is the building costing more than the congregation can carry?');
    if (last.one_off_income > 0 && underlying(last) < 0 && underlying(last) + last.one_off_income >= 0)
      add('masked', 'A one-off hides a shortfall', 1, `The ${last.year} return shows a surplus only because of ${money(last.one_off_income)} in one-off income. Without it there is a shortfall of ${money(-underlying(last))}.`,
        'Is the one-off money being treated as if it will come again?');
    const before = rows.slice(-5, -1).map(r => r.ministry_costs);
    if (before.length && median(before) > 0 && last.ministry_costs < 0.6 * median(before))
      add('vacancy', 'Ministry costs dropped sharply', 1, `Ministry costs were ${money(last.ministry_costs)} in ${last.year}, against a usual ${money(median(before))}. A vacancy can make the result look better than it is.`,
        'Is the ministry position vacant, and could the congregation afford to fill it?');

    signs.sort((a, b) => b.sev - a.sev);
    const sev = id => signs.find(s => s.id === id)?.sev || 0;
    const points = signs.reduce((n, s) => n + s.sev, 0);
    const level = sev('runway') === 2 || (sev('cover') === 2 && sev('deficits')) || points >= T.points[1] ? 'soon'
      : points >= T.points[0] ? 'watch' : 'none';
    return { level, points, signs, last, cover: c, runway, rows };
  }

  function assessAll(rows, T = DEFAULTS) {
    const by = new Map(), latest = Math.max(...rows.map(r => r.year)), first = Math.min(...rows.map(r => r.year));
    rows.forEach(r => by.has(r.congregation) ? by.get(r.congregation).push(r) : by.set(r.congregation, [r]));
    const rank = { soon: 0, watch: 1, short: 2, none: 3 };
    return [...by].map(([name, rs]) => {
      const a = assess(rs, T, latest);
      // What the rules would have said each year, using only the returns in hand by then.
      a.history = [];
      for (let y = first; y <= latest; y++) { const p = rs.filter(r => r.year <= y); a.history.push({ year: y, level: p.length ? assess(p, T, y).level : null }); }
      const years = new Set(rs.map(r => r.year)); a.gaps = [];
      for (let y = a.rows[0].year; y < a.last.year; y++) if (!years.has(y)) a.gaps.push(y);
      return { name, ...a };
    }).sort((a, b) => rank[a.level] - rank[b.level] || b.points - a.points || (a.runway ?? 1e9) - (b.runway ?? 1e9) || a.name.localeCompare(b.name));
  }

  function parseCSV(text) {
    const recs = []; let cell = '', rec = [], q = false;
    text = text.replace(/^\ufeff/, '');
    const sep = text.split(/\r?\n/, 1)[0].includes('\t') ? '\t' : ',';
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { rec.push(cell); cell = ''; }
      else if (ch === '\n') { rec.push(cell); recs.push(rec); rec = []; cell = ''; }
      else if (ch !== '\r') cell += ch;
    }
    if (cell || rec.length) { rec.push(cell); recs.push(rec); }
    const errors = [], rows = [], seen = new Set();
    const head = (recs.shift() || []).map(h => h.trim().toLowerCase().replace(/\s+/g, '_'));
    const missing = FIELDS.filter(f => !OPTIONAL.includes(f) && !head.includes(f));
    if (missing.length) return { rows, errors: ['Missing columns: ' + missing.join(', ')] };
    recs.forEach((rec, i) => {
      if (rec.every(c => !c.trim())) return;
      const line = i + 2, r = {}, bad = [];
      for (const f of FIELDS) {
        const raw = (rec[head.indexOf(f)] ?? '').trim();
        if (f === 'congregation') { r[f] = raw; if (!raw) bad.push('congregation is blank'); continue; }
        if (raw === '') { if (OPTIONAL.includes(f)) r[f] = null; else bad.push(`${f} is blank (enter 0 if it was nil)`); continue; }
        const n = Number(raw.replace(/[$,\s]/g, ''));
        if (!Number.isFinite(n)) bad.push(`${f} is not a number`);
        else if (n < 0 && f !== 'days_late' && f !== 'available_reserves') bad.push(`${f} is negative`);
        else if (f === 'year' && (!Number.isInteger(n) || n < 1950 || n > 2100)) bad.push('year is not a four-digit year');
        r[f] = n;
      }
      const k = r.congregation + '|' + r.year;
      if (!bad.length && seen.has(k)) bad.push(`second return for ${r.congregation} in ${r.year}`);
      if (bad.length) errors.push(`Line ${line}: ${bad.join('; ')}`); else { seen.add(k); rows.push(r); }
    });
    if (!rows.length && !errors.length) errors.push('No returns found under the header row.');
    return { rows, errors };
  }

  return { FIELDS, OPTIONAL, DEFAULTS, regular, spending, underlying, cover, trend, assess, assessAll, parseCSV, money, one };
})();
if (typeof module !== 'undefined') module.exports = Engine;
