import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveProvider, withUtm, slotMap, validate } from './affiliate.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const data = JSON.parse(fs.readFileSync(path.join(root, 'data', 'repos.json'), 'utf8'));
const guideData = JSON.parse(fs.readFileSync(path.join(root, 'data', 'guides.json'), 'utf8'));
const links = JSON.parse(fs.readFileSync(path.join(root, 'links.json'), 'utf8'));
const historyFile = path.join(root, 'data', 'history.json');
const history = fs.existsSync(historyFile)
  ? (JSON.parse(fs.readFileSync(historyFile, 'utf8')).entries || [])
  : [];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));
const wan = (n) => (n / 10000).toFixed(1) + ' 万';
const siteUrl = (links.site_url || '').replace(/\/$/, '');
const hasSiteUrl = Boolean(siteUrl && !siteUrl.includes('YOUR-SITE'));
const defaultSource = links.utm?.default_source || 'gh-index';
const issues = validate(links);
if (issues.length) {
  console.error('CPS config issues:\n- ' + issues.join('\n- '));
  process.exit(1);
}
const activeProviders = Object.entries(links.providers).filter(([, p]) => p.enabled).map(([k]) => k);

const repoByRank = new Map(data.repos.map((r) => [r.rank, r]));
const guides = guideData.guides.map((g) => {
  const repo = repoByRank.get(g.rank);
  if (!repo) throw new Error(`guides.json: rank ${g.rank} 在 repos.json 中不存在`);
  if (!g.slug || !/^[a-z0-9-]+$/.test(g.slug)) throw new Error(`guides.json: slug 非法（rank ${g.rank}）`);
  if (!Array.isArray(g.steps) || g.steps.length !== 3) throw new Error(`guides.json: rank ${g.rank} 需要恰好 3 个步骤`);
  return { ...g, repo, file: `guide-${g.slug}.html` };
});
if (new Set(guides.map((g) => g.slug)).size !== guides.length) throw new Error('guides.json: slug 重复');
if (guides.length !== data.repos.length) throw new Error(`guides.json 覆盖 ${guides.length} 项，repos.json 有 ${data.repos.length} 项`);
const guideByRank = new Map(guides.map((g) => [g.rank, g]));
const guideFiles = guides.map((g) => g.file);

const moreFile = path.join(root, 'data', 'more.json');
const more = fs.existsSync(moreFile) ? JSON.parse(fs.readFileSync(moreFile, 'utf8')) : { items: [] };
const moreGuides = (more.items || []).map((m) => {
  if (!m.slug || !/^[a-z0-9-]+$/.test(m.slug)) throw new Error(`more.json: slug 非法（rank ${m.rank}）`);
  if (!Array.isArray(m.steps) || m.steps.length !== 3) throw new Error(`more.json: rank ${m.rank} 需要恰好 3 个步骤`);
  return { ...m, repo: m, file: `guide-${m.slug}.html` };
});
if (new Set([...guides, ...moreGuides].map((g) => g.slug)).size !== guides.length + moreGuides.length) {
  throw new Error('guides.json / more.json: slug 重复');
}
const moreGuideBySlug = new Map(moreGuides.map((g) => [g.slug, g]));
const allGuides = [...guides, ...moreGuides];
const allGuideFiles = allGuides.map((g) => g.file);
const rankGroups = [
  { file: 'rank11-20.html', from: 11, to: 20, label: '11–20' },
  { file: 'rank21-30.html', from: 21, to: 30, label: '21–30' }
];
const groupForRank = (rank) => rankGroups.find((x) => rank >= x.from && rank <= x.to) || null;
const itemsInGroup = (g) => (more.items || []).filter((m) => m.rank >= g.from && m.rank <= g.to);
const guidesInGroup = (g) => moreGuides.filter((x) => x.repo.rank >= g.from && x.repo.rank <= g.to);

