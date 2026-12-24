// Live details for the four ticketed flights only, so nobody else can use up the free quota.
//   GET /api/flight?n=QR4783&d=2027-03-06
// With AERODATABOX_KEY set: status, revised times, terminal and gate.
// Without it (or if it fails): live position of the two IndiGo flights from adsb.lol (ODbL).
const DOH = [25.273, 51.608], COK = [10.152, 76.402];
const FLIGHTS = {
  // dep: scheduled departure in minutes after 00:00 UTC of the local departure date
  QR018: { ask: 'QR18', from: 'DUB', to: 'DOH', dep: 14 * 60 + 5 },
  QR4782: { ask: '6E1324', from: 'DOH', to: 'COK', dep: 4 * 60 + 10, radar: 'IGO1324', dest: COK },
  QR4783: { ask: '6E1323', from: 'COK', to: 'DOH', dep: 9 * 60 + 40, radar: 'IGO1323', dest: DOH },
  QR019: { ask: 'QR19', from: 'DOH', to: 'DUB', dep: -90 },
};
const HOUR = 36e5;

const time = t => {
  const ms = t && t.utc ? Date.parse(t.utc.replace(' ', 'T')) : NaN;
  return Number.isNaN(ms) ? null : ms;
};
const side = s => {
  s = s || {};
  return {
    scheduled: time(s.scheduledTime),
    revised: time(s.runwayTime) || time(s.revisedTime) || time(s.predictedTime),
    terminal: s.terminal || null, gate: s.gate || null,
    desk: s.checkInDesk || null, belt: s.baggageBelt || null,
  };
};

async function get(url, headers) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  if (r.status === 204) return null;
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const body = await r.text();
  return body ? JSON.parse(body) : null;
}

async function full(f, date, key) {
  const list = await get(
    `https://prod.api.market/api/v1/aedbx/aerodatabox/flights/number/${f.ask}/${date}?dateLocalRole=Departure`,
    { 'x-api-market-key': key });
  const x = Array.isArray(list) && list.find(i =>
    i.departure?.airport?.iata === f.from && i.arrival?.airport?.iata === f.to);
  return x ? { source: 'status', status: x.status || 'Unknown', dep: side(x.departure), arr: side(x.arrival) } : null;
}

function km([a, b], [c, d]) {
  const r = Math.PI / 180;
  const h = Math.sin((c - a) * r / 2) ** 2 +
    Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

async function radar(f) {
  const j = await get('https://api.adsb.lol/v2/callsign/' + f.radar, {});
  const p = j?.ac?.find(a => typeof a.lat === 'number' && typeof a.lon === 'number');
  if (!p) return null;
  const left = km([p.lat, p.lon], f.dest), ground = p.alt_baro === 'ground';
  const speed = (p.gs || 0) * 1.852;
  return {
    source: 'radar', ground, km: Math.round(left),
    minutes: !ground && speed > 200 ? Math.round(left / speed * 60 + 10) : null,
  };
}

module.exports = async (req, res) => {
  const { n, d } = req.query, f = Object.hasOwn(FLIGHTS, n) ? FLIGHTS[n] : null;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? Date.parse(d + 'T00:00:00Z') : NaN;
  if (!f || Number.isNaN(day)) return res.status(400).json({ error: 'unknown flight' });

  const now = Date.now(), dep = day + f.dep * 6e4, key = process.env.AERODATABOX_KEY;
  const send = (body, seconds) => {
    res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
    res.setHeader('Vercel-CDN-Cache-Control', `max-age=${seconds}`);
    res.status(200).json({ ...body, at: now, auto: Boolean(key) });
  };
  if (now < dep - 24 * HOUR || now > dep + 14 * HOUR) return send({ source: 'none' }, 600);

  if (key) {
    try {
      const x = await full(f, d, key);
      if (x) return send(x, now < dep - 6 * HOUR ? 1800 : 600);
    } catch (e) { console.error('status lookup failed:', e.message); }
  }
  if (f.radar && now > dep - HOUR / 2) {
    try {
      const x = await radar(f);
      if (x) return send(x, 60);
    } catch (e) { console.error('radar lookup failed:', e.message); }
  }
  send({ source: 'none' }, 300);
};
