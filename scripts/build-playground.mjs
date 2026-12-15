// Generates site/playground.html and copies built ESM files into site/lib/.
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const presets = [
  {
    id: "core",
    label: "Core Basics",
    code: `import store from "store2";

// Shorthand & explicit API
store("count", 1);
store.set("user", { name: "Ada", visits: 1 });

// Atomic read-modify-write with transact
store.transact("user", (u) => {
  u.visits += 1;
});

console.log("count:", store("count"));
console.log("user:", store.get("user"));
console.log("keys:", store.keys(), "size:", store.size());`,
  },
  {
    id: "namespaces",
    label: "Namespaces & Areas",
    code: `import store from "store2";

// Namespaces isolate keys with an automatic prefix
const cart = store.namespace("cart");
cart("total", 23.25);
cart.set("items", ["book", "pen"]);

// Separate storage areas
store.session("step", 2);
store.page("ephemeral", { note: "cleared on reload" });

console.log("cart.getAll():", cart.getAll());
console.log("session step:", store.session("step"));
console.log("page ephemeral:", store.page("ephemeral"));`,
  },
  {
    id: "devalue",
    label: "devalue",
    code: `import store from "store2";
import "store2/devalue";

store.set("rich", {
  createdAt: new Date(),
  tags: new Set(["js", "storage"]),
  meta: new Map([["theme", "dark"]]),
  big: 42n,
});

const rich = store.get("rich");
console.log("Date?", rich.createdAt instanceof Date, rich.createdAt.toISOString());
console.log("Set:", [...rich.tags]);
console.log("Map:", Object.fromEntries(rich.meta));
console.log("BigInt:", rich.big.toString());`,
  },
  {
    id: "cache",
    label: "cache (TTL)",
    code: `import store from "store2";
import "store2/cache";

store.set("token", "abc-123", 3); // expires in 3 seconds
console.log("Right now:", store.get("token"));

setTimeout(() => {
  console.log("After 3.5s:", store.get("token"));
  console.log("Flushed expired:", store.flush());
}, 3500);`,
  },
  {
    id: "on",
    label: "on (Events)",
    code: `import store from "store2";
import "store2/on";

const handler = (e) => {
  console.log("event:", { key: e.key, old: e.oldValue, next: e.newValue, inTab: e.inTab });
};

store.on("theme", handler, { inTab: true });
store.set("theme", "dark");
store.set("theme", "light");
store.off("theme", handler);`,
  },
  {
    id: "proxy",
    label: "proxy",
    code: `import store from "store2/proxy";

store.count = 1;
store.count++;

store.profile = { name: "Ada", prefs: { theme: "dark" } };
store.profile.prefs.theme = "light"; // nested mutation persists!

console.log("count:", store.count);
console.log("profile:", store.profile);`,
  },
  {
    id: "array",
    label: "array",
    code: `import store from "store2";
import "store2/array";

store.set("recent", ["home"]);
store.push("recent", "docs", "playground");
console.log("indexOf docs:", store.indexOf("recent", "docs"));
console.log("pop:", store.pop("recent"));
store.array("unshift", "recent", ["intro"]);
console.log("final:", store.get("recent"));`,
  },
  {
    id: "cookie",
    label: "cookie",
    code: `import store from "store2";
import "store2/cookie";

store.cookie("theme", "dark");
const prefs = store.cookie.namespace("prefs");
prefs.set("lang", "en");

console.log("cookie theme:", store.cookie("theme"));
console.log("cookie all:", store.cookie.getAll());`,
  },
  {
    id: "indexeddb",
    label: "indexeddb",
    code: `import store from "store2";
import "store2/indexeddb";

await store.idb.set("note", { title: "Hello IDB", savedAt: Date.now() });
console.log("idb.get:", await store.idb.get("note"));
console.log("idb.keys:", await store.idb.keys());`,
  },
];

