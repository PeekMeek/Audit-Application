/**
 * Additive Applications – sync server (Cloudflare Worker)
 *
 * Stores each person's entries so their phone, tablet and computer stay in step.
 * Everyone has their own token; a token only ever sees its own person's entries.
 *
 * Set up in the Cloudflare dashboard (see SYNC-SETUP.md):
 *   KV namespace binding : DATA
 *   Secret  TOKENS       : {"<token>": "Miko", "<another token>": "Brenden"}
 *   Text    SITES        : [{"id": "plant-a-dec-2026", "label": "Plant A – Dec 2026"}]
 *
 * Endpoints (all need  Authorization: Bearer <token>):
 *   GET  /config          -> { person, sites }
 *   GET  /entries         -> [{ id, u (updatedAt), d (deleted) }]
 *   GET  /entries/<id>    -> the entry
 *   PUT  /entries/<id>    -> save the entry (or a { id, deleted: true, updatedAt } marker)
 */

const MAX_BYTES = 24 * 1024 * 1024; // KV values can be up to 25 MiB

export default {
  async fetch(request, env) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '86400'
    };
    const json = (obj, status = 200) =>
      new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    // Who is this?
    let tokens = {};
    try { tokens = JSON.parse(env.TOKENS || '{}'); } catch (e) { return json({ error: 'TOKENS setting is not valid JSON' }, 500); }
    const token = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!token || !Object.prototype.hasOwnProperty.call(tokens, token)) return json({ error: 'Unknown sync token' }, 401);
    const person = String(tokens[token]).trim();
    const prefix = 'e:' + person.toLowerCase() + ':';

    if (!env.DATA) return json({ error: 'The DATA storage binding is missing' }, 500);

    const parts = new URL(request.url).pathname.split('/').filter(Boolean);

    if (parts[0] === 'config' && parts.length === 1 && request.method === 'GET') {
      let sites = [];
      try { sites = JSON.parse(env.SITES || '[]'); } catch (e) { return json({ error: 'SITES setting is not valid JSON' }, 500); }
      return json({ person, sites });
    }

    if (parts[0] === 'entries') {
      if (parts.length === 1 && request.method === 'GET') {
        const out = [];
        let cursor;
        do {
          const page = await env.DATA.list({ prefix, cursor });
          for (const k of page.keys) {
            const m = k.metadata || {};
            out.push({ id: k.name.slice(prefix.length), u: m.u || '', d: !!m.d });
          }
          cursor = page.list_complete ? undefined : page.cursor;
        } while (cursor);
        return json(out);
      }

      const id = parts[1] || '';
      if (parts.length !== 2 || !/^[A-Za-z0-9_-]{1,100}$/.test(id)) return json({ error: 'Bad entry id' }, 400);

      if (request.method === 'GET') {
        const v = await env.DATA.get(prefix + id);
        if (v === null) return json({ error: 'Not found' }, 404);
        return new Response(v, { headers: { ...cors, 'Content-Type': 'application/json' } });
      }

      if (request.method === 'PUT') {
        const body = await request.text();
        if (body.length > MAX_BYTES) return json({ error: 'Entry is too large to sync' }, 413);
        let e;
        try { e = JSON.parse(body); } catch (err) { return json({ error: 'Entry is not valid JSON' }, 400); }
        if (!e || e.id !== id) return json({ error: 'Entry id does not match' }, 400);
        const u = String(e.updatedAt || '');
        // Keep whichever copy was changed last.
        const existing = await env.DATA.getWithMetadata(prefix + id);
        const oldU = existing && existing.metadata ? String(existing.metadata.u || '') : '';
        if (existing && existing.value !== null && oldU > u) return json({ ok: true, kept: 'newer copy already saved', u: oldU });
        await env.DATA.put(prefix + id, e.deleted ? JSON.stringify({ id, deleted: true, updatedAt: u }) : body,
          { metadata: { u, d: e.deleted ? 1 : 0 } });
        return json({ ok: true, u });
      }
    }

    return json({ error: 'Not found' }, 404);
  }
};
