// Search + Knowledge Graph for AegisFox 2.0.
// Runs in the Electron main process, so plain fetch works with no CORS/proxy problems.
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
// Wikipedia's API rejects generic browser UAs from non-browser clients; it wants an app identity.
const WIKI_UA = 'AegisFox/2.0 (browser; +https://github.com/aegisfox)';

const cache = new Map();
const TTL = 1000 * 60 * 20;

function get(k) {
  const v = cache.get(k);
  if (!v) return null;
  if (Date.now() - v.t > TTL) { cache.delete(k); return null; }
  return v.v;
}
function put(k, v) {
  if (cache.size > 80) cache.delete(cache.keys().next().value);
  cache.set(k, { v, t: Date.now() });
}


const NAME_MAP = {
  'youtube.com': 'YouTube', 'en.wikipedia.org': 'Wikipedia', 'wikipedia.org': 'Wikipedia',
  'github.com': 'GitHub', 'reddit.com': 'Reddit', 'old.reddit.com': 'Reddit',
  'news.ycombinator.com': 'Hacker News', 'stackoverflow.com': 'Stack Overflow',
  'bbc.com': 'BBC', 'bbc.co.uk': 'BBC', 'theguardian.com': 'The Guardian',
  'nytimes.com': 'The New York Times', 'proton.me': 'Proton', 'mozilla.org': 'Mozilla',
  'amazon.com': 'Amazon', 'openai.com': 'OpenAI', 'python.org': 'Python',
  'developer.mozilla.org': 'MDN', 'arxiv.org': 'arXiv', 'nature.com': 'Nature',
};
function prettyName(host) {
  const h = String(host || '').replace(/^www\./, '').toLowerCase();
  if (NAME_MAP[h]) return NAME_MAP[h];
  if (h.endsWith('.wikipedia.org')) return 'Wikipedia';
  if (h.endsWith('.gov')) return h.replace(/\..*$/, '').toUpperCase() + ' (gov)';
  const base = h.split('.')[0] || h;
  return base.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

const decode = (s) =>
  String(s || '')
    .replace(/&#(\d+);/g, (m, d) => String.fromCharCode(+d))
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');

function strip(html) {
  return decode(String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();
}

// Bing HTML + Wikipedia API in parallel; Wikipedia always works, Bing gives web-wide coverage.
async function searchBing(q, tab) {
  const qq = tab === 'news' ? q + ' news' : tab === 'videos' ? q + ' site:youtube.com' : q;
  const res = await fetch('https://www.bing.com/search?q=' + encodeURIComponent(qq) + '&setlang=en', {
    headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
  });
  const html = await res.text();
  const out = [];
  const blocks = html.match(/<li class="b_algo"[\s\S]*?<\/li>/gi) || [];
  for (const b of blocks) {
    if (out.length >= 10) break;
    const h2 = b.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!h2) continue;
    let url = decode(h2[1]);
    // unwrap bing redirect
    try {
      const u = new URL(url);
      const enc = u.searchParams.get('u');
      if (enc && enc.startsWith('a1')) {
        let b64 = enc.slice(2).replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4) b64 += '=';
        const real = Buffer.from(b64, 'base64').toString('utf8');
        if (real.startsWith('http')) url = real;
      }
    } catch (_) {}
    const title = strip(h2[2]);
    if (!title || !url.startsWith('http')) continue;
    const p = b.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    let host = '';
    try { host = new URL(url).hostname.replace(/^www\./, ''); } catch (_) {}
    const cite = b.match(/<cite[^>]*>([\s\S]*?)<\/cite>/i);
    out.push({
      title,
      url,
      snippet: p ? strip(p[1]).slice(0, 320) : '',
      domain: host,
      siteName: prettyName(host),
      breadcrumb: cite ? strip(cite[1]) : host,
      favicon: 'https://icons.duckduckgo.com/ip3/' + host + '.ico',
    });
  }
  return out;
}

async function searchWiki(q, limit = 6) {
  const r = await fetch(
    'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&list=search&srlimit=' +
      limit + '&srsearch=' + encodeURIComponent(q),
    { headers: { 'User-Agent': WIKI_UA } }
  );
  const j = await r.json();
  return (j?.query?.search || []).map((h) => ({
    title: h.title,
    url: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(h.title.replace(/ /g, '_')),
    snippet: strip(h.snippet),
    domain: 'en.wikipedia.org',
    siteName: 'Wikipedia',
    breadcrumb: 'en.wikipedia.org › ' + h.title,
    favicon: 'https://icons.duckduckgo.com/ip3/en.wikipedia.org.ico',
  }));
}

async function search(q, tab = 'all') {
  const key = 'serp:' + tab + ':' + q.toLowerCase();
  const hit = get(key);
  if (hit) return hit;

  const [bing, wiki] = await Promise.allSettled([searchBing(q, tab), searchWiki(q)]);
  const bingR = bing.status === 'fulfilled' ? bing.value : [];
  const wikiR = wiki.status === 'fulfilled' ? wiki.value : [];

  // merge, de-duplicated by URL, Wikipedia first when it is clearly the topic
  const seen = new Set();
  const results = [];
  for (const r of [...wikiR.slice(0, 3), ...bingR, ...wikiR.slice(3)]) {
    const k = r.url.split('#')[0];
    if (seen.has(k)) continue;
    seen.add(k);
    results.push(r);
  }

  const payload = { query: q, tab, results: results.slice(0, 12) };
  if (results.length) put(key, payload);
  return payload;
}

async function kg(q) {
  const key = 'kg:' + q.toLowerCase();
  const hit = get(key);
  if (hit) return hit;
  try {
    const s = await fetch(
      'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&list=search&srlimit=1&srsearch=' +
        encodeURIComponent(q),
      { headers: { 'User-Agent': WIKI_UA } }
    ).then((r) => r.json());
    const title = s?.query?.search?.[0]?.title;
    if (!title) return { knowledgeGraph: null };
    const sum = await fetch(
      'https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(title.replace(/ /g, '_')),
      { headers: { 'User-Agent': WIKI_UA } }
    ).then((r) => r.json());
    if (!sum || !sum.extract) return { knowledgeGraph: null };
    const payload = {
      knowledgeGraph: {
        title: sum.title,
        subtitle: sum.description || 'Overview',
        extract: sum.extract,
        url: sum.content_urls?.desktop?.page || 'https://en.wikipedia.org/wiki/' + encodeURIComponent(title),
        thumbnail: sum.thumbnail?.source || null,
        favicon: 'https://icons.duckduckgo.com/ip3/en.wikipedia.org.ico',
        facts: [],
      },
    };
    put(key, payload);
    return payload;
  } catch (_) {
    return { knowledgeGraph: null };
  }
}

async function suggest(q) {
  try {
    const r = await fetch('https://www.bing.com/osjson.aspx?query=' + encodeURIComponent(q), {
      headers: { 'User-Agent': UA },
    });
    const j = await r.json();
    return Array.isArray(j?.[1]) ? j[1].slice(0, 8) : [];
  } catch (_) {
    return [];
  }
}

module.exports = { search, kg, suggest };