function adBox(placementKey, text) {
  const p = resolveProvider(links, placementKey);
  if (!p) return '';
  const href = esc(withUtm(p.url, defaultSource, links.utm, placementKey));
  return `<aside class="ad">
    <div class="ad-head"><span class="badge">推广 / 广告</span><span>${esc(p.vendor)}</span></div>
    <p>${esc(text)}</p>
    <a href="${href}" data-affiliate="1" data-slot="${esc(placementKey)}" rel="nofollow sponsored noopener" target="_blank">${esc(p.cta)} &rarr;</a>
  </aside>`;
}

const css = `
:root{--bg:#fafafa;--card:#fff;--fg:#1a1a1a;--muted:#666;--line:#e5e5e5;--accent:#1f6feb;--soft:#f2f5fa}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.7 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
.wrap{max-width:860px;margin:0 auto;padding:40px 20px 64px}
h1{font-size:24px;font-weight:600;margin:0 0 8px}
h2{font-size:18px;font-weight:600;margin:36px 0 14px}
h3{font-size:16px;font-weight:600;margin:0 0 6px}
p{margin:0 0 10px}
a{color:var(--accent);text-decoration:none}
a:hover{text-decoration:underline}
code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:.92em;background:var(--soft);padding:1px 5px;border-radius:4px}
.meta{color:var(--muted);font-size:13px}
.bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:24px 0 18px}
input[type=search]{flex:1;min-width:200px;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--card);font:inherit;color:var(--fg)}
button{padding:8px 14px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--fg);font:inherit;cursor:pointer}
button.active{background:var(--soft);border-color:var(--accent);color:var(--accent)}
.grid{display:grid;gap:12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px 20px}
.card-top{display:flex;justify-content:space-between;gap:12px;align-items:baseline;flex-wrap:wrap}
.rank{color:var(--muted);font-size:13px;font-variant-numeric:tabular-nums;margin-right:8px}
.repo{font-weight:600;font-size:15px;word-break:break-all}
.stars{color:var(--muted);font-size:13px;white-space:nowrap}
.cn{font-weight:600;margin:8px 0 4px}
.desc{color:var(--fg);font-size:14px}
.aud{color:var(--muted);font-size:13px;margin-top:8px}
.tag{display:inline-block;font-size:12px;padding:1px 8px;border-radius:6px;background:var(--soft);color:var(--muted);margin-left:8px}
.actions{display:flex;flex-wrap:wrap;gap:14px;margin-top:12px;font-size:13px}
.actions a.primary{font-weight:600}
.ad{background:var(--soft);border:1px solid var(--line);border-radius:10px;padding:14px 16px;margin:16px 0;font-size:14px}
.ad-head{display:flex;gap:10px;align-items:center;color:var(--muted);font-size:12px;margin-bottom:6px}
.badge{background:var(--card);border:1px solid var(--line);border-radius:5px;padding:1px 7px;color:var(--muted);font-size:11px}
.ad p{margin:0 0 8px}
table{width:100%;border-collapse:collapse;font-size:14px;margin:12px 0}
th,td{text-align:left;border-bottom:1px solid var(--line);padding:9px 8px;vertical-align:top}
th{color:var(--muted);font-weight:500}
ul{padding-left:20px;margin:8px 0 14px}
li{margin:6px 0}
footer{margin-top:40px;padding-top:20px;border-top:1px solid var(--line);color:var(--muted);font-size:13px}
.nav{display:inline-block;margin-bottom:16px;font-size:14px}
.steps{list-style:none;padding:0;counter-reset:step;margin:16px 0}
.steps li{position:relative;padding:14px 16px 14px 52px;background:var(--card);border:1px solid var(--line);border-radius:10px;margin:10px 0}
.steps li::before{counter-increment:step;content:counter(step);position:absolute;left:16px;top:14px;width:24px;height:24px;border-radius:50%;background:var(--soft);color:var(--accent);font-weight:600;font-size:13px;display:flex;align-items:center;justify-content:center}
.prep{background:var(--card);border:1px solid var(--line);border-left:3px solid var(--accent);border-radius:8px;padding:12px 16px;margin:14px 0;font-size:14px}
.guide-list{display:grid;gap:8px;margin:14px 0}
.guide-list a{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:10px 14px;font-size:14px}
.guide-list a span.meta{white-space:nowrap}
.pager{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:28px 0 0;font-size:14px}
.panel{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px;margin:14px 0;font-size:14px}
[hidden]{display:none!important}
`;

