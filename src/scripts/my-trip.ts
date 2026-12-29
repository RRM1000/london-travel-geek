// @ts-nocheck
// Draws a reader's itinerary on /my-trip/: the plan from the newsletter function, then live extras from
// lib/trip-live.ts (journey times, weather, calendar file) and a copy kept for when there is no signal.
import { calendar, forecast, leg, store } from "../lib/trip-live";

var root = document.getElementById("trip");
var statusEl = document.getElementById("trip-status");
var bodyEl = document.getElementById("trip-body");
var params = new URLSearchParams(location.search);
var id = (params.get("id") || "").trim();

var el = function (tag, cls, text) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
// Only http(s) links are drawn as links, whatever the stored plan says.
var safe = function (u) { return /^https?:\/\//i.test(String(u || "")) ? u : null; };
var link = function (text, url, sponsored) {
  var href = safe(url);
  if (!href) return el("span", "", text);
  var a = el("a", "", text);
  a.href = href;
  var own = /^https?:\/\/(www\.)?londontravelgeek\.co\.uk\//i.test(href) || href.indexOf(location.origin) === 0;
  if (!own) a.rel = sponsored ? "sponsored nofollow noopener" : "noopener";
  return a;
};
var fmtDate = function (iso) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(iso + "T12:00:00Z"));
};
var LEGS = [];
var TRAVEL = [];
var LABEL = { morning: "Morning", lunch: "Lunch", afternoon: "Afternoon", dinner: "Dinner", evening: "Evening" };

function message(text, withLink) {
  statusEl.textContent = text;
  statusEl.hidden = false;
  if (withLink) {
    statusEl.appendChild(document.createTextNode(" "));
    var a = el("a", "", "Plan a trip");
    a.href = "/plan-my-trip/";
    statusEl.appendChild(a);
    statusEl.appendChild(document.createTextNode("."));
  }
}

// How long each stop is from the one before, asked for as the day comes into view.
function drawLegs() {
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      LEGS.filter(function (l) { return l.el.parentNode === e.target; }).forEach(function (l) {
        leg(l.day.slots[l.i - 1], l.day.slots[l.i], l.day.date, TRAVEL).then(function (j) {
          if (!j) return;
          l.el.textContent = "";
          var p = el("p");
          p.appendChild(el("strong", "", j.how === "next door" ? "Next door" : j.minutes + " min"));
          if (j.how !== "next door") p.appendChild(document.createTextNode(" " + j.how));
          if (j.map) {
            p.appendChild(document.createTextNode(" · "));
            var a = el("a", "", "Directions");
            a.href = j.map;
            a.target = "_blank";
            a.rel = "noopener";
            p.appendChild(a);
          }
          l.el.appendChild(p);
          if (j.steps) l.el.appendChild(el("small", "", j.steps));
          l.el.hidden = false;
          document.getElementById("trip-credit").hidden = false;
        }).catch(function () {});
      });
    });
  }, { rootMargin: "400px" });
  bodyEl.querySelectorAll(".trip__slots").forEach(function (ol) { io.observe(ol); });
}

// The forecast on each day it reaches, and on a wet one a button that puts the indoor idea in the plan.
function drawSky(plan) {
  forecast().then(function (days) {
    bodyEl.querySelectorAll(".trip__sky").forEach(function (box) {
      var w = days[box.dataset.date];
      if (!w) return;
      var day = plan.days.find(function (d) { return d.date === box.dataset.date; });
      box.textContent = "";
      box.classList.toggle("is-wet", w.wet);
      var p = el("p");
      p.appendChild(el("strong", "", w.words));
      p.appendChild(document.createTextNode(", up to " + w.high + "°C, " + w.low + "°C at the coldest."));
      box.appendChild(p);
      var swap = day && day.rainSwap;
      var at = swap && day.slots ? day.slots.findIndex(function (s) {
        var out = day.swapped ? swap.slug : swap.instead; // after a swap, the indoor stop is the one to find
        return out ? s.slug === out : s.slot === swap.slot;
      }) : -1;
      if (swap && swap.title && (w.wet || day.swapped) && at >= 0) {
        var line = el("p", "trip__swap");
        var btn = el("button", "button button--secondary", day.swapped ? "Put " + day.swapped.title + " back" : "Swap " + day.slots[at].title + " for " + swap.title);
        btn.type = "button";
        btn.addEventListener("click", function () {
          if (day.swapped) {
            day.slots[at] = day.swapped;
            delete day.swapped;
          } else {
            day.swapped = day.slots[at];
            day.slots[at] = Object.assign({}, swap, { text: String(swap.text || "").replace(/^instead of .*?\. (?=[A-Z])/, "") });
          }
          store.keep("ltg-trip:" + id, plan);
          render(plan);
          var again = bodyEl.querySelector('.trip__sky[data-date="' + day.date + '"]');
          if (again) again.scrollIntoView({ block: "center", behavior: "instant" });
        });
        line.appendChild(btn);
        box.appendChild(line);
      }
      box.hidden = false;
      document.getElementById("trip-credit").hidden = false;
    });
  });
}

