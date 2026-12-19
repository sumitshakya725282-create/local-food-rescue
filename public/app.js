'use strict';
// Default centre: Kanpur. Replace with your city or use "Use my location".
let center = { lat: 26.4499, lng: 80.3319 };
let map, postMap, markers = [], postMarker = null, postLatLng = { ...center };
const $ = (s) => document.querySelector(s);

function toast(msg, ms = 6000) {
  const t = $('#toast');
  t.textContent = msg;
  t.style.display = 'block';
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.style.display = 'none'), ms);
}

async function api(path, opts) {
  const res = await fetch(path, opts && { ...opts, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(opts.body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

function minsLeft(iso) {
  return Math.max(0, Math.round((new Date(iso) - Date.now()) / 60000));
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function initMaps() {
  if (typeof L === 'undefined') {
    $('#map').innerHTML = '<p style="padding:16px">Map could not load (offline?). The list on the right still works.</p>';
    return;
  }
  map = L.map('map').setView([center.lat, center.lng], 14);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
  postMap = L.map('postMap').setView([center.lat, center.lng], 14);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap contributors' }).addTo(postMap);
  postMarker = L.marker([postLatLng.lat, postLatLng.lng]).addTo(postMap);
  postMap.on('click', (e) => {
    postLatLng = { lat: e.latlng.lat, lng: e.latlng.lng };
    postMarker.setLatLng(e.latlng);
  });
}

async function loadListings() {
  const radius = $('#radius').value;
  const items = await api(`/api/listings?lat=${center.lat}&lng=${center.lng}&radius=${radius}`);
  const list = $('#list');
  list.innerHTML = '';
  markers.forEach((m) => m.remove());
  markers = [];
  if (!items.length) list.innerHTML = '<li>No food available nearby right now. Check back soon.</li>';
  for (const l of items) {
    const li = document.createElement('li');
    li.innerHTML = `
      <h3>${escapeHtml(l.title)}</h3>
      <div class="meta">${escapeHtml(l.shop)} · ${l.distanceKm} km · ${minsLeft(l.pickupBy)} min left · ID ${l.id}</div>
      <span class="tag ${l.price ? 'paid' : ''}">${l.price ? '₹' + l.price : 'Free'}</span>
      <span class="tag">${l.quantity} ${escapeHtml(l.unit)}</span>
      <p>${escapeHtml(l.description)}</p>
      <button data-id="${l.id}">Claim</button>`;
    li.querySelector('button').addEventListener('click', () => claim(l.id));
    list.appendChild(li);
    if (map) {
      const m = L.marker([l.lat, l.lng]).addTo(map).bindPopup(`<b>${escapeHtml(l.title)}</b><br>${escapeHtml(l.shop)}`);
      markers.push(m);
    }
  }
}

async function claim(id) {
  const name = $('#claimerName').value.trim();
  if (!name) return toast('Please enter your name first.');
  try {
    const r = await api(`/api/listings/${id}/claim`, { method: 'POST', body: { name, type: $('#claimerType').value } });
    toast(`Claimed! Show this OTP at pickup: ${r.otp}  (Listing ID ${r.id})`, 20000);
    loadListings();
  } catch (e) { toast(e.message); }
}

async function loadImpact() {
  const i = await api('/api/impact');
  $('#meals').textContent = i.mealsSaved;
  $('#kg').textContent = i.kgSaved;
  $('#co2').textContent = i.co2eAvoidedKg;
}

document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
  document.querySelectorAll('.view').forEach((x) => x.classList.remove('active'));
  t.classList.add('active');
  $('#view-' + t.dataset.view).classList.add('active');
  if (map) { map.invalidateSize(); postMap.invalidateSize(); }
}));

$('#locate').addEventListener('click', () => {
  if (!navigator.geolocation) return toast('Location not supported in this browser.');
  navigator.geolocation.getCurrentPosition((pos) => {
    center = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    postLatLng = { ...center };
    if (map) { map.setView([center.lat, center.lng], 14); postMap.setView([center.lat, center.lng], 14); postMarker.setLatLng([center.lat, center.lng]); }
    loadListings();
  }, () => toast('Could not get your location.'));
});

$('#radius').addEventListener('change', loadListings);

$('#postForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  const msg = $('#postMsg');
  try {
    const r = await api('/api/listings', { method: 'POST', body: { ...f, lat: postLatLng.lat, lng: postLatLng.lng } });
    msg.className = 'msg';
    msg.textContent = `Posted! Listing ID ${r.id}. Nearby users and NGOs can now claim it.`;
    e.target.reset();
    loadListings();
  } catch (err) { msg.className = 'msg err'; msg.textContent = err.message; }
});

$('#pickupForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target));
  const msg = $('#pickupMsg');
  try {
    await api(`/api/listings/${f.id}/collect`, { method: 'POST', body: { otp: f.otp } });
    msg.className = 'msg';
    msg.textContent = 'Pickup confirmed. Meal rescued!';
    e.target.reset();
    loadImpact();
  } catch (err) { msg.className = 'msg err'; msg.textContent = err.message; }
});

initMaps();
loadListings();
loadImpact();
setInterval(loadListings, 30000);
