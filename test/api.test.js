'use strict';
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');

// Use a throwaway DB file so tests never touch real data.
process.env.DATA_FILE = path.join(os.tmpdir(), `lfr-test-${Date.now()}.json`);
const server = require('../server');

let base;
test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
});
test.after(() => server.close());

const call = async (p, method = 'GET', body) => {
  const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
};

test('full flow: post, list, claim, wrong OTP, collect, impact', async () => {
  const posted = await call('/api/listings', 'POST', { shop: 'Test Shop', title: 'Samosas', quantity: 10, unit: 'meals', lat: 26.45, lng: 80.33, pickupMinutes: 30 });
  assert.strictEqual(posted.status, 201);
  assert.strictEqual(posted.data.otp, undefined, 'OTP must not leak on post');

  const nearby = await call('/api/listings?lat=26.45&lng=80.33&radius=2');
  assert.ok(nearby.data.some((l) => l.id === posted.data.id));
  assert.ok(nearby.data.every((l) => l.otp === undefined), 'OTP must not leak in listings');

  const claimed = await call(`/api/listings/${posted.data.id}/claim`, 'POST', { name: 'Roti Bank', type: 'ngo' });
  assert.strictEqual(claimed.status, 200);
  assert.match(claimed.data.otp, /^\d{4}$/);

  const again = await call(`/api/listings/${posted.data.id}/claim`, 'POST', { name: 'Someone else' });
  assert.strictEqual(again.status, 409);

  const bad = await call(`/api/listings/${posted.data.id}/collect`, 'POST', { otp: '0000x' });
  assert.strictEqual(bad.status, 403);

  const ok = await call(`/api/listings/${posted.data.id}/collect`, 'POST', { otp: claimed.data.otp });
  assert.strictEqual(ok.status, 200);

  const impact = await call('/api/impact');
  assert.strictEqual(impact.data.mealsSaved, 10);
  assert.ok(impact.data.co2eAvoidedKg > 0);
});

test('validation rejects bad input', async () => {
  const r = await call('/api/listings', 'POST', { shop: 'X' });
  assert.strictEqual(r.status, 400);
});