function shareBlock(plan) {
  var wrap = el("div", "trip__share");
  var btn = el("button", "button button--secondary trip__sharebtn", "Share this plan");
  btn.type = "button";
  var note = el("span", "trip__sharenote", "");
  btn.addEventListener("click", async function () {
    var url = location.href;
    if (navigator.share) {
      try { await navigator.share({ title: plan.title || "My London trip", url: url }); } catch (e) {}
      return;
    }
    try { await navigator.clipboard.writeText(url); note.textContent = "Link copied"; }
    catch (e) { note.textContent = "Copy the address from your browser's bar"; }
  });
  wrap.appendChild(btn);
  var ics = calendar(plan, location.href);
  if (ics) {
    var cal = el("button", "button button--secondary trip__sharebtn", "Add to calendar");
    cal.type = "button";
    cal.addEventListener("click", function () {
      var a = el("a");
      a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
      a.download = "london-trip.ics";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000);
    });
    wrap.appendChild(cal);
  }
  wrap.appendChild(note);
  return wrap;
}

function render(plan) {
  document.getElementById("trip-title").textContent = plan.title || "Your London trip plan";
  bodyEl.textContent = "";
  LEGS = [];
  TRAVEL = plan.travel || [];
  if (plan.intro) bodyEl.appendChild(el("p", "trip__intro", plan.intro));
  bodyEl.appendChild(shareBlock(plan));

  if (plan.bookNow && plan.bookNow.length) {
    var box = el("section", "trip__book");
    box.appendChild(el("h2", "", "Book these before you go"));
    box.appendChild(el("p", "trip__book-note", "These sell out or need a timed ticket. Each line says when you are there, or when bookings open."));
    var ul = el("ul");
    plan.bookNow.forEach(function (b) {
      var li = el("li");
      li.appendChild(link(b.title, b.url, true));
      if (b.why) li.appendChild(document.createTextNode(": " + b.why));
      ul.appendChild(li);
    });
    box.appendChild(ul);
    bodyEl.appendChild(box);
  }

  (plan.days || []).forEach(function (day) {
    var sec = el("section", "trip__day");
    var h = el("h2", "", "Day " + day.n);
    var when = [day.weekday, fmtDate(day.date)].filter(Boolean).join(", ");
    if (when) h.appendChild(el("span", "trip__when", when));
    sec.appendChild(h);
    if (day.areas && day.areas.length) sec.appendChild(el("p", "trip__areas", day.areas.length > 1 ? day.areas.slice(0, -1).join(", ") + " and " + day.areas[day.areas.length - 1] : day.areas[0]));
    var sky = el("div", "trip__sky");
    sky.hidden = true;
    if (day.date) sky.dataset.date = day.date;
    sec.appendChild(sky);
    var list = el("ol", "trip__slots");
    var afternoons = 0;
    (day.slots || []).forEach(function (s, i) {
      if (i) {
        var hop = el("li", "trip__hop");
        hop.hidden = true;
        list.appendChild(hop);
        LEGS.push({ el: hop, day: day, i: i });
      }
      var li = el("li", "trip__slot");
      var label = LABEL[s.slot] || s.slot;
      if (s.kind === "boat" && s.slot !== "evening") label = "By boat";
      else if (s.slot === "afternoon" && afternoons++ > 0) label = "Late afternoon";
      li.appendChild(el("span", "trip__slotlabel", label));
      var main = el("div", "trip__slotmain");
      var t = el("p", "trip__slottitle");
      t.appendChild(link(s.title, s.url, false));
      main.appendChild(t);
      if (s.text) main.appendChild(el("p", "trip__slottext", s.text));
      var tags = el("p", "trip__tags");
      if (s.saved) tags.appendChild(el("span", "trip__tag", "From your list"));
      if (s.bookAhead) tags.appendChild(el("span", "trip__tag trip__tag--book", "Book ahead"));
      if (s.checkTimes) tags.appendChild(el("span", "trip__tag", "Check opening times"));
      if (tags.childNodes.length) main.appendChild(tags);
      if (s.tour && safe(s.tour.url)) {
        var tp = el("p", "trip__tour");
        tp.appendChild(document.createTextNode(s.kind === "boat" ? "Tickets on GetYourGuide: " : "Or go with a guide: "));
        tp.appendChild(link(s.tour.title, s.tour.url, true));
        main.appendChild(tp);
      }
      if (s.alt && s.alt.title && safe(s.alt.url)) {
        var ap = el("p", "trip__tour");
        ap.appendChild(document.createTextNode("Backup: "));
        ap.appendChild(link(s.alt.title, s.alt.url, false));
        ap.appendChild(document.createTextNode(". " + (s.alt.text || "")));
        main.appendChild(ap);
      }
      li.appendChild(main);
      list.appendChild(li);
    });
    sec.appendChild(list);
    if (day.rainSwap && day.rainSwap.title && !day.swapped) {
      var rp = el("p", "trip__rain");
      rp.appendChild(document.createTextNode("If it rains: "));
      rp.appendChild(link(day.rainSwap.title, day.rainSwap.url, false));
      rp.appendChild(document.createTextNode(" " + (day.rainSwap.text || "")));
      sec.appendChild(rp);
    }
    bodyEl.appendChild(sec);
  });

  if (plan.saved && plan.saved.left && plan.saved.left.length) {
    var ls = el("section", "trip__hotels");
    ls.appendChild(el("h2", "", "Also on your list"));
    var lu = el("ul");
    plan.saved.left.forEach(function (x) {
      var li = el("li");
      li.appendChild(link(x.title, x.url, false));
      if (x.text) li.appendChild(document.createTextNode(". " + x.text));
      lu.appendChild(li);
    });
    ls.appendChild(lu);
    bodyEl.appendChild(ls);
  }

  if (plan.walks && plan.walks.length) {
    var ws = el("section", "trip__hotels trip__walks");
    ws.appendChild(el("h2", "", "Fancy a walk instead?"));
    var wl = el("ul");
    plan.walks.forEach(function (w) {
      var li = el("li");
      li.appendChild(link(w.title, w.url, false));
      li.appendChild(document.createTextNode(". " + (w.text || "")));
      wl.appendChild(li);
    });
    ws.appendChild(wl);
    bodyEl.appendChild(ws);
  }

  if (plan.tips && plan.tips.length) {
    var ts = el("section", "trip__hotels trip__tips");
    ts.appendChild(el("h2", "", "Good to know"));
    var tl = el("ul");
    plan.tips.forEach(function (t) {
      var li = el("li");
      li.appendChild(el("strong", "", t.title + ". "));
      li.appendChild(document.createTextNode(t.text + " "));
      if (safe(t.url)) li.appendChild(link("More", t.url, false));
      tl.appendChild(li);
    });
    ts.appendChild(tl);
    bodyEl.appendChild(ts);
  }

  if (plan.hotels && plan.hotels.length) {
    var hs = el("section", "trip__hotels");
    hs.appendChild(el("h2", "", "Where to stay"));
    var hl = el("ul");
    plan.hotels.forEach(function (h) {
      var li = el("li");
      li.appendChild(link(h.name, h.url, true));
      var meta = [h.area, h.priceNote].filter(Boolean).join(" · ");
      if (meta) li.appendChild(el("span", "trip__hotelmeta", meta));
      hl.appendChild(li);
    });
    hs.appendChild(hl);
    bodyEl.appendChild(hs);
  }

  statusEl.hidden = true;
  drawLegs();
  drawSky(plan);
  bodyEl.hidden = false;
  document.getElementById("trip-foot").hidden = false;
}