const sourceScript = `
(function(){
  var params = new URLSearchParams(location.search);
  var from = params.get('from');
  if (from) { try { sessionStorage.setItem('gh_from', from); } catch(e) {} }
  var cachedFrom = (function(){ try { return sessionStorage.getItem('gh_from'); } catch(e) { return null; } })();
  var explicitFrom = Boolean(from || cachedFrom);
  var src = from || cachedFrom || '${esc(defaultSource)}';
  var sc = params.get('sharecode');
  if (sc) { try { sessionStorage.setItem('gh_sharecode', sc); } catch(e) {} }
  var sc2 = sc || (function(){ try { return sessionStorage.getItem('gh_sharecode'); } catch(e) { return null; } })();
  var eh = function(s){ return String(s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
  var host = String(location.hostname || '');
  var dbgParam = params.get('debug');
  var debugOn = dbgParam === '1' || (dbgParam !== '0' && (host === 'localhost' || host === '127.0.0.1'));
  var dbg = document.getElementById('debug-stats');
  if (dbg) dbg.hidden = !debugOn;
  function renderClickStats(){
    if (!debugOn) return;
    var box = document.getElementById('click-stats');
    if (!box) return;
    var arr = [];
    try { arr = JSON.parse(localStorage.getItem('gh_clicks') || '[]'); } catch(e) {}
    if (!arr.length) { box.innerHTML = '<p class="meta">暂无点击记录，点击任意「推广 / 广告」链接后会在此显示。</p>'; return; }
    var bySlot = {}, bySource = {};
    arr.forEach(function(x){ bySlot[x.slot] = (bySlot[x.slot] || 0) + 1; bySource[x.source] = (bySource[x.source] || 0) + 1; });
    var rows = Object.keys(bySlot).sort().map(function(k){ return '<tr><td><code>' + eh(k) + '</code></td><td>' + bySlot[k] + '</td></tr>'; }).join('');
    var srcs = Object.keys(bySource).sort().map(function(k){ return '<code>' + eh(k) + '</code> (' + bySource[k] + ')'; }).join('、');
    box.innerHTML = '<table><thead><tr><th>推广位</th><th>点击次数</th></tr></thead><tbody>' + rows + '</tbody></table><p class="meta">来源分布：' + srcs + ' · 共 ' + arr.length + ' 次 · 仅当前浏览器记录</p>';
  }
  function trackClick(v, slot){
    try {
      var arr = JSON.parse(localStorage.getItem('gh_clicks') || '[]');
      arr.push({ slot: slot, source: src, page: location.pathname, host: v.host, time: new Date().toISOString() });
      localStorage.setItem('gh_clicks', JSON.stringify(arr.slice(-200)));
    } catch(e) {}
    renderClickStats();
    var send = function(){
      var sdk = window.WorkBuddyAnalytics;
      if (sdk && typeof sdk.track === 'function') {
        sdk.track('affiliate_click', {
          tags: { slot: slot, source: src, page: location.pathname },
          properties: { utm_content: slot, utm_source: src, target_host: v.host }
        });
        return true;
      }
      return false;
    };
    if (!send()) {
      var tries = 0;
      var timer = setInterval(function(){ if (send() || ++tries >= 10) clearInterval(timer); }, 500);
    }
  }
  document.addEventListener('click', function(e){
    if (e.target.closest('#clear-clicks')) {
      try { localStorage.removeItem('gh_clicks'); } catch(err) {}
      renderClickStats();
      return;
    }
    var a = e.target.closest('a[data-affiliate]');
    if (!a) return;
    var v; try { v = new URL(a.href); } catch(err) { return; }
    trackClick(v, a.getAttribute('data-slot') || '');
  }, true);
  document.addEventListener('mousedown', function(e){
    var a = e.target.closest('a[href]');
    if (!a) return;
    var h = a.getAttribute('href') || '';
    if (sc2 && /\\.html($|\\?)/.test(h) && !/^(https?:|\\/\\/|#|mailto:)/i.test(h) && h.indexOf('sharecode=') === -1) {
      try {
        var u = new URL(h, location.href);
        u.searchParams.set('sharecode', sc2);
        a.setAttribute('href', u.pathname + u.search + u.hash);
      } catch(err) {}
    }
    if (!a.hasAttribute('data-affiliate')) return;
    var v; try { v = new URL(a.href); } catch(err) { return; }
    if (explicitFrom || !v.searchParams.has('${esc(links.utm?.param || 'utm_source')}')) v.searchParams.set('${esc(links.utm?.param || 'utm_source')}', src);
    a.href = v.toString();
  }, true);
  renderClickStats();
})();
`;

