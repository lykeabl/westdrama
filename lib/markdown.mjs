// A small Markdown renderer: headings, paragraphs, lists, quotes, rules, images, links,
// bold, italics and code. HTML written straight into a file passes through unchanged.

const esc = (s) => s.replace(/&(?!#?\w+;)/g, "&amp;").replace(/"/g, "&quot;");

export function inline(s, fix = (u) => u) {
  return s
    .replace(/`([^`]+)`/g, (_, c) => `<code>${c.replace(/</g, "&lt;")}</code>`)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_, alt, src, title) =>
      `<img src="${esc(fix(src))}" alt="${esc(alt)}" loading="lazy" decoding="async"${title ? ` title="${esc(title)}"` : ""}>`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, href) => {
      const ext = /^https?:/.test(href) && !href.includes("westdrama.org");
      return `<a href="${esc(fix(href))}"${ext ? ' rel="noopener"' : ""}>${text}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^\w*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/(^|\W)_([^_\n]+)_(?=\W|$)/g, "$1<em>$2</em>")
    .replace(/ {2,}\n|\\\n/g, "<br>\n");
}

export function markdown(src, fix) {
  if (!src) return "";
  const out = [];
  const blocks = src.replace(/\r/g, "").trim().split(/\n{2,}/);
  for (const b of blocks) {
    const t = b.trim();
    if (/^#{1,6} /.test(t) && !t.includes("\n")) {
      const n = t.match(/^#+/)[0].length;
      const text = t.slice(n + 1);
      const id = text.toLowerCase().replace(/<[^>]+>/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "");
      out.push(`<h${n} id="${id}">${inline(text, fix)}</h${n}>`);
    } else if (/^(-{3,}|\*{3,})$/.test(t)) out.push("<hr>");
    else if (/^</.test(t)) out.push(t);
    else if (/^> /.test(t)) out.push(`<blockquote>${markdown(t.replace(/^> ?/gm, ""), fix)}</blockquote>`);
    else if (/^([-*]|\d+\.) /.test(t)) {
      const ordered = /^\d+\./.test(t);
      const items = t.split(/\n(?=(?:[-*]|\d+\.) )/).map((i) => i.replace(/^(?:[-*]|\d+\.) /, "").replace(/\n\s+/g, " "));
      const tag = ordered ? "ol" : "ul";
      out.push(`<${tag}>${items.map((i) => `<li>${inline(i, fix)}</li>`).join("")}</${tag}>`);
    } else out.push(`<p>${inline(t, fix)}</p>`);
  }
  return out.join("\n");
}