function start() {
if (!/^[a-f0-9]{32}$/i.test(id)) return message("This page needs the link from your itinerary email.", true);

// DEV ONLY: on localhost, ?dev=/path.json loads a local fixture instead of calling the function.
var url = root.dataset.endpoint + "?id=" + encodeURIComponent(id);
var dev = params.get("dev");
if (dev && /^\/[\w./-]+\.json$/.test(dev) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) url = dev;

// The copy kept on this phone or computer, for a tunnel or a flight. It carries any rainy-day swap made here.
function saved() { return store.kept("ltg-trip:" + id); }

fetch(url, { headers: { accept: "application/json" } })
  .then(function (r) {
    if (r.status === 404) { message("We can't find that plan. Check you copied the whole link.", true); return null; }
    if (!r.ok) throw new Error("status " + r.status);
    return r.json();
  })
  .then(function (plan) {
    if (!plan) return;
    var before = saved();
    if (before) plan.days.forEach(function (d) {
      var was = (before.days || []).find(function (x) { return x.n === d.n; });
      if (was && was.swapped) { d.slots = was.slots; d.swapped = was.swapped; }
    });
    store.keep("ltg-trip:" + id, plan);
    render(plan);
    keepPage();
  })
  .catch(function () {
    var plan = saved();
    if (!plan) return message("The plan didn't load. Check your connection and reload the page.");
    render(plan);
    message("You're offline, so this is the copy saved on this device.");
  });

}

function keepPage() {
  if (!("serviceWorker" in navigator) || import.meta.env.DEV) return;
  navigator.serviceWorker.register("/my-trip/sw.js", { scope: "/my-trip/" }).then(function () { return navigator.serviceWorker.ready; }).then(function (reg) {
    var used = performance.getEntriesByType("resource").map(function (r) { return r.name; })
      .filter(function (u) { return u.indexOf(location.origin + "/_astro/") === 0 || /\/trip-places\.json$|\/(favicon|logo)[^/]*$/.test(u); });
    // The page's own stylesheets and scripts, in case the browser had them ready and listed nothing.
    document.querySelectorAll('link[rel="stylesheet"], script[src], link[rel="modulepreload"]').forEach(function (n) { used.push(n.href || n.src); });
    reg.active.postMessage({ type: "keep", urls: Array.from(new Set(used)) });
    document.getElementById("trip-offline").hidden = false;
  }).catch(function () {});
}

start();
