#!/usr/bin/env node
// Builds a static docs site in ./site from the repository's Markdown docs.
// Relative links to *.md files are rewritten to *.html so they work on the site.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import hljs from "highlight.js";
import { Marked } from "marked";
import { markedHighlight } from "marked-highlight";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const siteDir = join(root, "site");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const hljsLight = readFileSync(
  join(root, "node_modules/highlight.js/styles/github.min.css"),
  "utf8",
);
const hljsDark = readFileSync(
  join(root, "node_modules/highlight.js/styles/github-dark.min.css"),
  "utf8",
);

const marked = new Marked(
  markedHighlight({
    emptyLangClass: "hljs",
    langPrefix: "hljs language-",
    highlight(code, lang) {
      const language = hljs.getLanguage(lang) ? lang : "plaintext";
      return hljs.highlight(code, { language }).value;
    },
  }),
);

// Output page name for each source doc. README is the landing page.
const pages = [
  { source: "README.md", output: "index.html", nav: "Overview" },
  { source: "MIGRATION-v3.md", output: "MIGRATION-v3.html", nav: "Migrating to 3.x" },
  { source: "CHANGELOG.md", output: "CHANGELOG.html", nav: "Changelog" },
];

const style = `
  :root {
    color-scheme: light dark;
    --max: 54rem;
    --bg: #f8fafc;
    --surface: #ffffff;
    --text: #0f172a;
    --muted: #475569;
    --accent: #1d4ed8;
    --accent-hover: #1e40af;
    --accent-bg: #eff6ff;
    --accent-text: #1e40af;
    --accent-border: #bfdbfe;
    --teal: #0f766e;
    --border: #e2e8f0;
    --border-strong: #cbd5e1;
    --code-bg: #f6f8fa;
    --inline-code-bg: #eef2ff;
    --inline-code-text: #1e3a8a;
    --inline-code-border: #c7d2fe;
    --table-head-bg: #f1f5f9;
    --table-stripe: #f8fafc;
    --shadow: 0 1px 3px rgb(15 23 42 / 0.06), 0 1px 2px rgb(15 23 42 / 0.04);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0b1120;
      --surface: #0f172a;
      --text: #e2e8f0;
      --muted: #94a3b8;
      --accent: #60a5fa;
      --accent-hover: #93c5fd;
      --accent-bg: #172554;
      --accent-text: #93c5fd;
      --accent-border: #1e40af;
      --teal: #2dd4bf;
      --border: #1e293b;
      --border-strong: #334155;
      --code-bg: #0d1117;
      --inline-code-bg: #1e293b;
      --inline-code-text: #93c5fd;
      --inline-code-border: #334155;
      --table-head-bg: #1e293b;
      --table-stripe: #111c33;
      --shadow: 0 1px 3px rgb(0 0 0 / 0.35);
    }
  }
  *, *::before, *::after { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    font: 16px/1.65 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    margin: 0;
    background: var(--bg);
    color: var(--text);
    -webkit-font-smoothing: antialiased;
  }
  .skip-link {
    position: absolute;
    left: -9999px;
    top: 0.5rem;
    background: var(--accent);
    color: #ffffff;
    padding: 0.5rem 0.9rem;
    border-radius: 6px;
    font-weight: 600;
    z-index: 100;
  }
  .skip-link:focus { left: 0.75rem; }
  a { color: var(--accent); text-underline-offset: 0.18em; }
  a:hover { color: var(--accent-hover); }
  a:focus-visible, summary:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
    border-radius: 4px;
  }
  .site-header {
    position: sticky;
    top: 0;
    z-index: 20;
    background: color-mix(in srgb, var(--surface) 90%, transparent);
    backdrop-filter: blur(10px);
    border-bottom: 1px solid var(--border);
    border-top: 3px solid transparent;
    border-image: linear-gradient(90deg, var(--accent), var(--teal)) 1 0 0 0;
  }
  .header-inner {
    max-width: var(--max);
    margin: 0 auto;
    padding: 0.75rem 1.25rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 0.75rem;
    align-items: center;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    margin-right: auto;
    text-decoration: none;
    color: var(--text);
    font-weight: 700;
    font-size: 1.15rem;
    letter-spacing: -0.015em;
  }
  .brand:hover { color: var(--accent); }
  .brand-version {
    font-size: 0.75rem;
    font-weight: 600;
    padding: 0.12rem 0.5rem;
    border-radius: 999px;
    background: var(--accent-bg);
    color: var(--accent-text);
    border: 1px solid var(--accent-border);
  }
  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    align-items: center;
  }
  nav a {
    text-decoration: none;
    color: var(--muted);
    font-weight: 500;
    font-size: 0.94rem;
    padding: 0.3rem 0.65rem;
    border-radius: 6px;
    transition: background-color 120ms ease, color 120ms ease;
  }
  nav a:hover {
    color: var(--text);
    background: var(--table-head-bg);
  }
  nav a[aria-current="page"] {
    color: var(--accent-text);
    background: var(--accent-bg);
    font-weight: 600;
  }
  .ext-links {
    display: inline-flex;
    gap: 0.4rem;
    margin-left: 0.25rem;
  }
  .ext-links a {
    text-decoration: none;
    font-size: 0.85rem;
    font-weight: 500;
    color: var(--muted);
    border: 1px solid var(--border-strong);
    padding: 0.24rem 0.6rem;
    border-radius: 6px;
  }
  .ext-links a:hover {
    color: var(--accent-text);
    border-color: var(--accent-border);
    background: var(--accent-bg);
  }
  main {
    max-width: var(--max);
    margin: 1.5rem auto 2.5rem;
    padding: 2rem 2.25rem 2.75rem;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: var(--shadow);
  }
  @media (max-width: 640px) {
    main {
      margin: 0;
      border-radius: 0;
      border-left: 0;
      border-right: 0;
      padding: 1.25rem 1rem 2rem;
    }
  }
  h1, h2, h3, h4 {
    color: var(--text);
    letter-spacing: -0.015em;
    line-height: 1.25;
  }
  h1 {
    font-size: 2.1rem;
    margin: 0 0 0.75rem;
    padding-bottom: 0.5rem;
    border-bottom: 2px solid var(--border);
  }
  h2 {
    font-size: 1.45rem;
    margin: 2.25rem 0 0.85rem;
    padding-bottom: 0.35rem;
    border-bottom: 1px solid var(--border);
  }
  h3 {
    font-size: 1.12rem;
    margin: 1.6rem 0 0.6rem;
    color: var(--teal);
  }
  p { margin: 0.85rem 0; }
  ul, ol { padding-left: 1.4rem; margin: 0.75rem 0; }
  li { margin: 0.35rem 0; }
  li::marker { color: var(--accent); }
  blockquote {
    margin: 1.1rem 0;
    padding: 0.75rem 1rem;
    border-left: 4px solid var(--accent);
    background: var(--accent-bg);
    color: var(--text);
    border-radius: 0 8px 8px 0;
  }
  blockquote > :first-child { margin-top: 0; }
  blockquote > :last-child { margin-bottom: 0; }
  hr { border: 0; border-top: 1px solid var(--border); margin: 2rem 0; }
  pre, code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.88em;
  }
  code {
    background: var(--inline-code-bg);
    color: var(--inline-code-text);
    border: 1px solid var(--inline-code-border);
    padding: 0.08em 0.35em;
    border-radius: 5px;
  }
  pre {
    overflow-x: auto;
    padding: 1rem 1.15rem;
    margin: 1rem 0;
    background: var(--code-bg);
    border: 1px solid var(--border);
    border-radius: 8px;
    line-height: 1.55;
  }
  pre code, pre code.hljs {
    background: none;
    color: inherit;
    border: 0;
    padding: 0;
    font-size: 0.9em;
  }
  details {
    margin: 1rem 0;
    padding: 0.6rem 1rem;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg);
  }
  summary {
    cursor: pointer;
    font-weight: 600;
    color: var(--accent-text);
  }
  details[open] summary { margin-bottom: 0.6rem; }
  table {
    width: 100%;
    border-collapse: collapse;
    display: block;
    overflow-x: auto;
    margin: 1.1rem 0;
    font-size: 0.94rem;
  }
  th, td {
    border: 1px solid var(--border);
    padding: 0.55rem 0.75rem;
    text-align: left;
    vertical-align: top;
  }
  thead th {
    background: var(--table-head-bg);
    font-weight: 600;
    color: var(--text);
  }
  tbody tr:nth-child(even) { background: var(--table-stripe); }
  img { max-width: 100%; height: auto; vertical-align: middle; }
  footer {
    max-width: var(--max);
    margin: 0 auto;
    padding: 0 1.25rem 2.5rem;
    font-size: 0.88rem;
    color: var(--muted);
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.5rem;
  }
  @media (prefers-color-scheme: light) { ${hljsLight} }
  @media (prefers-color-scheme: dark) { ${hljsDark} }
`;

