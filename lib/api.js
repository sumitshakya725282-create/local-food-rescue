'use strict';
// Pure API logic shared by the local server (server.js) and the Netlify Function.
// handle() mutates `db` in place and reports whether it changed via `dirty`.
const crypto = require('crypto');

// Rough conversion used for the impact dashboard (an estimate).
const KG_CO2E_PER_KG_FOOD = 2.5;

function seed() {
  const now = Date.now();
  const mins = (m) => new Date(now + m * 60000).toISOString();
  return {
    nextId: 5,
    listings: [
      { id: 1, shop: 'Sharma Sweets', title: 'Assorted mithai box', description: 'Fresh kaju katli and laddoo from today', quantity: 12, unit: 'pieces', kgEstimate: 3, price: 0, lat: 26.4499, lng: 80.3319, pickupBy: mins(90), status: 'available', createdAt: mins(-10), claimedBy: null, claimerType: null, otp: null },
      { id: 2, shop: 'Daily Bakery', title: 'Bread loaves and buns', description: 'Unsold bread from today', quantity: 8, unit: 'loaves', kgEstimate: 4, price: 20, lat: 26.4525, lng: 80.3350, pickupBy: mins(60), status: 'available', createdAt: mins(-25), claimedBy: null, claimerType: null, otp: null },
      { id: 3, shop: 'Spice Route Restaurant', title: 'Veg thali (dal, sabzi, rice)', description: 'Cooked at 7pm, packed hygienically', quantity: 25, unit: 'meals', kgEstimate: 10, price: 0, lat: 26.4470, lng: 80.3290, pickupBy: mins(45), status: 'available', createdAt: mins(-5), claimedBy: null, claimerType: null, otp: null }
    ],
    ngos: [
      { id: 1, name: 'Roti Bank Kanpur', verified: true, lat: 26.4510, lng: 80.3300 },
      { id: 2, name: 'Seva Foundation', verified: true, lat: 26.4480, lng: 80.3400 }
    ],
    impact: { mealsSaved: 0, kgSaved: 0, collections: 0 }
  };
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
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
  return changed;
}

/**
 * @param {object} db            the database object (mutated in place)
 * @param {string} method        HTTP method
 * @param {string} pathname      e.g. /api/listings
 * @param {URLSearchParams} q    query params
 * @param {object} b             parsed JSON body ({} if none)
 * @returns {{status:number, body:any, dirty:boolean}}
 */
function handle(db, method, pathname, q, b) {
  let dirty = expireOld(db);
  const out = (status, body) => ({ status, body, dirty });

  if (method === 'GET' && pathname === '/api/listings') {
    const lat = parseFloat(q.get('lat'));
    const lng = parseFloat(q.get('lng'));
    const radius = parseFloat(q.get('radius') || '5');
    let list = db.listings.filter((l) => l.status === 'available');
    if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
      list = list
        .map((l) => ({ ...l, distanceKm: +haversineKm(lat, lng, l.lat, l.lng).toFixed(2) }))
        .filter((l) => l.distanceKm <= radius)
        .sort((a, c) => a.distanceKm - c.distanceKm);
    }
    return out(200, list.map(publicView));
  }

  if (method === 'POST' && pathname === '/api/listings') {
    for (const k of ['shop', 'title', 'quantity', 'lat', 'lng', 'pickupMinutes']) {
      if (b[k] === undefined || b[k] === '') return out(400, { error: `Missing field: ${k}` });
    }
    const quantity = Number(b.quantity);
    const pickupMinutes = Number(b.pickupMinutes);
    if (!(quantity > 0) || !(pickupMinutes > 0)) return out(400, { error: 'quantity and pickupMinutes must be positive numbers' });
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
    dirty = true;
    return out(201, publicView(listing));
  }

  let m = pathname.match(/^\/api\/listings\/(\d+)\/claim$/);
  if (method === 'POST' && m) {
    const l = db.listings.find((x) => x.id === Number(m[1]));
    if (!l) return out(404, { error: 'Listing not found' });
    if (l.status !== 'available') return out(409, { error: `Listing is already ${l.status}` });
    if (!b.name) return out(400, { error: 'Missing field: name' });
    l.status = 'claimed';
    l.claimedBy = String(b.name).slice(0, 80);
    l.claimerType = b.type === 'ngo' ? 'ngo' : 'user';
    l.otp = String(crypto.randomInt(1000, 10000));
    l.claimedAt = new Date().toISOString();
    dirty = true;
    // The OTP is returned only here, to the claimer. The shop asks for it at pickup.
    return out(200, { ...publicView(l), otp: l.otp });
  }

  m = pathname.match(/^\/api\/listings\/(\d+)\/collect$/);
  if (method === 'POST' && m) {
    const l = db.listings.find((x) => x.id === Number(m[1]));
    if (!l) return out(404, { error: 'Listing not found' });
    if (l.status !== 'claimed') return out(409, { error: `Listing is ${l.status}, not claimed` });
    if (String(b.otp) !== l.otp) return out(403, { error: 'Wrong OTP' });
    l.status = 'collected';
    l.collectedAt = new Date().toISOString();
    db.impact.mealsSaved += l.unit === 'meals' ? l.quantity : Math.round(l.kgEstimate * 2.5);
    db.impact.kgSaved = +(db.impact.kgSaved + l.kgEstimate).toFixed(1);
    db.impact.collections += 1;
    dirty = true;
    return out(200, publicView(l));
  }

  if (method === 'GET' && pathname === '/api/impact') {
    const i = db.impact;
    return out(200, { ...i, co2eAvoidedKg: +(i.kgSaved * KG_CO2E_PER_KG_FOOD).toFixed(1) });
  }

  if (method === 'GET' && pathname === '/api/ngos') {
    return out(200, db.ngos.filter((n) => n.verified));
  }

  return out(404, { error: 'Not found' });
}

module.exports = { handle, seed };
