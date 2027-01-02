// Makes article tables readable on a phone, site-wide, without touching any
// markdown. At build time every table that markdown produced is wrapped in a
// plain `<div class="table-scroll">` - a safety net: below the mobile
// breakpoint CSS gives it `overflow-x: auto`, so a token too wide to fit
// scrolls inside its own box instead of the page doing it. Then, by width:
//
//   2 columns   left alone. Each column gets about 170px at 375px, enough for
//               prose to wrap on spaces.
//
//   3 columns   the table gets `table--scroll` and its wrapper
//               `table-scroll--x`. On a phone it stays a table: the first
//               column is pinned and the other two, each as wide as the
//               space beside it, scroll sideways behind a fade at the right
//               edge. From 36rem to the breakpoint all three fit side by
//               side, so there it is an ordinary table.
//
//   4 or more   either of two layouts, chosen from what the table holds:
//
//     compact   lists of places, deals, tours and dates. Each row is two or
//               three lines: the name with its price opposite, the short
//               facts joined by dots, then the long column. A column whose
//               name a reader needs ("Minutes", "Sources") keeps it as a
//               label; "Area" or "Price" does not. Over CLIP_ABOVE rows, only
//               the first CLIP_TO show until the reader presses "Show all".
//     grid      tables of figures, such as peak and off-peak fares, where the
//               point is comparing across. They scroll sideways with the first
//               column pinned, like three columns, in columns as wide as
//               their contents.
//
// The CSS lives in ArticleLayout.astro, the button in src/scripts/long-tables.ts.
//
// HOW THE LINES WERE DRAWN
// On 11 September 2026 the site owner preferred a sideways scroll to cards for
// three columns. Four or more became one card per row, which ran to ten and
// even 25 screens, so on 2 January 2027 those cards gave way to the above.
//
// Both steps are skipped for a table that already has a class. The one
// exception in the whole site is the hand-authored `.underground-comparison`
// table (and its nested `.line-attractions` table) in
// london-tube-and-rail-lines-guide.md, which already ships its own
// data-label attributes and its own responsive CSS - this plugin leaves it
// completely alone rather than double up on it.
const WIDE_MIN_COLUMNS = 4;
const SCROLL_COLUMNS = 3;
const CLIP_ABOVE = 12;
const CLIP_TO = 10;

// Column names a reader can do without: the value says what it is.
const PLAIN = /^(what .*|month|price|cost|from|tickets?|area|areas|where|when|dates?|days?|time|length|duration|hours|venue|address|restaurant|artist|event|exhibition|tour|show|stop|type|style|offer|deal|details|notes?|what it is|what you get|what you see|what happens|what that buys|what it covers|why go|condition and where|good to know|what it is, and what to know|known for)$/i;
const PRICE = /^(price|cost|from|tickets?|adult|adult price|price from|entry|entry price|from price)$/i;
const MONEY = /^(from |about |under )?[£€$]\s?\d|^free\b/i;
const FIGURE = /^((from |about )?[£€$]?\s?[\d.,]+\s?(p|m|km|%|mins?|hrs?|hours?)?|free|yes|no|n\/a|[–—-]|)$/i;
const DATE_COLUMN = /^(dates?|when|closes|ends|until)$/i;
const WHAT_COLUMN = /^(artist|event|exhibition|festival|show|match|fixture|film|what|tour|gig|sale)$/i;

function isElement(node, tagName) {
  return Boolean(node) && node.type === "element" && (!tagName || node.tagName === tagName);
}

function textContent(node) {
  if (!node) return "";
  if (node.type === "text") return node.value ?? "";
  if (node.children) return node.children.map(textContent).join("");
  return "";
}

function hasExistingClass(table) {
  const value = table.properties?.className;
  return Array.isArray(value) ? value.length > 0 : Boolean(value);
}

function addClass(table, className) {
  const existing = table.properties?.className;
  const classes = Array.isArray(existing) ? existing.slice() : existing ? [existing] : [];
  if (!classes.includes(className)) classes.push(className);
  table.properties = { ...table.properties, className: classes };
}

const cellsOf = (row) => row.children.filter((child) => isElement(child, "td") || isElement(child, "th"));
const bodyRows = (tbody) => tbody.children.filter((child) => isElement(child, "tr"));
const share = (values, test) => (values.length ? values.filter(test).length / values.length : 0);
const average = (values) => (values.length ? values.reduce((sum, value) => sum + value.length, 0) / values.length : 0);

// "Price (December 2026)" is "Price", dated once above the table instead of on every row.
function splitLabel(label) {
  const match = label.match(/^(.+?)\s*\((.*\b20\d\d)\)$/);
  return match ? { name: match[1], dated: match[2] } : { name: label, dated: "" };
}

function isGrid(labels, columns) {
  if (!labels[0]) return true;
  if (columns[0].length > CLIP_ABOVE) return false; // a list, however many figures it holds
  const figures = columns.slice(1).filter((values) => share(values, (value) => FIGURE.test(value)) >= 0.6).length;
  return figures >= 3 || figures === columns.length - 1;
}

