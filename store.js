'use strict';
// Tiny JSON-file store. Swap this module for Firebase/Firestore in production.
const fs = require('fs');
const path = require('path');

const FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'db.json');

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

function load() {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    const db = seed();
    save(db);
    return db;
  }
}

function save(db) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(db, null, 2));
}

module.exports = { load, save };
