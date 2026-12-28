/**
 * 刷新 repos.json 中的 Star 数与快照日期。
 *
 * 用法：
 *   node scripts/refresh-data.mjs                 # 默认 dry-run，只打印差异，不写文件
 *   node scripts/refresh-data.mjs --apply          # 仅更新已有项目的 stars 与 snapshot
 *   node scripts/refresh-data.mjs --source <url|file>  # 覆盖数据源（便于离线测试或换镜像）
 *
 * 设计约束：
 *   - 不自动调整 rank、不自动新增/删除项目、不改动任何中文文案；
 *   - 解析异常或条目不足时直接报错退出，避免把坏数据写进站点。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataFile = path.join(root, 'data', 'repos.json');
const defaultSource = 'https://raw.githubusercontent.com/EvanLi/Github-Ranking/master/Top100/Top-100-stars.md';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const sourceIndex = args.indexOf('--source');
const source = sourceIndex >= 0 ? args[sourceIndex + 1] : defaultSource;
if (!source || (sourceIndex >= 0 && source.startsWith('--'))) {
  console.error('请为 --source 指定 URL 或本地文件路径');
  process.exit(1);
}

async function loadSource(src) {
  if (/^https?:\/\//i.test(src)) {
    const res = await fetch(src, { headers: { 'user-agent': 'gh-index-site/1.0' } });
    if (!res.ok) throw new Error(`数据源返回 HTTP ${res.status}`);
    return res.text();
  }
  return fs.readFileSync(path.resolve(src), 'utf8');
}

/** 解析 Github-Ranking 的 Top-100-stars.md 表格 */
export function parseRanking(md) {
  const rows = [];
  for (const line of md.split(/\r?\n/)) {
    if (!line.trim().startsWith('|')) continue;
    const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    if (cells.length < 4) continue;
    const rank = Number(cells[0]);
    const link = cells[1].match(/\[[^\]]+\]\((https:\/\/github\.com\/([^/\s]+)\/([^/\s)]+))\)/);
    const stars = Number(cells[2].replace(/,/g, ''));
    if (!Number.isInteger(rank) || rank < 1 || !link || !Number.isInteger(stars) || stars < 0) continue;
    rows.push({ rank, name: `${link[2]}/${link[3]}`, stars });
  }
  if (rows.length < 10) throw new Error(`只解析到 ${rows.length} 条有效记录，疑似数据源格式变化，已中止`);
  return rows;
}

const md = await loadSource(source);
const rows = parseRanking(md);
const byName = new Map(rows.map((r) => [r.name.toLowerCase(), r]));
const data = JSON.parse(fs.readFileSync(dataFile, 'utf8'));

const changed = [];
const missing = [];
for (const repo of data.repos) {
  const hit = byName.get(repo.name.toLowerCase());
  if (!hit) {
    missing.push(repo.name);
    continue;
  }
  const delta = hit.stars - repo.stars;
  if (delta !== 0) changed.push({ name: repo.name, old: repo.stars, now: hit.stars, delta });
}

const top10 = rows.filter((r) => r.rank <= 10).map((r) => r.name);
const localNames = new Set(data.repos.map((r) => r.name.toLowerCase()));
const newcomers = top10.filter((n) => !localNames.has(n.toLowerCase()));

console.log(`数据源: ${source}`);
console.log(`解析记录: ${rows.length} 条 | 本地项目: ${data.repos.length} 个`);
console.log('--- Star 变化 ---');
if (changed.length) {
  for (const c of changed) {
    const sign = c.delta > 0 ? '+' : '';
    console.log(`  ${c.name}: ${c.old} -> ${c.now} (${sign}${c.delta})`);
  }
} else {
  console.log('  无变化');
}
if (missing.length) console.log('榜单未找到（已掉出 Top100 或改名）:', missing.join(', '));
if (newcomers.length) console.log('新进 Top10（需人工确认后再补充中文解读）:', newcomers.join(', '));

if (!apply) {
  console.log('--- dry-run：未写入任何文件，加 --apply 才更新 ---');
  process.exit(0);
}

const today = new Date().toISOString().slice(0, 10);
data.snapshot = today;
for (const c of changed) {
  const item = data.repos.find((r) => r.name === c.name);
  if (item) item.stars = c.now;
}
fs.writeFileSync(dataFile, JSON.stringify(data, null, 2) + '\n', 'utf8');
console.log(`--- 已更新 data/repos.json：${changed.length} 项星标，snapshot=${today} ---`);

if (changed.length) {
  const historyFile = path.join(root, 'data', 'history.json');
  let history = { entries: [] };
  if (fs.existsSync(historyFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(historyFile, 'utf8'));
      if (Array.isArray(parsed.entries)) history = parsed;
    } catch (err) {
      console.warn('history.json 解析失败，将重新生成');
    }
  }
  const entry = {
    date: today,
    changes: changed.map((c) => ({ name: c.name, old: c.old, now: c.now, delta: c.delta }))
  };
  if (history.entries.length && history.entries[history.entries.length - 1].date === today) {
    history.entries[history.entries.length - 1] = entry;
  } else {
    history.entries.push(entry);
  }
  history.entries = history.entries.slice(-12);
  fs.writeFileSync(historyFile, JSON.stringify(history, null, 2) + '\n', 'utf8');
  console.log(`已记录变动摘要：data/history.json（${history.entries.length} 条）`);
}
console.log('下一步：node scripts/build.mjs 重建页面，再同步上线');
