#!/usr/bin/env node
// Builds a static docs site in ./site from the repository's Markdown docs.
// Relative links to *.md files are rewritten to *.html so they work on the site.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { marked } from "marked";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const siteDir = join(root, "site");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));

// Output page name for each source doc. README is the landing page.
const pages = [
  { source: "README.md", output: "index.html", nav: "Overview" },
  { source: "MIGRATION-v3.md", output: "MIGRATION-v3.html", nav: "Migrating to 3.x" },
  { source: "CHANGELOG.md", output: "CHANGELOG.html", nav: "Changelog" },
];

const style = `
  :root { color-scheme: light dark; --max: 52rem; }
  body { font: 16px/1.6 system-ui, sans-serif; margin: 0; }
  header, main, footer { max-width: var(--max); margin: 0 auto; padding: 0 1.25rem; }
  header { padding-top: 1rem; border-bottom: 1px solid #8884; display: flex; flex-wrap: wrap; gap: 1rem; align-items: center; }
  header strong { font-size: 1.1rem; margin-right: auto; }
  header a { text-decoration: none; }
  header a[aria-current="page"] { font-weight: 600; text-decoration: underline; }
  main { padding-top: 1.5rem; padding-bottom: 3rem; }
  pre, code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.9em; }
  pre { overflow-x: auto; padding: 0.75rem 1rem; background: #8881; border-radius: 6px; }
  code { background: #8881; padding: 0.1em 0.3em; border-radius: 4px; }
  pre code { background: none; padding: 0; }
  table { border-collapse: collapse; display: block; overflow-x: auto; }
  th, td { border: 1px solid #8884; padding: 0.4rem 0.6rem; text-align: left; vertical-align: top; }
  img { max-width: 100%; }
  footer { padding-bottom: 2rem; font-size: 0.9rem; opacity: 0.8; }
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
  <header>
    <strong>store2</strong>
    ${links}
    <a href="https://www.npmjs.com/package/store2">npm</a>
    <a href="https://github.com/nbubna/store">GitHub</a>
  </header>
  <main>
${body}
  </main>
  <footer>store2 ${pkg.version} · MIT license</footer>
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
