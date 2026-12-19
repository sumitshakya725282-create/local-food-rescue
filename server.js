'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { load, save } = require('./store');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

// Rough conversion used for the impact dashboard (methane avoided is an estimate).
const KG_CO2E_PER_KG_FOOD = 2.5;

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

function send(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 1e6) { req.destroy(); reject(new Error('Body too large')); }
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try { resolve(JSON.parse(data)); } catch { reject(new Error('Invalid JSON')); }
    });
  });
}

// Hide the OTP from public views; only the claimer sees it in the claim response.
function publicView(l) {
  const { otp, ...rest } = l;
  return rest;
}

function expireOld(db) {
  const now = Date.now();
  let changed = false;
  for (const l of db.listings) {
    if (l.status === 'available' && new Date(l.pickupBy).getTime() < now) {
      l.status = 'expired';
      changed = true;
    }
  }
  if (changed) save(db);
}

async function handleApi(req, res, url) {
  const db = load();
  expireOld(db);
  const method = req.method;
  const p = url.pathname;

  // GET /api/listings?lat=&lng=&radius=
  if (method === 'GET' && p === '/api/listings') {
    const lat = parseFloat(url.searchParams.get('lat'));
    const lng = parseFloat(url.searchParams.get('lng'));
    const radius = parseFloat(url.searchParams.get('radius') || '5');
    let list = db.listings.filter((l) => l.status === 'available');
    if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
      list = list
        .map((l) => ({ ...l, distanceKm: +haversineKm(lat, lng, l.lat, l.lng).toFixed(2) }))
        .filter((l) => l.distanceKm <= radius)
        .sort((a, b) => a.distanceKm - b.distanceKm);
    }
    return send(res, 200, list.map(publicView));
  }

  // POST /api/listings  (shop posts surplus)
  if (method === 'POST' && p === '/api/listings') {
    const b = await readBody(req);
    const required = ['shop', 'title', 'quantity', 'lat', 'lng', 'pickupMinutes'];
    for (const k of required) {
      if (b[k] === undefined || b[k] === '') return send(res, 400, { error: `Missing field: ${k}` });
    }
    const quantity = Number(b.quantity);
    const pickupMinutes = Number(b.pickupMinutes);
    if (!(quantity > 0) || !(pickupMinutes > 0)) return send(res, 400, { error: 'quantity and pickupMinutes must be positive numbers' });
    const listing = {
      id: db.nextId++,
      shop: String(b.shop).slice(0, 80),
      title: String(b.title).slice(0, 120),
      description: String(b.description || '').slice(0, 300),
      quantity,
      unit: String(b.unit || 'meals').slice(0, 20),
      kgEstimate: Number(b.kgEstimate) || +(quantity * 0.4).toFixed(1),
      price: Math.max(0, Number(b.price) || 0),
      lat: Number(b.lat),
      lng: Number(b.lng),
      pickupBy: new Date(Date.now() + pickupMinutes * 60000).toISOString(),
      status: 'available',
      createdAt: new Date().toISOString(),
      claimedBy: null,
      claimerType: null,
      otp: null
    };
    db.listings.push(listing);
    save(db);
    return send(res, 201, publicView(listing));
  }

  // POST /api/listings/:id/claim  { name, type: 'user' | 'ngo' }
  let m = p.match(/^\/api\/listings\/(\d+)\/claim$/);
  if (method === 'POST' && m) {
    const b = await readBody(req);
    const l = db.listings.find((x) => x.id === Number(m[1]));
    if (!l) return send(res, 404, { error: 'Listing not found' });
    if (l.status !== 'available') return send(res, 409, { error: `Listing is already ${l.status}` });
    if (!b.name) return send(res, 400, { error: 'Missing field: name' });
    const type = b.type === 'ngo' ? 'ngo' : 'user';
    l.status = 'claimed';
    l.claimedBy = String(b.name).slice(0, 80);
    l.claimerType = type;
    l.otp = String(crypto.randomInt(1000, 10000));
    l.claimedAt = new Date().toISOString();
    save(db);
    // The OTP is returned only here, to the claimer. The shop asks for it at pickup.
    return send(res, 200, { ...publicView(l), otp: l.otp });
  }

  // POST /api/listings/:id/collect  { otp }  (shop confirms pickup)
  m = p.match(/^\/api\/listings\/(\d+)\/collect$/);
  if (method === 'POST' && m) {
    const b = await readBody(req);
    const l = db.listings.find((x) => x.id === Number(m[1]));
    if (!l) return send(res, 404, { error: 'Listing not found' });
    if (l.status !== 'claimed') return send(res, 409, { error: `Listing is ${l.status}, not claimed` });
    if (String(b.otp) !== l.otp) return send(res, 403, { error: 'Wrong OTP' });
    l.status = 'collected';
    l.collectedAt = new Date().toISOString();
    db.impact.mealsSaved += l.unit === 'meals' ? l.quantity : Math.round(l.kgEstimate * 2.5);
    db.impact.kgSaved = +(db.impact.kgSaved + l.kgEstimate).toFixed(1);
    db.impact.collections += 1;
    save(db);
    return send(res, 200, publicView(l));
  }

  // GET /api/impact
  if (method === 'GET' && p === '/api/impact') {
    const i = db.impact;
    return send(res, 200, { ...i, co2eAvoidedKg: +(i.kgSaved * KG_CO2E_PER_KG_FOOD).toFixed(1) });
  }

  // GET /api/ngos
  if (method === 'GET' && p === '/api/ngos') {
    return send(res, 200, db.ngos.filter((n) => n.verified));
  }

  return send(res, 404, { error: 'Not found' });
}

function serveStatic(req, res, url) {
  let rel = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    return serveStatic(req, res, url);
  } catch (e) {
    send(res, 400, { error: e.message });
  }
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`Local Food Rescue running at http://localhost:${PORT}`));
}

module.exports = server;
