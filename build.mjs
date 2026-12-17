// Generates static, crawlable pages for every novel and published chapter.
// Run: node build.mjs   (Node 18+). Output goes to ./read/ and ./sitemap.xml
import { mkdir, writeFile, rm } from 'node:fs/promises';

const SB_URL = 'https://kmlczdtqsvcjffkrvphu.supabase.co';
const SB_KEY = 'sb_publishable_LBmvnUa8n2c2Txfzb1RYrA_IIYBG-Dp'; // public, read-only via RLS
const SITE = 'https://shadowandmagi.github.io/Novel-website';
const HERO = `${SITE}/geoffrey-baumbach-W3yv98ULimI-unsplash.jpg`;

async function q(path) {
  const r = await fetch(`${SB_URL}/rest/v1/${path}`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` } });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.json();
}
const esc = s => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const slugify = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');

function md(str) {
  if (!str) return '';
  return str
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>')
    .replace(/\*(.+?)\*/g,'<em>$1</em>')
    .replace(/__(.+?)__/g,'<u>$1</u>')
    .replace(/~~(.+?)~~/g,'<s>$1</s>')
    .replace(/^—$/gm,'<div class="brk">— — —</div>')
    .split(/\n\n+/)
    .map(p => p.startsWith('<div') ? p : `<p>${p.replace(/\n/g,'<br>').replace(/\u2003/g,'&emsp;')}</p>`)
    .join('\n');
}
const plain = s => String(s ?? '').replace(/[*_~]/g,'').replace(/\s+/g,' ').trim();
const clip = (s, n) => { s = plain(s); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/,'') + '…' : s; };

const CSS = `
:root{--bg:#14101F;--surface:#1F1830;--moon:#E8E3F5;--lav:#9B87C4;--gold:#C9A876;--border:rgba(155,135,196,.25)}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--moon);font-family:Inter,system-ui,sans-serif;line-height:1.7}
a{color:var(--gold)}header{padding:1rem 1.25rem;border-bottom:1px solid var(--border);display:flex;gap:1.25rem;flex-wrap:wrap;align-items:center}
header .brand{font-family:'Cormorant Garamond',serif;font-size:1.4rem;color:var(--moon);text-decoration:none;margin-right:auto}
header a{font-size:.9rem;text-decoration:none;color:var(--lav)}main{max-width:720px;margin:0 auto;padding:2rem 1.25rem 4rem}
h1,h2{font-family:'Cormorant Garamond',serif;font-weight:500;line-height:1.2}h1{font-size:2.2rem;margin:.3rem 0 1rem}
.crumbs{font-size:.85rem;color:var(--lav)}.crumbs a{color:var(--lav)}.tag{display:inline-block;border:1px solid var(--border);border-radius:99px;padding:.1rem .7rem;font-size:.8rem;color:var(--lav);margin-right:.4rem}
.body p{margin:0 0 1rem}.body{font-size:1.1rem}.brk{text-align:center;color:var(--lav);margin:1.5rem 0;letter-spacing:.3em}
.chapters a{display:flex;gap:1rem;padding:.7rem 0;border-bottom:1px solid var(--border);text-decoration:none;color:var(--moon)}.chapters span:first-child{color:var(--lav);min-width:3.5rem}
.soon{opacity:.5;display:flex;gap:1rem;padding:.7rem 0;border-bottom:1px solid var(--border)}.soon span:first-child{color:var(--lav);min-width:3.5rem}
.nav{display:flex;justify-content:space-between;gap:1rem;margin:2.5rem 0 1rem;flex-wrap:wrap}.btn{display:inline-block;border:1px solid var(--border);border-radius:8px;padding:.6rem 1rem;text-decoration:none;color:var(--moon);background:var(--surface)}
.cta{margin-top:2rem;padding:1.2rem;border:1px solid var(--border);border-radius:10px;background:var(--surface)}footer{text-align:center;color:var(--lav);font-size:.8rem;padding:2rem 1rem}`;

function page({ title, desc, path, fontFamily, body, jsonld, ogImage }) {
  const url = `${SITE}/${path}`;
  const fams = ['Cormorant+Garamond:wght@400;500','Inter:wght@400;500'];
  if (fontFamily && !/Inter|Cormorant/.test(fontFamily)) fams.push(fontFamily.replace(/ /g,'+'));
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="article"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${esc(ogImage || HERO)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="google-site-verification" content="qGL3Mes0PHA-C4eKa7eya6V6KUp-XKsWoRcx_IZ9uUM">
<script type="application/ld+json">${JSON.stringify(jsonld)}</script>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${fams.map(f=>'family='+f).join('&')}&display=swap">
<style>${CSS}</style></head><body>
<header><a class="brand" href="${SITE}/">ShadowAndMagi</a><a href="${SITE}/#novels">Novels</a><a href="${SITE}/#about">About</a></header>
<main>${body}</main>
<footer>© ShadowAndMagi · <a href="${SITE}/">Home</a></footer></body></html>`;
}

const [novels, chapters] = await Promise.all([
  q('novels?select=*,series(title)&order=sort_order'),
  q('chapters?select=*,characters(name)&published=eq.true&order=chapter_number'),
]);

await rm('read', { recursive: true, force: true });
const urls = [{ loc: `${SITE}/`, pr: '1.0' }, { loc: `${SITE}/read/`, pr: '0.9' }];
let count = 0;

for (const n of novels) {
  const nslug = n.slug || slugify(n.title);
  const chs = chapters.filter(c => c.novel_id === n.id);
  const live = chs.filter(c => !c.coming_soon);
  const npath = `read/${nslug}/`;
  const nurl = `${SITE}/${npath}`;
  const first = live[0];
  const desc = clip(n.synopsis, 155) || `${n.title}, a ${n.genre || 'fantasy'} web novel by ShadowAndMagi. Read free online.`;
  const listing = chs.map(c => c.coming_soon
    ? `<div class="soon"><span>Ch. ${esc(c.chapter_number)}</span><span>${esc(c.title)} — coming soon</span></div>`
    : `<a href="${SITE}/read/${nslug}/${esc(c.slug)}/"><span>Ch. ${esc(c.chapter_number)}</span><span>${esc(c.title)}</span></a>`).join('\n');
  const body = `
<div class="crumbs">${n.series ? esc(n.series.title) + ' · ' : ''}Web novel</div>
<h1>${esc(n.title)}</h1>
<p><span class="tag">${esc(n.status)}</span>${n.genre ? `<span class="tag">${esc(n.genre)}</span>` : ''}</p>
${n.cover_url ? `<img src="${esc(n.cover_url)}" alt="${esc(n.title)} cover" style="max-width:220px;border-radius:8px;float:right;margin:0 0 1rem 1rem">` : ''}
<div class="body">${md(n.synopsis)}</div>
${first ? `<p><a class="btn" href="${SITE}/read/${nslug}/${esc(first.slug)}/">Start reading: Chapter ${esc(first.chapter_number)}</a></p>` : ''}
<h2 style="clear:both">Chapters</h2><div class="chapters">${listing || '<p>Coming soon.</p>'}</div>
<div class="cta">Want to comment, react or subscribe? <a href="${SITE}/#novel/${n.id}">Open the interactive page</a>.</div>`;
  await mkdir(npath, { recursive: true });
  await writeFile(`${npath}index.html`, page({
    title: `${n.title} – ${n.genre || 'Fantasy'} Web Novel | ShadowAndMagi`, desc, path: npath, body, ogImage: n.cover_url,
    jsonld: { '@context':'https://schema.org','@type':'Book',name:n.title,url:nurl,description:plain(n.synopsis),genre:n.genre||'Fantasy',inLanguage:'en',author:{'@type':'Person',name:'ShadowAndMagi'},...(n.cover_url?{image:n.cover_url}:{}) },
  }));
  urls.push({ loc: nurl, pr: '0.9' }); count++;

  for (const [i, c] of live.entries()) {
    const prev = live[i-1], next = live[i+1];
    const cpath = `read/${nslug}/${c.slug}/`;
    const cbody = `
<div class="crumbs"><a href="${SITE}/">Home</a> › <a href="${nurl}">${esc(n.title)}</a> › Chapter ${esc(c.chapter_number)}</div>
<h1>Chapter ${esc(c.chapter_number)}: ${esc(c.title)}</h1>
${c.characters ? `<p class="crumbs">${esc(c.characters.name)}'s perspective</p>` : ''}
<div class="body" style="font-family:'${esc(c.pov_font || 'Inter')}',serif">${md(c.content)}</div>
${c.author_note ? `<div class="cta"><strong>Author's note</strong><br>${md(c.author_note)}</div>` : ''}
<div class="nav">${prev ? `<a class="btn" href="${SITE}/read/${nslug}/${esc(prev.slug)}/">← Ch. ${esc(prev.chapter_number)}</a>` : '<span></span>'}${next ? `<a class="btn" href="${SITE}/read/${nslug}/${esc(next.slug)}/">Ch. ${esc(next.chapter_number)} →</a>` : '<span></span>'}</div>
<div class="cta">Join the discussion, agree or disagree, and subscribe: <a href="${SITE}/#chapter/${c.id}">open this chapter on the interactive site</a>.</div>`;
    await mkdir(cpath, { recursive: true });
    await writeFile(`${cpath}index.html`, page({
      title: `${n.title} – Chapter ${c.chapter_number}: ${c.title} | ShadowAndMagi`,
      desc: clip(c.content, 155) || `Read ${n.title}, Chapter ${c.chapter_number}: ${c.title}, free online.`,
      path: cpath, fontFamily: c.pov_font, body: cbody, ogImage: n.cover_url,
      jsonld: { '@context':'https://schema.org','@type':'Chapter',name:`Chapter ${c.chapter_number}: ${c.title}`,url:`${SITE}/${cpath}`,position:c.chapter_number,isPartOf:{'@type':'Book',name:n.title,url:nurl},author:{'@type':'Person',name:'ShadowAndMagi'},datePublished:c.created_at },
    }));
    urls.push({ loc: `${SITE}/${cpath}`, pr: '0.8' }); count++;
  }
}

await mkdir('read', { recursive: true });
await writeFile('read/index.html', page({
  title: 'Read Free Web Novels Online | ShadowAndMagi', desc: 'Free dark progression fantasy web novels by ShadowAndMagi, including Beneath The Borrowed Moons.', path: 'read/',
  body: `<h1>Novels</h1>` + novels.map(n => `<div class="cta" style="margin-bottom:1rem"><h2 style="margin:0 0 .4rem"><a href="${SITE}/read/${n.slug || slugify(n.title)}/">${esc(n.title)}</a></h2><p style="margin:0">${esc(clip(n.synopsis, 200))}</p></div>`).join(''),
  jsonld: { '@context':'https://schema.org','@type':'CollectionPage',name:'Novels by ShadowAndMagi',url:`${SITE}/read/` },
}));
await writeFile('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${u.loc}</loc><changefreq>weekly</changefreq><priority>${u.pr}</priority></url>`).join('\n')}
</urlset>
`);
console.log(`Built ${count} pages, ${urls.length} sitemap URLs.`);
