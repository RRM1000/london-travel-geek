// The saved list's rules: node scripts/test-saved-list.mjs
import assert from "node:assert/strict";
import { handle } from "../supabase/functions/saved-list/core.ts";
import { cleanItem, live, merge, slug } from "../supabase/functions/saved-list/merge.ts";
import { listEmail } from "../supabase/functions/saved-list/email.ts";
import { memoryStore } from "./lib/saved-list-dev.mjs";

const T = Date.now() - 100_000;
const item = (name, t = T, more = {}) => ({ id: `p:${slug(name)}`, name, url: `/articles/x/#${slug(name)}`, t, ...more });
const names = (items) => live(items).map((i) => i.name).sort();

// Merging: later wins, a removal sticks, saving again after a removal brings it back.
assert.deepEqual(names(merge([item("A"), item("B")], [item("B", T + 5, { gone: true }), item("C")])), ["A", "C"]);
assert.deepEqual(names(merge([item("B", T + 5, { gone: true })], [item("B", T + 9)])), ["B"]);
// Nothing off our own site, and no future dates that would always win.
for (const url of ["https://evil.example/", "//evil.example", "/\\evil.example", "javascript:alert(1)", ""])
  assert.equal(cleanItem({ ...item("A"), url }, Date.now()), null, url);
assert.ok(cleanItem(item("A", 9e15), Date.now()).t <= Date.now());

let sent = [];
const deps = { store: memoryStore(), site: "https://x.test", send: async (to, link, n) => void sent.push({ to, link, n }) };
const go = (route, body) => handle(route, body, deps);
const keys = (link) => { const [key, batch] = link.split("#k=")[1].split("."); return { key, batch }; };

let r = await go("email", { email: "A@Example.com", items: [item("Dishoom"), item("Bao")] });
assert.deepEqual(r, { status: 200, body: { ok: true } }, "the reply must not carry the key");
const phone = keys(sent[0].link);
assert.equal(sent[0].to, "a@example.com");
r = await go("sync", { key: phone.key, items: [] });
assert.deepEqual(r.body.items, [], "items wait until the link is opened");
r = await go("open", phone);
assert.deepEqual(names(r.body.items), ["Bao", "Dishoom"]);
const view = r.body.view;

assert.equal((await go("email", { email: "a@example.com", items: [item("Z")] })).body.error, "wait");
// Two devices at once: neither is lost.
await Promise.all([go("sync", { key: phone.key, items: [item("One")] }), go("sync", { key: phone.key, items: [item("Two")] })]);
// Opening the old email again does not bring back something removed since.
await go("sync", { key: phone.key, items: [item("Bao", T + 50, { gone: true })] });
r = await go("open", phone);
assert.deepEqual(names(r.body.items), ["Dishoom", "One", "Two"]);

r = await go("view", { view });
assert.deepEqual(names(r.body.items), ["Dishoom", "One", "Two"]);
assert.equal(r.body.view, undefined);
assert.equal((await go("sync", { key: view, items: [] })).status, 404, "a shared link cannot change the list");
assert.equal((await go("delete", { key: view })).status, 404, "nor delete it");
assert.equal((await go("email", { email: "nope", items: [item("A")] })).body.error, "email");
assert.equal((await go("email", { email: "b@example.com", items: [] })).body.error, "empty");
await go("email", { email: "b@example.com", website: "spam", items: [item("A")] });
assert.equal(sent.length, 1, "bots are not mailed");
assert.equal((await go("delete", { key: phone.key })).status, 200);
assert.equal((await go("open", phone)).status, 404);
assert.equal((await go("view", { view })).status, 404);
assert.ok(!listEmail("https://x.test/my-list/#k=1.2", 2).html.includes("Dishoom"));
console.log("saved list: all checks pass");