const totalStars = data.repos.reduce((sum, r) => sum + r.stars, 0);

function renderCard(r, g) {
  const catLabel = r.category === 'tool' ? '软件工具' : '学习 / 清单';
  const inlineAd = r.deploy_hint ? adBox('deploy_card', '想在本机或服务器上把这类项目跑起来？可参考新手服务器配置。') : '';
  return `<article class="card" data-cat="${esc(r.category)}" data-guide="${esc(g ? g.file : '')}">
    <div class="card-top">
      <div><span class="rank">#${r.rank}</span><a class="repo" href="${esc(r.url)}" rel="noopener" target="_blank">${esc(r.name)}</a><span class="tag">${catLabel}</span></div>
      <span class="stars">★ ${wan(r.stars)} · ${esc(r.language)}</span>
    </div>
    <p class="cn">${esc(r.cn_title)}</p>
    <p class="desc">${esc(r.cn_desc)}</p>
    <p class="aud">适合：${esc(r.audience)}</p>
    <div class="actions">
      ${g ? `<a class="primary" href="${esc(g.file)}">中文上手 3 步 &rarr;</a>` : ''}
      <a href="${esc(r.url)}" rel="noopener" target="_blank">GitHub 原仓库 &nearr;</a>
    </div>
    ${inlineAd}
  </article>`;
}

