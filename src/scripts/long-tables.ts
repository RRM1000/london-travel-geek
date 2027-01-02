// The "Show all" button under a long table on a phone (src/lib/rehype-table-responsive.mjs).
// The rows are always in the page; CSS in ArticleLayout.astro hides those past the tenth.

function tableOf(button: HTMLButtonElement): HTMLTableElement | null {
  return button.parentElement?.querySelector<HTMLTableElement>(":scope > table") ?? null;
}

function set(button: HTMLButtonElement, open: boolean) {
  const table = tableOf(button);
  if (!table) return;
  const rows = table.tBodies[0]?.rows.length ?? 0;
  table.classList.toggle("table--clip", !open);
  button.setAttribute("aria-expanded", String(open));
  button.textContent = open ? "Show fewer" : `Show all ${rows}`;
  button.hidden = rows <= Number(button.dataset.tableMore);
}

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-table-more]")) {
  set(button, false); // rows past their date may have gone since the build
  button.addEventListener("click", () => {
    const open = button.getAttribute("aria-expanded") !== "true";
    set(button, open);
    if (!open) button.scrollIntoView({ block: "center", behavior: "instant" });
  });
}

/** Opens the table around an element, so a link to a hidden row has somewhere to land. */
function reveal(el: Element | null) {
  const button = el?.closest(".table-scroll")?.querySelector<HTMLButtonElement>("[data-table-more]");
  if (button) set(button, true);
}
document.addEventListener("ltg:reveal", (e) => reveal(e.target as Element));
