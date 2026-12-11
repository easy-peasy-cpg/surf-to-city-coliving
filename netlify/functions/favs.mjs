import { getStore } from "@netlify/blobs";

// Shared favorites for the Surf to City page.
// GET    /api/favs                 -> all favorites (without delete tokens)
// POST   /api/favs {hid,house,who,note} -> {id,token}
// PUT    /api/favs?id=..&token=.. {who,note} -> edits an entry if the token matches
// DELETE /api/favs?id=..&token=..  -> removes an entry if the token matches
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);

export default async (req) => {
  const store = getStore({ name: "favs", consistency: "strong" });
  const url = new URL(req.url);

  if (req.method === "GET") {
    const { blobs } = await store.list();
    const items = await Promise.all(blobs.map((b) => store.get(b.key, { type: "json" })));
    return Response.json(
      items.filter(Boolean).map(({ token, ...r }) => r).sort((a, b) => a.ts - b.ts),
      { headers: { "cache-control": "no-store" } }
    );
  }

  if (req.method === "POST") {
    let b;
    try { b = await req.json(); } catch { return new Response("Bad JSON", { status: 400 }); }
    const hid = clean(b.hid, 120), house = clean(b.house, 160), who = clean(b.who, 40), note = clean(b.note, 600);
    if (!hid || !who) return new Response("Name and house are required", { status: 400 });
    const { blobs } = await store.list();
    if (blobs.length >= 3000) return new Response("Favorites are full", { status: 429 });
    const id = crypto.randomUUID(), token = crypto.randomUUID();
    const rec = { id, hid, house, who, note, ts: Date.now(), token };
    await store.setJSON(id, rec);
    const { token: _t, ...pub } = rec;
    return Response.json({ ...pub, token });
  }

  if (req.method === "PUT") {
    const id = url.searchParams.get("id"), token = url.searchParams.get("token");
    const rec = id && (await store.get(id, { type: "json" }));
    if (!rec || rec.token !== token) return new Response("Not allowed", { status: 403 });
    let b;
    try { b = await req.json(); } catch { return new Response("Bad JSON", { status: 400 }); }
    const who = clean(b.who, 40) || rec.who, note = clean(b.note, 600);
    const upd = { ...rec, who, note, edited: Date.now() };
    await store.setJSON(id, upd);
    const { token: _t, ...pub } = upd;
    return Response.json(pub);
  }

  if (req.method === "DELETE") {
    const id = url.searchParams.get("id"), token = url.searchParams.get("token");
    const rec = id && (await store.get(id, { type: "json" }));
    if (!rec || rec.token !== token) return new Response("Not allowed", { status: 403 });
    await store.delete(id);
    return Response.json({ ok: true });
  }

  return new Response("Method not allowed", { status: 405 });
};

export const config = { path: "/api/favs" };
