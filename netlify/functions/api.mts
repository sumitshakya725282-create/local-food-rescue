import type { Config, Context } from "@netlify/functions";
import { getStore } from "@netlify/blobs";
import api from "../../lib/api.js";

// Data lives in Netlify Blobs so it survives between function invocations.
// Prototype note: concurrent writes can overwrite each other (last write wins).
export default async (req: Request, _context: Context) => {
  const store = getStore("local-food-rescue");
  const url = new URL(req.url);

  let body: Record<string, unknown> = {};
  if (req.method === "POST") {
    try {
      body = await req.json();
    } catch {
      return Response.json({ error: "Invalid JSON" }, { status: 400 });
    }
  }

  const db = (await store.get("db", { type: "json" })) ?? api.seed();
  const result = api.handle(db, req.method, url.pathname, url.searchParams, body);
  if (result.dirty) await store.setJSON("db", db);

  return Response.json(result.body, { status: result.status });
};

export const config: Config = {
  path: "/api/*",
};