function page(title, description, body, schema, extraScript = '', canonicalPath = '/') {
  const canonical = hasSiteUrl ? `<link rel="canonical" href="${esc(siteUrl + canonicalPath)}">` : '';
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<script async src="https://cdn.jsdelivr.net/npm/@tencent-ai/workbuddy-analytics@latest/lib/analytics.global.js"></script>
${canonical}
<script type="application/ld+json">${schema}</script>
<style>${css}</style>
</head>
<body><main class="wrap">${body}</main>
<script>${extraScript}</script>
<script>${sourceScript}</script>
</body>
</html>`;
}

const disclosure = activeProviders.length
  ? '<p>标注「推广 / 广告」的链接为联盟推广链接，点击后购买本站可获得佣金，不影响你的购买价格。</p>'
  : '';

const listSchema = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'GitHub 星标榜前十开源项目中文索引',
  itemListElement: data.repos.map((r) => ({
    '@type': 'ListItem',
    position: r.rank,
    name: r.name,
    url: r.url
  }))
});

const faqSchema = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: [
    ['只做静态网站要买服务器吗？', '不需要。静态页面托管在 Cloudflare Pages 或 GitHub Pages 上免费，只有需要常驻后台进程、数据库或自定义服务端逻辑时才需要云服务器。'],
    ['国内访问选哪家？', '面向国内读者，优先选境内节点、可正常备案的厂商；面向海外用户再考虑境外节点。不同厂商的活动与规则以官网实时页面为准。'],
    ['推广链接会影响我的价格吗？', '不会。佣金由厂商从推广预算中支付，你按官网同价购买。']
  ].map(([q, a]) => ({
    '@type': 'Question',
    name: q,
    acceptedAnswer: { '@type': 'Answer', text: a }
  }))
});

const indexScript = `
const q = document.getElementById('q');
const cards = [...document.querySelectorAll('.card')];
let cat = 'all';
function apply(){
  const key = q.value.trim().toLowerCase();
  cards.forEach(c => {
    const okCat = cat === 'all' || c.dataset.cat === cat;
    const okQ = !key || c.textContent.toLowerCase().includes(key);
    c.hidden = !(okCat && okQ);
  });
}
q.addEventListener('input', apply);
document.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => {
  cat = b.dataset.filter;
  document.querySelectorAll('[data-filter]').forEach(x => x.classList.toggle('active', x === b));
  apply();
}));
`;

const changesHtml = history.length
  ? history.slice(-3).reverse().map((entry) => {
      const items = entry.changes.map((c) => {
        const sign = c.delta > 0 ? '+' : '';
        return `<li><code>${esc(c.name)}</code> ${c.old.toLocaleString('en-US')} → ${c.now.toLocaleString('en-US')} (${sign}${c.delta.toLocaleString('en-US')})</li>`;
      }).join('\n');
      return `<h3>${esc(entry.date)} 快照变动</h3><ul>${items}</ul>`;
    }).join('\n')
  : `<p class="meta">暂无变动记录；站点每日与 Github-Ranking 榜单核对，当前快照 ${esc(data.snapshot)}。</p>`;

const indexBody = `
<h1>GitHub 星标榜前十 · 中文索引</h1>
<p class="meta">数据快照 ${esc(data.snapshot)} · 来源 <a href="https://github.com/EvanLi/Github-Ranking/blob/master/Top100/Top-100-stars.md" rel="noopener" target="_blank">Github-Ranking</a> 与 Repocharts · 合计 ${wan(totalStars)} 星</p>
<div class="bar">
  <input id="q" type="search" placeholder="搜索项目名、用途或适合人群…" aria-label="搜索项目">
  <button class="active" data-filter="all">全部</button>
  <button data-filter="learn">学习 / 清单</button>
  <button data-filter="tool">软件工具</button>
</div>
<div class="grid">${data.repos.map((r) => renderCard(r, guideByRank.get(r.rank))).join('\n')}</div>
<h2>榜单变动摘要</h2>
${changesHtml}
<h2>中文上手指南（10 篇）</h2>
<p>每张卡片都能点开对应的「中文上手 3 步」，包含准备条件、操作步骤与常见坑；看完再决定要不要去读英文原仓库。</p>
<div class="guide-list">${guides.map((g) => `<a href="${esc(g.file)}"><strong>#${g.repo.rank} ${esc(g.repo.cn_title)}</strong><span class="meta">${esc(g.time)}</span></a>`).join('\n')}</div>
${rankGroups.filter((g) => itemsInGroup(g).length).map((g) => `<p><a href="${g.file}">继续看星标 ${g.label} · 中文索引（${itemsInGroup(g).length} 个项目与上手指南） &rarr;</a></p>`).join('\n')}
<h2>新手上手：先搞清楚要买什么</h2>
<p>前十中有 8 个是学习资料与清单，不需要任何服务器；只有动手复刻项目或部署 OpenClaw 这类工具时才需要一台主机。下面这份指南按场景给出配置建议。</p>
<p><a href="guide.html">阅读《新手第一次买云服务器：配置怎么选不踩坑》 &rarr;</a></p>
${adBox('book_box', '需要入门书或开发设备？以下是相关技术图书入口。')}
<section id="debug-stats" hidden>
<h2>推广位点击统计（调试）</h2>
<p class="meta">点击「推广 / 广告」链接时自动上报 <code>affiliate_click</code> 事件，全站汇总见应用后台统计；下表仅统计当前浏览器的测试点击。</p>
<div id="click-stats" class="panel"><p class="meta">暂无点击记录，点击任意「推广 / 广告」链接后会在此显示。</p></div>
<p><button id="clear-clicks" type="button">清空本机记录</button></p>
</section>
<footer>
  <p>Star 反映关注度，不等于代码质量或工程难度；榜单收录 Top 30，其中 Linux、React 等软件项目位于第 21 名之后。</p>
  ${disclosure}
  <p>所有第三方仓库版权归原作者所有，遵循各自开源协议。</p>
