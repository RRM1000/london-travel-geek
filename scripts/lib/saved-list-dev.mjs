// `astro dev` only: runs the saved-list function's own rules (supabase/functions/saved-list/core.ts) at
// /__saved-list/, so /my-list/ works in full in the preview without touching the live database or sending
// mail. Lists live in memory until the server restarts, and the "email" opens at /__saved-list/mail.
import { randomUUID } from "node:crypto";
import { handle } from "../../supabase/functions/saved-list/core.ts";
import { listEmail } from "../../supabase/functions/saved-list/email.ts";

const token = () => randomUUID().replaceAll("-", "");

export function memoryStore() {
  let next = 1;
  const lists = [];
  const batches = [];
  const copy = (l) => (l ? structuredClone(l) : null);
  return {
    async forEmail(email) {
      let l = lists.find((x) => x.email === email);
      if (!l) lists.push(l = { id: next++, email, key: token(), view: token(), items: [], version: 0 });
      return copy(l);
    },
    byKey: async (key) => copy(lists.find((l) => l.key === key)),
    byView: async (view) => copy(lists.find((l) => l.view === view)),
    async save(list, items) {
      const l = lists.find((x) => x.id === list.id);
      if (!l || l.version !== list.version) return false;
      Object.assign(l, { items: structuredClone(items), version: l.version + 1 });
      return true;
    },
    async addBatch(listId, items) {
      const b = { token: token(), listId, items, at: new Date().toISOString() };
      batches.push(b);
      return b.token;
    },
    async dropBatch(t) { batches.splice(batches.findIndex((b) => b.token === t), 1); },
    batch: async (t, listId) => batches.find((b) => b.token === t && b.listId === listId)?.items ?? null,
    sentSince: async (iso, listId) => batches.filter((b) => b.at >= iso && (!listId || b.listId === listId)).length,
    async remove(id) { lists.splice(lists.findIndex((l) => l.id === id), 1); },
    async tidy() {},
  };
}

export default function savedListDev() {
  return {
    name: "saved-list-dev",
    hooks: {
      "astro:server:setup": ({ server }) => {
        const store = memoryStore();
        let mail = "<p>No email yet.</p>";
        server.middlewares.use("/__saved-list", (req, res) => {
          const route = (req.url ?? "").split("?")[0].replace(/^\/+|\/+$/g, "");
          if (req.method === "GET" && route === "mail") {
            res.setHeader("content-type", "text/html; charset=utf-8");
            return res.end(mail);
          }
          let raw = "";
          req.on("data", (d) => (raw += d));
          req.on("end", async () => {
            let r;
            try {
              const site = `http://${req.headers.host}`;
              r = await handle(route, JSON.parse(raw || "{}"), {
                store, site, send: async (_to, link, count) => { mail = listEmail(link, count).html; },
              });
            } catch (e) {
              console.error(e);
              r = { status: 500, body: { ok: false, error: "server" } };
            }
            res.statusCode = r.status;
            res.setHeader("content-type", "application/json");
            res.end(JSON.stringify(r.body));
          });
        });
      },
    },
  };
}
