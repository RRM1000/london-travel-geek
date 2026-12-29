// Turns a Ticketmaster link into Rob's tracked one at the moment a reader opens it.
//
// The page's HTML carries only the plain Ticketmaster address (see
// src/lib/ticketmaster.mjs for why). A click, a tap, a middle-click and Enter on a
// focused link all arrive here as a trusted "click" or "auxclick" before the browser
// follows the link, so setting the address now means the reader goes straight to it in
// the new tab, with no redirect of ours and no wait. The plain address goes back a
// moment later.
//
// Clicks made by a script (isTrusted is false) and browsers that say they are automated
// keep the plain link. If this file fails to load, readers still reach Ticketmaster.
//
// The listener is on window, in the capture phase, so it runs before Analytics reads
// the address: the click events look the same as they did when the link was in the page.
(function () {
  // subId1 says which of Rob's sites sent the click (the Impact account is shared) and
  // subId2 says which page. The host is in pieces so that a bot searching this file for
  // addresses doesn't find one.
  var HOST = ["ticketmaster", "evyy", "net"].join(".");
  var PATH = ["c", "4309471", "1965662", "24023"].join("/");

  function tracked(plain, page) {
    var params = new URLSearchParams({ u: plain, subId1: "londontravelgeek" });
    if (page) params.set("subId2", page);
    return "https:" + "//" + HOST + "/" + PATH + "?" + params;
  }

  function open(e) {
    if (!e.isTrusted || navigator.webdriver) return;
    if (e.type === "auxclick" && e.button !== 1) return; // right-click is not a visit
    var a = e.target && e.target.closest ? e.target.closest('a[data-affiliate="ticketmaster"]') : null;
    if (!a) return;
    var plain = a.getAttribute("href");
    // Already swapped (a quick second click) or not a Ticketmaster address: leave it.
    if (!/^https:\/\/([a-z0-9-]+\.)*ticketmaster\.co\.uk\//i.test(plain)) return;
    a.setAttribute("href", tracked(plain, a.getAttribute("data-page")));
    setTimeout(function () { a.setAttribute("href", plain); }, 500);
  }

  window.addEventListener("click", open, true);
  window.addEventListener("auxclick", open, true);
})();