</footer>
`;

const guideBody = `
<a class="nav" href="index.html">&larr; 返回星标榜索引</a>
<h1>新手第一次买云服务器：配置怎么选不踩坑</h1>
<p class="meta">面向跟着 GitHub 教程动手的读者 · 更新于 ${esc(data.snapshot)}</p>
<p>学 <code>build-your-own-x</code>、部署 OpenClaw、搭一个自用小工具，通常不需要高配机器。按用途对照下面的表选就够。</p>
<h2>按场景选配置</h2>
<table>
  <thead><tr><th>用途</th><th>建议配置</th><th>说明</th></tr></thead>
  <tbody>
    <tr><td>练手 Linux、复刻 Redis / Git</td><td>2 核 2G，系统盘 40G</td><td>本地虚拟机也够，买服务器主要为熟悉真实环境</td></tr>
    <tr><td>常驻运行 OpenClaw 等 AI 助手</td><td>2 核 4G 起</td><td>Node 运行时与长期进程更占内存，优先看内存</td></tr>
    <tr><td>个人博客、静态索引站</td><td>不必买服务器</td><td>Cloudflare Pages / GitHub Pages 免费托管即可</td></tr>
    <tr><td>小团队工具、轻量数据库</td><td>2 核 4G，带宽 3–5M</td><td>关注备份与续费价，别只看首年活动价</td></tr>
  </tbody>
</table>
<h2>三条避坑</h2>
<ul>
  <li><strong>先试用再付钱</strong>：大部分云厂商提供新客免费试用或低价首购，先跑一遍实际业务再看监控决定配置。</li>
  <li><strong>别盲目堆高配</strong>：CPU 与内存按实际占用升配，个人项目 90% 的时间资源是闲置的。</li>
  <li><strong>看清续费价与关联期</strong>：首年折扣不等于次年价格；通过推广链接注册后需在关联有效期内下单才计入返佣。</li>
</ul>
${adBox('guide_page', '准备动手配置环境？可从下面进入新手常见云服务器方案（推广链接）。')}
<h2>常见问题</h2>
<h3>只做静态网站要买服务器吗？</h3>
<p>不需要。静态页面托管在 Cloudflare Pages 或 GitHub Pages 上免费，只有需要常驻后台进程、数据库或自定义服务端逻辑时才需要云服务器。</p>
<h3>国内访问选哪家？</h3>
<p>面向国内读者，优先选境内节点、可正常备案的厂商；面向海外用户再考虑境外节点。不同厂商的活动与规则以官网实时页面为准。</p>
<h3>推广链接会影响我的价格吗？</h3>
<p>不会。佣金由厂商从推广预算中支付，你按官网同价购买。</p>
<footer>
  <p>本站配置建议为通用参考，具体价格、活动与产品规则以云厂商官网为准。</p>
  ${disclosure}
</footer>
`;

function renderGuidePage(g) {
  const r = g.repo;
  const grp = groupForRank(r.rank);
  const siblings = grp ? guidesInGroup(grp) : guides;
  const backHref = grp ? grp.file : 'index.html';
  const backLabel = grp ? `返回星标 ${grp.label} 索引` : '返回星标榜前十索引';
  const idx = siblings.indexOf(g);
  const prev = siblings[idx - 1];
  const next = siblings[idx + 1];
  const schema = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: g.title,
    description: g.lead,
    step: g.steps.map((s, i) => ({
      '@type': 'HowToStep',
      position: i + 1,
      name: s.title,
      text: s.body
    })),
    about: { '@type': 'SoftwareSourceCode', name: r.name, url: r.url }
  });
  const body = `
