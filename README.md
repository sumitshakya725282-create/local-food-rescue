# Local Food Rescue

**Turning tonight's leftovers into tomorrow's meals.**

Team **Infinite Looper**: Sumit Shakya, Anmol Shakya, Saransh Kushwaha, Shashank Katiyar

Around one third of all food produced worldwide is wasted. Restaurants, sweet shops and bakeries throw away good food every night, while people nearby go hungry. Local Food Rescue connects shops that have surplus food with nearby people and verified NGOs, within minutes.

## How it works

1. **Post**: a shop posts what is left, the quantity and a pickup window at closing time.
2. **Alert**: nearby users and NGOs see it on a live map (the prototype refreshes every 30 seconds; push alerts are on the roadmap).
3. **Claim**: someone claims it with one tap and receives a 4-digit OTP.
4. **Collect**: the shop confirms pickup by entering the OTP, and the impact dashboard updates.

## Features in this prototype

- Live map and list of available food, sorted by distance
- Free or discounted pricing, set by the shop
- Claim as a neighbour or as an NGO
- OTP-based pickup confirmation
- Impact dashboard: meals saved, kg of waste avoided, estimated CO₂e avoided
- Listings expire automatically when the pickup window ends

## Quick start

You only need **Node.js 18 or newer**. There are no dependencies to install.

```bash
git clone https://github.com/<your-username>/local-food-rescue.git
cd local-food-rescue
npm start
```

Open http://localhost:3000. Demo data is seeded on first run. The map uses Leaflet and OpenStreetMap from a CDN, so the browser needs internet for the map tiles.

Run the tests:

```bash
npm test
```

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/listings?lat=&lng=&radius=` | Available food near a point (radius in km) |
| POST | `/api/listings` | Shop posts surplus |
| POST | `/api/listings/:id/claim` | Claim a listing, returns the OTP to the claimer only |
| POST | `/api/listings/:id/collect` | Shop confirms pickup with the OTP |
| GET | `/api/impact` | Meals saved, kg saved, CO₂e avoided |
| GET | `/api/ngos` | Verified NGO partners |

## Project structure

```
server.js      HTTP server and API (Node built-ins only)
store.js       JSON-file storage (swap for Firebase in production)
public/        Frontend (HTML, CSS, JS, Leaflet map)
test/          API tests (node:test)
```

## Honest limitations

This is a hackathon prototype built to demonstrate the idea.

- No real user authentication. Shops, users and NGOs are not verified yet.
- Storage is a local JSON file, not a production database.
- No push notifications yet.
- Food safety rules and local regulations (for example FSSAI guidelines in India) must be handled before a real launch.
- The CO₂e figure uses a rough constant (2.5 kg CO₂e per kg of food) and is an estimate.

## Roadmap

| When | Goal |
| --- | --- |
| Next month | Pilot with 10 shops in one neighbourhood |
| Three months | Partner with local NGOs |
| One year | Multiple cities, with AI demand prediction |

Planned stack upgrade: Flutter or React Native app, Node.js with Firebase backend, Google Maps API, optional AI for demand prediction.

## Business model

- **Free** for NGOs and receivers
- **Commission** on discounted sales
- **Premium** analytics for restaurant chains and CSR partnerships

## License

MIT. See [LICENSE](LICENSE).
