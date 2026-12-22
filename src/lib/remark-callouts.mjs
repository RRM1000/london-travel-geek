// Gives each callout a class and a proper title. A callout is a blockquote that opens with an emoji
// and a bold phrase ("> 💡 **The Short Version.**"). The emoji says which kind it is and is not
// printed; the bold phrase becomes the title, on its own line, when it is a full phrase rather than
// the start of a sentence. Styles: src/styles/callouts.css.
import { visit } from "unist-util-visit";

const KINDS = { "💡": "short", "⚠️": "warn", "📊": "evidence" };
const EMOJI = /^\s*(\p{Extended_Pictographic}[\uFE0F\u200D\p{Extended_Pictographic}]*|\p{Regional_Indicator}{2})\s*/u;
const plain = (n) => n.value ?? (n.children ?? []).map(plain).join("");
const addClass = (node, ...names) => {
  node.data ??= {};
  node.data.hProperties ??= {};
  node.data.hProperties.className = [...(node.data.hProperties.className ?? []), ...names];
};

export default function remarkCallouts() {
  return (tree) => {
    visit(tree, "blockquote", (quote) => {
      const p = quote.children[0];
      const lead = p?.type === "paragraph" ? p.children[0] : null;
      const m = lead?.type === "text" ? EMOJI.exec(lead.value) : null;
      if (!m) return;
      lead.value = lead.value.slice(m[0].length);
      if (!lead.value) p.children.shift();
      const strong = p.children[0];
      const words = strong?.type === "strong" ? plain(strong) : "";
      let kind = KINDS[m[1]] ?? "note";
      if (/^the short version/i.test(words)) kind = "short";
      else if (kind === "short") kind = "note";
      addClass(quote, "callout", `callout--${kind}`);
      const last = strong?.type === "strong" ? strong.children.at(-1) : null;
      const alone = p.children.length === 1;
      if (last?.type !== "text" || !(alone || /[.:?!]$/.test(words))) return;
      // "**Closed Mondays:** all year" is one sentence, so it stays on one line.
      if (!alone && /^\s*\p{Ll}/u.test(plain(p.children[1]))) return;
      last.value = last.value.replace(/[.:]$/, "");
      addClass(strong, "callout__title");
      const next = p.children[1];
      if (next?.type === "text") next.value = next.value.replace(/^\s+/, "");
    });
  };
}