<a class="nav" href="${esc(backHref)}">&larr; ${esc(backLabel)}</a>
<h1>${esc(g.title)}</h1>
<p class="meta">对应项目 #${r.rank} <a href="${esc(r.url)}" rel="noopener" target="_blank">${esc(r.name)}</a> · ★ ${wan(r.stars)} · 预计耗时：${esc(g.time)} · 更新于 ${esc(data.snapshot)}</p>
<p>${esc(g.lead)}</p>
<div class="prep"><strong>开始之前</strong>：${esc(g.prep)}</div>
<h2>上手 3 步</h2>
<ol class="steps">${g.steps.map((s) => `<li><h3>${esc(s.title)}</h3><p>${esc(s.body)}</p></li>`).join('\n')}</ol>
<h2>常见坑</h2>
<ul>${g.pitfalls.map((p) => `<li>${esc(p)}</li>`).join('\n')}</ul>
${adBox('resource_related', '动手练习时需要存放素材或部署静态页面？可了解常见对象存储方案。')}
<h2>下一步</h2>
<p><a href="guide.html">读完想自己部署环境？看《新手第一次买云服务器：配置怎么选不踩坑》 &rarr;</a></p>
<nav class="pager">
  <span>${prev ? `<a href="${esc(prev.file)}">&larr; 上一篇：${esc(prev.repo.cn_title)}</a>` : ''}</span>
  <span>${next ? `<a href="${esc(next.file)}">下一篇：${esc(next.repo.cn_title)} &rarr;</a>` : ''}</span>
</nav>
<footer>
  <p>步骤为通用上手指引，具体安装与配置项以项目当前官方文档为准；所有第三方仓库版权归原作者所有。</p>
  ${disclosure}
</footer>
`;
  return page(g.title, g.lead, body, schema, '', '/' + g.file);
}

function renderMorePage(grp, idx) {
  const items = itemsInGroup(grp);
  const gs = guidesInGroup(grp);
  const prev = idx > 0 ? rankGroups[idx - 1] : null;
  const next = rankGroups[idx + 1];
  const schema = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `GitHub 星标 ${grp.label} 中文索引`,
    itemListElement: items.map((m) => ({
      '@type': 'ListItem',
      position: m.rank,
      name: m.name,
      url: m.url
    }))
  });
  const body = `
<a class="nav" href="${prev ? prev.file : 'index.html'}">&larr; ${prev ? `返回星标 ${prev.label} 索引` : '返回星标榜前十索引'}</a>
<h1>GitHub 星标 ${grp.label} · 中文索引</h1>
<p class="meta">数据快照 ${esc(more.snapshot || data.snapshot)} · 来源 <a href="https://github.com/EvanLi/Github-Ranking/blob/master/Top100/Top-100-stars.md" rel="noopener" target="_blank">Github-Ranking</a> · 收录 ${items.length} 项</p>
<div class="bar">
  <input id="q" type="search" placeholder="搜索项目名、用途或适合人群…" aria-label="搜索项目">
  <button class="active" data-filter="all">全部</button>
  <button data-filter="learn">学习 / 清单</button>
  <button data-filter="tool">软件工具</button>
</div>
<div class="grid">${items.map((m) => renderCard(m, moreGuideBySlug.get(m.slug))).join('\n')}</div>
<h2>中文上手指南（${gs.length} 篇）</h2>
<div class="guide-list">${gs.map((g) => `<a href="${esc(g.file)}"><strong>#${g.repo.rank} ${esc(g.repo.cn_title)}</strong><span class="meta">${esc(g.time)}</span></a>`).join('\n')}</div>
<p>${next && itemsInGroup(next).length ? `<a href="${next.file}">继续看星标 ${next.label} · 中文索引（${itemsInGroup(next).length} 个项目与上手指南） &rarr;</a>` : `<a href="index.html">返回星标榜前十索引 &rarr;</a>`}</p>
<footer>
  <p>本页为星标 ${grp.label} 区间的中文精选；Star 反映关注度，不等于代码质量或工程难度。</p>
  ${disclosure}
  <p>所有第三方仓库版权归原作者所有，遵循各自开源协议。</p>
