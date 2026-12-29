// `astro dev` only: builds trip plans on this computer at /__planner/, with the same answer checks and engine
// as the newsletter function, so /plan-my-trip/ works in the preview. Nothing is emailed or stored: plans live
// in memory until the server restarts, and the email it would send opens at /__planner/mail.
// The data is a copy of the database in tmp/planner-data.json: node scripts/planner/snapshot.mjs
import fs from "node:fs";
import { randomUUID } from "node:crypto";

export default function plannerDev() {
  return {
    name: "planner-dev",
    hooks: {
      "astro:server:setup": ({ server }) => {
        const plans = new Map();
        let mail = "<p>No plan yet.</p>";
        const load = (f) => server.ssrLoadModule(`/supabase/functions/_shared/itinerary/${f}.ts`);
        server.middlewares.use("/__planner", (req, res) => {
          const url = new URL(req.url ?? "/", "http://localhost");
          const send = (status, body) => { res.statusCode = status; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(body)); };
          if (url.pathname === "/mail") { res.setHeader("content-type", "text/html; charset=utf-8"); return res.end(mail); }
          if (url.pathname === "/trip") { const p = plans.get(url.searchParams.get("id")); return p ? send(200, p) : send(404, { ok: false }); }
          let raw = "";
          req.on("data", (d) => (raw += d));
          req.on("end", async () => {
            try {
              const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });
              const answers = (await load("answers")).parseAnswers(JSON.parse(raw || "{}").answers, today);
              if (!answers) return send(400, { ok: false, error: "answers" });
              const plan = (await load("engine")).buildPlan(answers, JSON.parse(fs.readFileSync("tmp/planner-data.json", "utf8")), today);
              const id = randomUUID().replaceAll("-", "");
              plans.set(id, plan);
              mail = (await load("render")).renderEmail(plan, { tripUrl: `http://${req.headers.host}/my-trip/?id=${id}` }).html;
              send(200, { ok: true, id });
            } catch (e) {
              console.error(e);
              send(500, { ok: false, error: "build" });
            }
          });
        });
      },
    },
  };
}