// Gives every cell the part it plays in a compact row.
function markCompact(table, labels, rows) {
  const names = labels.map((label) => splitLabel(label).name);
  const columns = names.map((_, index) => rows.map((cells) => textContent(cells[index]).trim()));

  const roles = names.map(() => "meta");
  roles[0] = "title";
  if (/^(#|no\.?)$/i.test(names[0])) {
    roles[0] = "number";
    roles[1] = "title";
  } else if (DATE_COLUMN.test(names[0])) {
    const what = names.findIndex((name) => WHAT_COLUMN.test(name));
    if (what > 0) {
      roles[0] = "kicker";
      roles[what] = "title";
    }
  }

  const price = names.findIndex((name, index) =>
    roles[index] === "meta" && PRICE.test(name) &&
    share(columns[index], (value) => MONEY.test(value)) >= 0.5 &&
    share(columns[index], (value) => value.length <= 16) >= 0.9);
  if (price > 0) roles[price] = "price";

  roles.forEach((role, index) => {
    const length = average(columns[index]);
    if (role === "meta" && (length > 40 || (index === roles.length - 1 && length > 26))) roles[index] = "note";
  });

  for (const cells of rows) {
    cells.forEach((cell, index) => {
      const role = roles[index];
      if (!role) return;
      const value = textContent(cell).trim();
      const plain = PLAIN.test(names[index]);
      addClass(cell, `cell--${role}`);
      if (!value || /^[–—-]$/.test(value)) return addClass(cell, "cell--empty");
      if (role === "price" && /^from/i.test(names[index])) {
        if (/^[£€$]/.test(value)) addClass(cell, "cell--from");
      } else if (!plain && (role === "meta" || role === "note" || role === "price")) {
        addClass(cell, "cell--labelled");
      }
    });
  }

  const dated = labels.map(splitLabel).find((label) => label.dated);
  return dated ? `${dated.name}: ${dated.dated}` : "";
}

// Decides how a table behaves on a phone and marks it up for that, returning
// { mode, dated, rows }. Anything that does not look like a normal GFM table
// (no thead or no tbody) is left as it is - it is still wrapped for the
// scroll safety net either way.
function enhanceTable(table) {
  const thead = table.children.find((child) => isElement(child, "thead"));
  const tbody = table.children.find((child) => isElement(child, "tbody"));
  const headerRow = thead?.children.find((child) => isElement(child, "tr"));
  if (!headerRow || !tbody) return {};

  const headerCells = cellsOf(headerRow);
  if (headerCells.length === SCROLL_COLUMNS) {
    addClass(table, "table--scroll");
    return { mode: "scroll" };
  }
  if (headerCells.length < WIDE_MIN_COLUMNS) return {};

  const labels = headerCells.map((cell) => textContent(cell).trim());
  const rows = bodyRows(tbody).map(cellsOf);
  const columns = labels.map((_, index) => rows.map((cells) => textContent(cells[index]).trim()));

  // The label is printed by CSS in a compact row, and read by the Tube guide's rating icons.
  for (const cells of rows) {
    cells.forEach((cell, index) => {
      const label = labels[index] && splitLabel(labels[index]).name;
      if (label && !cell.properties?.dataLabel) cell.properties = { ...cell.properties, dataLabel: label };
    });
  }

  if (isGrid(labels, columns)) {
    addClass(table, "table--grid");
    columns.forEach((values, index) => {
      if (index && average(values) > 40) rows.forEach((cells) => cells[index] && addClass(cells[index], "cell--wide"));
    });
    return { mode: "grid" };
  }
  addClass(table, "table--compact");
  const dated = markCompact(table, labels, rows);
  if (rows.length > CLIP_ABOVE) addClass(table, "table--clip");
  return { mode: "compact", dated, rows: rows.length };
}

function wrapInScrollContainer(table, { mode, dated, rows = 0 }) {
  const children = [table];
  if (dated) {
    children.unshift({
      type: "element",
      tagName: "p",
      // The column heading says it too, and a screen reader still reads that.
      properties: { className: ["table-dated"], ariaHidden: "true" },
      children: [{ type: "text", value: dated }],
    });
  }
  if (rows > CLIP_ABOVE) {
    children.push({
      type: "element",
      tagName: "button",
      properties: { type: "button", className: ["table-more"], ariaExpanded: "false", dataTableMore: String(CLIP_TO) },
      children: [{ type: "text", value: `Show all ${rows}` }],
    });
  }
  const sideways = mode === "scroll" ? ["table-scroll--x"] : mode === "grid" ? ["table-scroll--grid"] : [];
  return {
    type: "element",
    tagName: "div",
    properties: { className: ["table-scroll", ...sideways] },
    children,
    // Astro's dev-time source-mapping pads output with blank lines to keep
    // an element's line number matching its markdown source; a synthetic
    // node with no position of its own throws that off. Borrowing the
    // table's own position keeps the generated HTML tidy.
    position: table.position,
  };
}

function walk(node) {
  if (!node.children) return;
  node.children = node.children.map((child) => {
    if (!isElement(child, "table")) {
      walk(child);
      return child;
    }
    if (hasExistingClass(child)) return child;
    const layout = enhanceTable(child);
    walk(child); // in case a cell ever contains a nested table of its own
    return wrapInScrollContainer(child, layout);
  });
}

export default function rehypeTableResponsive() {
  return (tree) => walk(tree);
}
