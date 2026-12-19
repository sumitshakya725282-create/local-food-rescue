'use strict';
// Tiny JSON-file store for local runs. On Netlify the function uses Netlify Blobs instead.
const fs = require('fs');
const path = require('path');
const { seed } = require('./lib/api');

const FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'db.json');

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
