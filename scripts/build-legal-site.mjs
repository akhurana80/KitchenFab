#!/usr/bin/env node
/**
 * Generates the public policy site from the in-app policy components.
 *
 * Play Console and App Store Connect both require a publicly reachable privacy
 * policy URL at submission; in-app text does not satisfy that. Rather than keep
 * a fourth copy of the wording, this script derives the hosted pages FROM the
 * apps, so the published policy cannot drift from what users actually see.
 *
 * Sources (each exports <H>heading</H> / <P>paragraph</P> bodies):
 *   apps/mobile-customer/src/components/LegalModal.tsx  → customer copy (OG)
 *   apps/mobile-react/src/components/LegalModal.tsx     → partner copy (KREW mobile)
 *   apps/web-krew/src/components/LegalModal.tsx         → partner copy (KREW web)
 *
 * The two partner copies must agree; the script fails loudly if they diverge.
 *
 *   node scripts/build-legal-site.mjs          # write legal/site/
 *   node scripts/build-legal-site.mjs --check  # verify only, no writes (CI)
 *
 * Output is plain static HTML — deploy legal/site/ to any static host (Cloudflare
 * Pages, GitHub Pages), and the backend also serves it at /legal/*.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'legal', 'site');
const CHECK_ONLY = process.argv.includes('--check');

const SOURCES = {
  customer: 'apps/mobile-customer/src/components/LegalModal.tsx',
  partnerMobile: 'apps/mobile-react/src/components/LegalModal.tsx',
  partnerWeb: 'apps/web-krew/src/components/LegalModal.tsx',
};

const SECTIONS = [
  { key: 'privacy', fn: 'PrivacyBody', title: 'Privacy Policy', file: 'privacy.html' },
  { key: 'terms', fn: 'TermsBody', title: 'Terms of Service', file: 'terms.html' },
  { key: 'grievance', fn: 'GrievanceBody', title: 'Grievance & Support', file: 'grievance.html' },
];

/** Decode the JSX-escaped entities and quoted braces the components use. */
function decode(text) {
  return text
    .replace(/\{'([^']*)'\}/g, '$1')   // {' '} and {'{{...}}'} literals
    .replace(/\{" "\}/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Pull the <H>/<P> sequence out of one body function. */
function extractBody(src, fnName, file) {
  const start = src.indexOf(`function ${fnName}(`);
  if (start === -1) throw new Error(`${file}: ${fnName} not found`);
  // Body ends at the next top-level "function " or "export " after start.
  const rest = src.slice(start + 1);
  const endRel = rest.search(/\n(?:function |export )/);
  const body = endRel === -1 ? rest : rest.slice(0, endRel);

  const blocks = [];
  const re = /<(H|P)>([\s\S]*?)<\/\1>/g;
  let m;
  while ((m = re.exec(body)) !== null) {
    const text = decode(m[2]);
    if (!text) continue;
    if (/^\{\/\*/.test(text)) continue; // skip JSX comments
    blocks.push({ tag: m[1] === 'H' ? 'h' : 'p', text });
  }
  if (!blocks.length) throw new Error(`${file}: ${fnName} produced no content`);
  return blocks;
}

function loadDoc(relPath) {
  const abs = join(ROOT, relPath);
  if (!existsSync(abs)) throw new Error(`missing source: ${relPath}`);
  const src = readFileSync(abs, 'utf8');
  const out = {};
  for (const s of SECTIONS) out[s.key] = extractBody(src, s.fn, relPath);
  return out;
}

const customer = loadDoc(SOURCES.customer);
const partnerMobile = loadDoc(SOURCES.partnerMobile);
const partnerWeb = loadDoc(SOURCES.partnerWeb);

// ── Cross-check: the two partner copies must say the same thing ──────────────
const drift = [];
for (const s of SECTIONS) {
  const a = partnerMobile[s.key];
  const b = partnerWeb[s.key];
  if (a.length !== b.length) {
    drift.push(`${s.title}: KREW mobile has ${a.length} blocks, KREW web has ${b.length}`);
    continue;
  }
  a.forEach((blk, i) => {
    // Exact match required. Partner policy text is one legal document shown on
    // two surfaces; phrasing that differs "harmlessly" is how the two copies
    // quietly diverge. Wording is chosen to read correctly in both (e.g. "in
    // KREW", "device or browser settings") rather than tailored per surface.
    if (blk.text !== b[i].text) {
      drift.push(`${s.title} block ${i + 1}:\n    mobile: ${blk.text.slice(0, 90)}…\n    web:    ${b[i].text.slice(0, 90)}…`);
    }
  });
}

// Grievance contact must be byte-identical everywhere — it is a legal disclosure.
const contactOf = doc => doc.grievance.filter(b => /^(Name|Email|Phone|Address):/.test(b.text)).map(b => b.text).join(' | ');
const contacts = { OG: contactOf(customer), 'KREW mobile': contactOf(partnerMobile), 'KREW web': contactOf(partnerWeb) };
const uniqueContacts = [...new Set(Object.values(contacts))];
if (uniqueContacts.length > 1) {
  drift.push(`Grievance officer details differ across apps:\n    ${Object.entries(contacts).map(([k, v]) => `${k}: ${v}`).join('\n    ')}`);
}

if (drift.length) {
  console.error('✖ policy copy has drifted:\n');
  for (const d of drift) console.error('  - ' + d);
  console.error('\nFix the components so they agree, then re-run.');
  process.exit(1);
}
console.log('✓ policy copy consistent across OG, KREW mobile, KREW web');
console.log(`  grievance contact: ${uniqueContacts[0]}`);

if (CHECK_ONLY) process.exit(0);

// ── Render ───────────────────────────────────────────────────────────────────
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const CSS = `
:root { color-scheme: light dark; --bg:#ffffff; --fg:#16181d; --sub:#5b6270; --line:#e4e7ec; --card:#f7f8fa; --accent:#c8102e; }
@media (prefers-color-scheme: dark) {
  :root { --bg:#0b0c0f; --fg:#f2f4f8; --sub:#9aa3b2; --line:#22252c; --card:#14161b; }
}
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--fg); font:16px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; }
.wrap { max-width: 46rem; margin: 0 auto; padding: 2.5rem 1.25rem 5rem; }
header { border-bottom:1px solid var(--line); padding-bottom:1.25rem; margin-bottom:2rem; }
.brand { font-weight:800; letter-spacing:-.02em; font-size:1.05rem; }
.brand span { color:var(--accent); }
h1 { font-size:1.9rem; letter-spacing:-.02em; margin:.6rem 0 .35rem; }
h2 { font-size:1.15rem; margin:2.25rem 0 .5rem; letter-spacing:-.01em; }
h3 { font-size:.98rem; margin:1.4rem 0 .3rem; }
p { margin:.45rem 0; color:var(--sub); }
.meta { color:var(--sub); font-size:.85rem; }
nav { display:flex; flex-wrap:wrap; gap:.5rem; margin-top:1rem; }
nav a { display:inline-block; padding:.4rem .75rem; border:1px solid var(--line); border-radius:999px; font-size:.85rem; text-decoration:none; color:var(--fg); background:var(--card); }
nav a[aria-current="page"] { border-color:var(--accent); color:var(--accent); font-weight:600; }
.note { background:var(--card); border:1px solid var(--line); border-left:3px solid var(--accent); border-radius:8px; padding:.85rem 1rem; margin:1.25rem 0; font-size:.87rem; color:var(--sub); }
.audience { margin-top:2.5rem; padding-top:.5rem; }
.audience:first-of-type { margin-top:1rem; }
footer { margin-top:3.5rem; padding-top:1.25rem; border-top:1px solid var(--line); font-size:.82rem; color:var(--sub); }
a { color:var(--accent); }
`;

function renderBlocks(blocks) {
  return blocks.map(b => (b.tag === 'h' ? `        <h3>${esc(b.text)}</h3>` : `        <p>${esc(b.text)}</p>`)).join('\n');
}

function page({ title, file, bodyHtml }) {
  const nav = [{ title: 'Home', file: 'index.html' }, ...SECTIONS]
    .map(s => `<a href="${s.file}"${s.file === file ? ' aria-current="page"' : ''}>${esc(s.title ?? 'Home')}</a>`)
    .join('\n      ');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — OG &amp; KREW</title>
<meta name="description" content="${esc(title)} for the OG customer app and the KREW partner app.">
<style>${CSS}</style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="brand">OG <span>&amp;</span> KREW</div>
      <h1>${esc(title)}</h1>
      <p class="meta">Last updated: pilot draft</p>
      <nav>
      ${nav}
      </nav>
    </header>
${bodyHtml}
    <footer>
      <p>OG is the customer app; KREW is the partner app for delivery partners, restaurant staff, and administrators.</p>
      <p>Draft for review — final wording to be confirmed by legal counsel before public launch.</p>
    </footer>
  </div>
</body>
</html>
`;
}

mkdirSync(OUT_DIR, { recursive: true });
const written = [];

for (const s of SECTIONS) {
  const body = `    <div class="note">This page applies to both of our apps. Customer terms are shown first, partner terms below.</div>

    <section class="audience">
      <h2>For customers (OG app)</h2>
${renderBlocks(customer[s.key])}
    </section>

    <section class="audience">
      <h2>For partners (KREW app — delivery partners, restaurants, administrators)</h2>
${renderBlocks(partnerMobile[s.key])}
    </section>${s.key === 'privacy' ? `

    <section class="audience">
      <h2>Contact</h2>
      <p>For any question about this policy, or to access, correct, or delete your personal data:</p>
${renderBlocks(customer.grievance.filter(b => /^(Name|Email|Phone|Address):/.test(b.text)))}
      <p>See <a href="grievance.html">Grievance &amp; Support</a> for response times and the full process.</p>
    </section>` : ''}`;
  const html = page({ title: s.title, file: s.file, bodyHtml: body });
  writeFileSync(join(OUT_DIR, s.file), html);
  written.push(`legal/site/${s.file}`);
}

const indexBody = `    <section class="audience">
      <h2>Policies</h2>
      <p>These policies cover <strong>OG</strong> (the customer ordering app) and <strong>KREW</strong> (the partner app used by delivery partners, restaurant staff, and administrators).</p>
${SECTIONS.map(s => `      <h3><a href="${s.file}">${esc(s.title)}</a></h3>`).join('\n')}
    </section>

    <section class="audience">
      <h2>Contact</h2>
${renderBlocks(customer.grievance.filter(b => /^(Name|Email|Phone|Address):/.test(b.text) || /Grievance Officer/.test(b.text)))}
    </section>`;
writeFileSync(join(OUT_DIR, 'index.html'), page({ title: 'Policies', file: 'index.html', bodyHtml: indexBody }));
written.push('legal/site/index.html');

console.log('\n✓ generated:');
for (const f of written) console.log('  ' + f);
console.log('\n  Store submission privacy URL: <host>/legal/privacy.html');