const playgroundStyle = `
  .pg-wrap {
    max-width: var(--max);
    margin: 1.5rem auto 2.5rem;
    padding: 0 1.25rem;
  }
  .pg-intro {
    margin: 0 0 1rem;
    color: var(--muted);
    font-size: 0.96rem;
  }
  .pg-presets {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    margin-bottom: 1rem;
  }
  .pg-preset {
    appearance: none;
    border: 1px solid var(--border-strong);
    background: var(--surface);
    color: var(--text);
    padding: 0.35rem 0.75rem;
    border-radius: 999px;
    font: 500 0.85rem/1.2 inherit;
    cursor: pointer;
    transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
  }
  .pg-preset:hover {
    border-color: var(--accent-border);
    background: var(--accent-bg);
    color: var(--accent-text);
  }
  .pg-preset[aria-pressed="true"] {
    background: var(--accent);
    border-color: var(--accent);
    color: #ffffff;
  }
  .pg-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
    gap: 1.25rem;
    align-items: start;
  }
  @media (max-width: 900px) {
    .pg-grid { grid-template-columns: minmax(0, 1fr); }
  }
  .pg-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: var(--shadow);
    overflow: hidden;
  }
  .pg-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    padding: 0.65rem 1rem;
    background: var(--table-head-bg);
    border-bottom: 1px solid var(--border);
  }
  .pg-bar strong { font-size: 0.9rem; }
  .pg-actions { display: flex; gap: 0.5rem; align-items: center; }
  .pg-btn {
    appearance: none;
    border: 1px solid var(--border-strong);
    background: var(--surface);
    color: var(--text);
    padding: 0.32rem 0.75rem;
    border-radius: 6px;
    font: 600 0.84rem/1.2 inherit;
    cursor: pointer;
  }
  .pg-btn:hover { background: var(--accent-bg); color: var(--accent-text); border-color: var(--accent-border); }
  .pg-btn-primary {
    background: var(--accent);
    border-color: var(--accent);
    color: #ffffff;
  }
  .pg-btn-primary:hover { background: var(--accent-hover); border-color: var(--accent-hover); color: #ffffff; }
  .pg-editor {
    display: block;
    width: 100%;
    min-height: 16rem;
    padding: 1rem;
    border: 0;
    resize: vertical;
    background: var(--code-bg);
    color: var(--text);
    font: 0.9rem/1.55 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    tab-size: 2;
  }
  .pg-editor:focus { outline: 2px solid var(--accent); outline-offset: -2px; }
  .pg-console {
    margin: 0;
    padding: 0.85rem 1rem;
    min-height: 5.5rem;
    max-height: 15rem;
    overflow: auto;
    border: 0;
    border-top: 1px solid var(--border);
    border-radius: 0;
    background: var(--surface);
    font: 0.85rem/1.5 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .pg-console-empty { color: var(--muted); font-style: italic; }
  .pg-console-err { color: #dc2626; }
  @media (prefers-color-scheme: dark) {
    .pg-console-err { color: #f87171; }
  }
  .pg-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
    padding: 0.5rem 0.75rem;
    border-bottom: 1px solid var(--border);
    background: var(--bg);
  }
  .pg-tab {
    appearance: none;
    border: 1px solid transparent;
    background: transparent;
    color: var(--muted);
    padding: 0.28rem 0.6rem;
    border-radius: 6px;
    font: 500 0.82rem/1.2 inherit;
    cursor: pointer;
  }
  .pg-tab:hover { color: var(--text); background: var(--table-head-bg); }
  .pg-tab[aria-selected="true"] {
    color: var(--accent-text);
    background: var(--accent-bg);
    border-color: var(--accent-border);
    font-weight: 600;
  }
  .pg-inspector {
    padding: 0.75rem 1rem 1rem;
    max-height: 26rem;
    overflow: auto;
  }
  .pg-inspector table { margin: 0; font-size: 0.84rem; }
  .pg-inspector td code { font-size: 0.82rem; word-break: break-all; }
  .pg-empty { color: var(--muted); font-size: 0.88rem; margin: 0.5rem 0; }
`;