function rewriteLinks(html) {
  // ./FOO.md or FOO.md (relative only, no scheme) -> FOO.html, keeping any #anchor.
  // Excluding ":" skips absolute URLs (https:, mailto:, ...); "#" skips bare anchors.
  return html.replace(/href="([^"#:]+?)\.md(#[^"]*)?"/g, (_m, name, hash) => {
    return `href="${name}.html${hash ?? ""}"`;
  });
}

function page({ title, nav, body }) {
  const links = pages
    .map((p) => `<a href="${p.output}"${p.nav === nav ? ' aria-current="page"' : ""}>${p.nav}</a>`)
    .join("\n      ");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} · store2 ${pkg.version}</title>
  <style>${style}</style>
</head>
<body>
  <a class="skip-link" href="#content">Skip to content</a>
  <header class="site-header">
    <div class="header-inner">
      <a class="brand" href="index.html">store2 <span class="brand-version">v${pkg.version}</span></a>
      <nav aria-label="Primary">
      ${links}
      </nav>
      <div class="ext-links">
        <a href="https://www.npmjs.com/package/store2">npm</a>
        <a href="https://github.com/nbubna/store">GitHub</a>
      </div>
    </div>
  </header>
  <main id="content">
${body}
  </main>
  <footer>
    <span>store2 ${pkg.version} · MIT license</span>
    <span><a href="https://github.com/nbubna/store">GitHub</a> · <a href="https://www.npmjs.com/package/store2">npm</a></span>
  </footer>
</body>
</html>
`;
}

rmSync(siteDir, { recursive: true, force: true });
mkdirSync(siteDir, { recursive: true });

for (const { source, output, nav } of pages) {
  const markdown = readFileSync(join(root, source), "utf8");
  const body = rewriteLinks(marked.parse(markdown, { async: false }));
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/.exec(body);
  const title = output === "index.html" ? nav : h1 ? h1[1].replace(/<[^>]+>/g, "").trim() : nav;
  writeFileSync(join(siteDir, output), page({ title, nav, body }));
  console.log(`built site/${output} from ${source}`);
}

// Tell GitHub Pages to serve files as-is (no Jekyll processing).
writeFileSync(join(siteDir, ".nojekyll"), "");
