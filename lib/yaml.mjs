// A small YAML reader for the content files: maps, lists, lists of maps, quoted and
// block (|) strings. Enough for front matter, with no packages to install.

export function parseYaml(text) {
  const lines = text.replace(/\t/g, "  ").split(/\r?\n/)
    .map((raw) => ({ indent: raw.match(/^ */)[0].length, text: raw.trim(), raw }))
    .filter((l) => l.text && !l.text.startsWith("#"));
  const [value] = block(lines, 0, lines[0]?.indent ?? 0);
  return value ?? {};
}

function block(lines, i, indent) {
  if (i >= lines.length) return [null, i];
  return lines[i].text.startsWith("- ") || lines[i].text === "-" ? list(lines, i, indent) : map(lines, i, indent);
}

function list(lines, i, indent) {
  const out = [];
  while (i < lines.length && lines[i].indent === indent && (lines[i].text.startsWith("- ") || lines[i].text === "-")) {
    const rest = lines[i].text.slice(2).trim();
    if (!rest) { // nested block on the next lines
      const [v, j] = lines[i + 1]?.indent > indent ? block(lines, i + 1, lines[i + 1].indent) : [null, i + 1];
      out.push(v); i = j; continue;
    }
    if (/^[\w.-]+:(\s|$)/.test(rest) && !/^https?:/.test(rest)) { // "- key: value" starts a map
      const sub = [{ indent: indent + 2, text: rest }];
      let j = i + 1;
      while (j < lines.length && lines[j].indent > indent) sub.push(lines[j++]);
      out.push(map(sub, 0, indent + 2)[0]); i = j; continue;
    }
    out.push(scalar(rest)); i++;
  }
  return [out, i];
}

function map(lines, i, indent) {
  const out = {};
  while (i < lines.length && lines[i].indent === indent) {
    const m = lines[i].text.match(/^([\w.-]+):\s*(.*)$/);
    if (!m) throw new Error(`Can't read this line: "${lines[i].text}" (expected "name: value")`);
    const [, key, rest] = m;
    i++;
    if (rest === "|" || rest === ">") {
      const parts = [];
      const base = lines[i]?.indent;
      while (i < lines.length && lines[i].indent > indent) parts.push(lines[i].raw.slice(base)), i++;
      out[key] = rest === "|" ? parts.join("\n") : parts.join(" ");
    } else if (rest === "") {
      if (i < lines.length && lines[i].indent > indent) { const [v, j] = block(lines, i, lines[i].indent); out[key] = v; i = j; }
      else if (i < lines.length && lines[i].indent === indent && lines[i].text.startsWith("- ")) { const [v, j] = list(lines, i, indent); out[key] = v; i = j; }
      else out[key] = null;
    } else out[key] = scalar(rest);
  }
  return [out, i];
}

function scalar(s) {
  if (/^".*"$/.test(s)) return s.slice(1, -1).replace(/\\"/g, '"').replace(/\\n/g, "\n");
  if (/^'.*'$/.test(s)) return s.slice(1, -1).replace(/''/g, "'");
  if (/^\[.*\]$/.test(s)) return s.slice(1, -1).split(",").map((x) => scalar(x.trim())).filter((x) => x !== "");
  if (s === "true" || s === "yes") return true;
  if (s === "false" || s === "no") return false;
  if (s === "null" || s === "~") return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}

// Splits a Markdown file into its front matter (between --- lines) and body.
export function frontMatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  return m ? { data: parseYaml(m[1]), body: m[2] } : { data: {}, body: text };
}