</footer>
`;
  return page(`GitHub 星标 ${grp.label} · 中文索引`, `GitHub 累计 Star 排行 ${grp.label} 名开源项目的中文解读、用途说明与新手上手指南。`, body, schema, indexScript, '/' + grp.file);
}

fs.mkdirSync(dist, { recursive: true });

// Copy static files from public/ (e.g. search-console verification HTML) into dist.
const publicDir = path.join(root, 'public');
let publicFiles = 0;
function copyPublic(src, dst) {
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (ent.name.startsWith('.')) continue;
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) {
      fs.mkdirSync(d, { recursive: true });
      copyPublic(s, d);
    } else if (ent.isFile()) {
      fs.copyFileSync(s, d);
      publicFiles++;
    }
  }
}
if (fs.existsSync(publicDir)) copyPublic(publicDir, dist);

fs.writeFileSync(path.join(dist, 'index.html'), page(
  'GitHub 星标榜前十 · 中文索引',
  'GitHub 累计 Star 排行前十开源项目的中文解读、用途说明与新手上手指南。',
  indexBody, listSchema, indexScript
), 'utf8');
fs.writeFileSync(path.join(dist, 'guide.html'), page(
  '新手第一次买云服务器：配置怎么选不踩坑',
  '按练手、部署 AI 助手、个人站点等场景给出云服务器配置建议与避坑要点。',
  guideBody, faqSchema, '', '/guide.html'
), 'utf8');
const activeGroups = rankGroups.filter((g) => itemsInGroup(g).length);
activeGroups.forEach((g, i) => fs.writeFileSync(path.join(dist, g.file), renderMorePage(g, i), 'utf8'));
for (const g of allGuides) {
  fs.writeFileSync(path.join(dist, g.file), renderGuidePage(g), 'utf8');
}
fs.writeFileSync(path.join(dist, 'slot-map.json'), JSON.stringify({
  generated: new Date().toISOString().slice(0, 10),
  utm_param: links.utm?.param || 'utm_source',
  slots: slotMap(links, allGuideFiles)
}, null, 2), 'utf8');

const urls = ['/', '/guide.html', ...activeGroups.map((g) => '/' + g.file), ...allGuideFiles.map((f) => '/' + f)];
if (hasSiteUrl) {
  fs.writeFileSync(path.join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(siteUrl + u)}</loc></url>`).join('\n')}
</urlset>
`, 'utf8');
  fs.writeFileSync(path.join(dist, 'robots.txt'), `User-agent: *
Allow: /
Sitemap: ${esc(siteUrl)}/sitemap.xml
`, 'utf8');
} else {
  for (const f of ['sitemap.xml', 'robots.txt']) {
    const p = path.join(dist, f);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
}

console.log('Built dist/index.html, dist/guide.html' + (activeGroups.length ? ', ' + activeGroups.map((g) => g.file).join(', ') : '') + ', dist/guide-*.html (' + allGuides.length + '), dist/slot-map.json');
console.log('Repos:', data.repos.length + (more.items || []).length, '| Guides:', allGuides.length, '| Total stars:', totalStars);
console.log('CPS pipeline:', activeProviders.length ? 'LIVE (' + activeProviders.join(', ') + ')' : 'READY / dry-run (0 active)');
console.log('SEO files:', hasSiteUrl ? `sitemap.xml (${urls.length} urls) + robots.txt` : 'set links.json site_url to enable sitemap/robots');
console.log('Static files:', publicFiles ? `public/ -> dist (${publicFiles} files)` : 'public/ (empty)');
