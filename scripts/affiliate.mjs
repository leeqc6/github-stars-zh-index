const PLACEHOLDER = /REPLACE-WITH|YOUR-AFFILIATE|example\.com/i;

export function resolveProvider(links, placementKey) {
  const id = links.placements?.[placementKey];
  const p = links.providers?.[id];
  if (!p || !p.enabled) return null;
  const override = links.slot_urls?.[placementKey];
  const url = typeof override === 'string' && override.trim() ? override : p.url;
  if (typeof url !== 'string' || !/^https:\/\//.test(url) || PLACEHOLDER.test(url)) return null;
  return { id, ...p, url };
}

export function withUtm(url, source, utm, content = '') {
  try {
    const u = new URL(url);
    const param = utm?.param || 'utm_source';
    if (source && !u.searchParams.has(param)) {
      u.searchParams.set(param, source);
    }
    if (utm?.medium && !u.searchParams.has('utm_medium')) {
      u.searchParams.set('utm_medium', utm.medium);
    }
    if (content && !u.searchParams.has('utm_content')) {
      u.searchParams.set('utm_content', content);
    }
    return u.toString();
  } catch {
    return url;
  }
}

export function slotMap(links, guidePages = []) {
  return Object.entries(links.placements || {}).map(([slot, providerId]) => ({
    slot,
    provider: providerId,
    vendor: links.providers?.[providerId]?.vendor || '',
    enabled: Boolean(resolveProvider(links, slot)),
    url_source: links.slot_urls?.[slot] ? 'slot_urls' : 'provider',
    pages: slot === 'guide_page'
      ? ['guide.html']
      : slot === 'resource_related'
        ? [...guidePages]
        : ['index.html']
  }));
}

export function validate(links) {
  const issues = [];
  for (const [id, p] of Object.entries(links.providers || {})) {
    if (!p.enabled) continue;
    if (!p.url || PLACEHOLDER.test(p.url) || !/^https:\/\//.test(p.url)) {
      issues.push(`${id}: enabled=true 但 url 未填写有效的专属推广链接`);
    }
  }
  for (const [slot, id] of Object.entries(links.placements || {})) {
    if (!links.providers?.[id]) issues.push(`${slot}: 指向不存在的 provider ${id}`);
  }
  for (const [slot, u] of Object.entries(links.slot_urls || {})) {
    if (u && (PLACEHOLDER.test(u) || !/^https:\/\//.test(u))) {
      issues.push(`slot_urls.${slot}: 不是有效的 https 专属链接`);
    }
  }
  return issues;
}