export function buildPlayground({ root, siteDir, pkg, navItems, baseStyle }) {
  const libDir = join(siteDir, "lib");
  const libExtDir = join(libDir, "extensions");
  mkdirSync(libExtDir, { recursive: true });

  copyFileSync(join(root, "dist/store2.mjs"), join(libDir, "store2.mjs"));

  const imports = { store2: "./lib/store2.mjs" };
  const extFiles = readdirSync(join(root, "dist/extensions")).filter((f) => f.endsWith(".mjs"));
  for (const file of extFiles) {
    copyFileSync(join(root, "dist/extensions", file), join(libExtDir, file));
    const name = file.slice(0, -4);
    imports[`store2/${name}`] = `./lib/extensions/${file}`;
  }

  const navLinks = navItems
    .map(
      (p) =>
        `<a href="${p.output}"${p.output === "playground.html" ? ' aria-current="page"' : ""}>${p.nav}</a>`,
    )
    .join("\n      ");

  const presetButtons = presets
    .map(
      (p, i) =>
        `<button class="pg-preset" type="button" data-preset="${p.id}" aria-pressed="${i === 0 ? "true" : "false"}">${p.label}</button>`,
    )
    .join("\n        ");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Playground · store2 ${pkg.version}</title>
  <link rel="icon" type="image/svg+xml" href="favicon.svg">
  <script type="importmap">${JSON.stringify({ imports })}</script>
  <style>${baseStyle}\n${playgroundStyle}</style>
</head>
<body>
  <a class="skip-link" href="#content">Skip to content</a>
  <header class="site-header">
    <div class="header-inner">
      <a class="brand" href="index.html">store2 <span class="brand-version">v${pkg.version}</span></a>
      <nav aria-label="Primary">
      ${navLinks}
      </nav>
      <div class="ext-links">
        <a href="https://www.npmjs.com/package/store2">npm</a>
        <a href="https://github.com/nbubna/store">GitHub</a>
      </div>
    </div>
  </header>
  <div class="pg-wrap" id="content">
    <h1>Playground</h1>
    <p class="pg-intro">Try <code>store2</code> and its extensions live in your browser. Pick a preset or edit the code, press <strong>Run</strong> (or <code>Ctrl/Cmd + Enter</code>), and watch the Storage Inspector update.</p>
    <div class="pg-presets" role="group" aria-label="Code presets">
      ${presetButtons}
    </div>
    <div class="pg-grid">
      <section class="pg-card" aria-label="Code editor and console">
        <div class="pg-bar">
          <strong>Code (ESM)</strong>
          <div class="pg-actions">
            <button class="pg-btn pg-btn-primary" id="pg-run" type="button">Run &#9654;</button>
          </div>
        </div>
        <textarea class="pg-editor" id="pg-editor" spellcheck="false" aria-label="JavaScript code editor"></textarea>
        <div class="pg-bar">
          <strong>Console</strong>
          <button class="pg-btn" id="pg-clear-log" type="button">Clear</button>
        </div>
        <pre class="pg-console" id="pg-console"><span class="pg-console-empty">Click Run to execute the snippet.</span></pre>
      </section>
      <section class="pg-card" aria-label="Live storage inspector">
        <div class="pg-bar">
          <strong>Storage Inspector</strong>
          <div class="pg-actions">
            <button class="pg-btn" id="pg-refresh" type="button">Refresh</button>
            <button class="pg-btn" id="pg-clear-storage" type="button">Clear Area</button>
          </div>
        </div>
        <div class="pg-tabs" role="tablist" aria-label="Storage areas">
          <button class="pg-tab" role="tab" data-area="local" aria-selected="true">localStorage <span data-count="local">(0)</span></button>
          <button class="pg-tab" role="tab" data-area="session" aria-selected="false">sessionStorage <span data-count="session">(0)</span></button>
          <button class="pg-tab" role="tab" data-area="page" aria-selected="false">page <span data-count="page">(0)</span></button>
          <button class="pg-tab" role="tab" data-area="cookie" aria-selected="false">cookie <span data-count="cookie">(0)</span></button>
        </div>
        <div class="pg-inspector" id="pg-inspector"></div>
      </section>
    </div>
  </div>
  <footer>
    <span>store2 ${pkg.version} · MIT license</span>
    <span><a href="https://github.com/nbubna/store">GitHub</a> · <a href="https://www.npmjs.com/package/store2">npm</a></span>
  </footer>
  <script type="module">
    import store from "store2";

    const PRESETS = ${JSON.stringify(presets)};
    const editor = document.getElementById("pg-editor");
    const consoleEl = document.getElementById("pg-console");
    const inspectorEl = document.getElementById("pg-inspector");
    const presetBtns = Array.from(document.querySelectorAll(".pg-preset"));
    const tabBtns = Array.from(document.querySelectorAll(".pg-tab"));
    let activeArea = "local";

    const formatVal = (v) => {
      if (typeof v === "string") return v;
      if (typeof v === "bigint") return v.toString() + "n";
      try {
        return JSON.stringify(v, (_k, val) => (typeof val === "bigint" ? val.toString() + "n" : val));
      } catch {
        return String(v);
      }
    };

    const appendLog = (args, isErr = false) => {
      if (consoleEl.querySelector(".pg-console-empty")) consoleEl.textContent = "";
      const line = document.createElement("div");
      if (isErr) line.className = "pg-console-err";
      line.textContent = args.map(formatVal).join(" ");
      consoleEl.appendChild(line);
      consoleEl.scrollTop = consoleEl.scrollHeight;
    };

    const readCookies = () => {
      if (!document.cookie) return [];
      return document.cookie.split("; ").filter(Boolean).map((pair) => {
        const idx = pair.indexOf("=");
        return idx === -1 ? [pair, ""] : [pair.slice(0, idx), pair.slice(idx + 1)];
      });
    };

    const readAreaEntries = (area) => {
      if (area === "local") return Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)]);
      if (area === "session") return Object.keys(sessionStorage).sort().map((k) => [k, sessionStorage.getItem(k)]);
      if (area === "page") return store.page.keys().sort().map((k) => [k, formatVal(store.page.get(k))]);
      if (area === "cookie") return readCookies();
      return [];
    };

    const escapeHtml = (s) =>
      String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

    const renderInspector = () => {
      for (const name of ["local", "session", "page", "cookie"]) {
        const badge = document.querySelector(\`[data-count="\${name}"]\`);
        if (badge) badge.textContent = \`(\${readAreaEntries(name).length})\`;
      }
      const entries = readAreaEntries(activeArea);
      if (!entries.length) {
        inspectorEl.innerHTML = '<p class="pg-empty">No entries in this area yet.</p>';
        return;
      }
      const rows = entries
        .map(([k, v]) => \`<tr><td><code>\${escapeHtml(k)}</code></td><td><code>\${escapeHtml(v)}</code></td></tr>\`)
        .join("");
      inspectorEl.innerHTML = \`<table><thead><tr><th>Key</th><th>Raw Value</th></tr></thead><tbody>\${rows}</tbody></table>\`;
    };

    const runCode = async () => {
      consoleEl.textContent = "";
      const origLog = console.log;
      const origWarn = console.warn;
      const origErr = console.error;
      console.log = (...a) => { origLog(...a); appendLog(a); renderInspector(); };
      console.warn = (...a) => { origWarn(...a); appendLog(a); };
      console.error = (...a) => { origErr(...a); appendLog(a, true); };
      const blob = new Blob([editor.value + "\\n//# sourceURL=playground.mjs"], { type: "text/javascript" });
      const url = URL.createObjectURL(blob);
      try {
        await import(url);
        if (!consoleEl.textContent) {
          consoleEl.innerHTML = '<span class="pg-console-empty">Executed with no console output.</span>';
        }
      } catch (err) {
        appendLog([err?.stack || String(err)], true);
      } finally {
        URL.revokeObjectURL(url);
        renderInspector();
        setTimeout(() => {
          console.log = origLog;
          console.warn = origWarn;
          console.error = origErr;
          renderInspector();
        }, 4500);
      }
    };

    const selectPreset = (id) => {
      const preset = PRESETS.find((p) => p.id === id) || PRESETS[0];
      editor.value = preset.code;
      for (const btn of presetBtns) {
        btn.setAttribute("aria-pressed", btn.dataset.preset === preset.id ? "true" : "false");
      }
    };

    for (const btn of presetBtns) {
      btn.addEventListener("click", () => selectPreset(btn.dataset.preset));
    }
    for (const btn of tabBtns) {
      btn.addEventListener("click", () => {
        activeArea = btn.dataset.area;
        for (const t of tabBtns) t.setAttribute("aria-selected", t === btn ? "true" : "false");
        renderInspector();
      });
    }

    document.getElementById("pg-run").addEventListener("click", runCode);
    document.getElementById("pg-clear-log").addEventListener("click", () => {
      consoleEl.innerHTML = '<span class="pg-console-empty">Console cleared.</span>';
    });
    document.getElementById("pg-refresh").addEventListener("click", renderInspector);
    document.getElementById("pg-clear-storage").addEventListener("click", () => {
      if (activeArea === "local") localStorage.clear();
      else if (activeArea === "session") sessionStorage.clear();
      else if (activeArea === "page") store.page.clear();
      else if (activeArea === "cookie") {
        for (const [name] of readCookies()) {
          document.cookie = name + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
        }
      }
      renderInspector();
    });
    editor.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        runCode();
      }
    });

    selectPreset(PRESETS[0].id);
    renderInspector();
  </script>
</body>
</html>
`;

  writeFileSync(join(siteDir, "playground.html"), html);
  console.log(`built site/playground.html (+ ${extFiles.length} extensions in site/lib)`);
}
