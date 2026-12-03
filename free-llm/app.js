'use strict';

/*
 * /free-llm/ の一覧・フィルタ・詳細パネル。
 * 外部ライブラリは使わない。データ由来の文字列は必ず textContent で挿入する。
 */

const DATA_URL = 'data.json';

const PROTOCOLS = {
  'openai-chat': 'OpenAI Chat Completions 互換（/v1/chat/completions）',
  'openai-responses': 'OpenAI Responses API（/v1/responses）',
  'anthropic-messages': 'Anthropic Messages 互換（/v1/messages）',
  'gemini-native': 'Google Gemini ネイティブ（generateContent）',
};

const FREE_TYPES = {
  ongoing: { label: 'ongoing / 恒久', tone: 'ongoing' },
  trial: { label: 'trial / 初回クレジット', tone: 'trial' },
  promo: { label: 'promo / 期間限定', tone: 'promo' },
  beta: { label: 'beta / 試験提供', tone: 'beta' },
};

const COMMERCIAL = {
  yes: { label: '可 / Yes', tone: 'good' },
  conditional: { label: '条件付 / Conditional', tone: 'warn' },
  no: { label: '不可 / No', tone: 'bad' },
  'eval-only': { label: '評価のみ / Eval only', tone: 'bad' },
  unknown: { label: '不明 / Unknown', tone: 'muted' },
};

const STATUS = {
  verified: { label: 'verified / 検証済み', tone: 'good' },
  reported: { label: 'reported / 未検証', tone: 'muted' },
};

const SUPPORT = {
  direct: { label: '✅ direct', full: '直接接続 / Direct', tone: 'direct' },
  proxy: { label: '🔁 proxy', full: '変換プロキシ経由 / Via proxy', tone: 'proxy' },
};

const EXTERNAL_CLIENT = {
  yes: { label: 'OK / Yes', tone: 'good' },
  'listed-only': { label: '明記ツールのみ / Listed tools only', tone: 'warn' },
  'official-only': { label: '公式のみ / Official only', tone: 'muted' },
  unknown: { label: '未確認 / Unknown', tone: 'muted' },
};

const PROXY_POLICY = {
  yes: { label: 'OK / Yes', tone: 'good' },
  no: { label: '不可 / No', tone: 'bad' },
  unknown: { label: '未確認 / Unknown', tone: 'muted' },
};

const AUTOMATION_POLICY = {
  true: { label: 'OK / Yes', tone: 'good' },
  false: { label: '不可 / No', tone: 'bad' },
  unknown: { label: '未確認 / Unknown', tone: 'muted' },
};

const SENSITIVE_DATA = {
  allowed: { label: '投入可 / Allowed', tone: 'good' },
  discouraged: { label: '非推奨 / Discouraged', tone: 'warn' },
  prohibited: { label: '禁止 / Prohibited', tone: 'bad' },
  unknown: { label: '未確認 / Unknown', tone: 'muted' },
};

const TOOL_MODES = {
  'any-tool': '任意ツール / Any tool',
  'listed-only': '明記ツールのみ / Listed tools only',
  'official-only': '公式のみ / Official only',
  unknown: '未確認 / Unknown',
};

const UNKNOWN = { label: '未確認 / Unknown', tone: 'muted' };

// 同じ接続条件のハーネスを束ねる（ユーザー選択の単位）
const HARNESS_GROUPS = [
  {
    id: 't3code-opencode',
    label: 'ハーネスから呼ぶ（T3 Code / OpenCode）',
    note: 'opencode.json に追加して使う',
    members: ['t3code', 'opencode'],
    representative: 't3code',
  },
  {
    id: 'openai-compatible',
    label: 'APIで直接呼ぶ（OpenAI互換ツール）',
    note: 'Base URL + APIキーを設定できるツール向け',
    members: ['cursor', 'cline', 'roo-code', 'continue', 'zed', 'void', 'windsurf', 'aider', 'goose', 'openhands', 'crush', 'qwen-code', 'codex-cli', 'copilot-vscode', 'pi'],
    representative: 'aider',
  },
  {
    id: 'claude-code',
    label: 'APIで呼ぶ（Claude Code / Anthropic互換）',
    note: 'Anthropic互換が必要（OpenAI互換のみは 🔁 変換経由）',
    members: ['claude-code'],
    representative: 'claude-code',
  },
];

const DEFAULTS = {
  harnessGroupId: 't3code-opencode',
  purpose: 'personal',
  external: true,
  proxy: false,
  automation: true,
  includeUnknown: false,
  card: true,
  phone: true,
  noTraining: false,
  ongoingOnly: true,
  coding: false,
  query: '',
};

const state = {
  data: null,
  providersById: new Map(),
  harnessesById: new Map(),
  groupsById: new Map(HARNESS_GROUPS.map((g) => [g.id, g])),
  harnessGroupId: DEFAULTS.harnessGroupId,
  purpose: DEFAULTS.purpose,
  external: DEFAULTS.external,
  proxy: DEFAULTS.proxy,
  automation: DEFAULTS.automation,
  includeUnknown: DEFAULTS.includeUnknown,
  card: DEFAULTS.card,
  phone: DEFAULTS.phone,
  noTraining: DEFAULTS.noTraining,
  ongoingOnly: DEFAULTS.ongoingOnly,
  coding: DEFAULTS.coding,
  query: DEFAULTS.query,
  filtered: [],
  lastFocus: null,
};

const els = {};

/* ── 小さな DOM ヘルパー ── */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function badge(kind, text) {
  return el('span', `llm-badge llm-badge--${kind}`, text);
}

function safeUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') return '';
  try {
    const url = new URL(value, window.location.href);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
  } catch {
    /* 不正な URL は無視 */
  }
  return '';
}

function externalLink(href, text, className) {
  const url = safeUrl(href);
  if (!url) return el('span', 'llm-link-missing', text || 'リンクなし / No link');
  const a = el('a', className || 'llm-text-link', text || url);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

function hostLabel(href) {
  const url = safeUrl(href);
  if (!url) return '';
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  try {
    return new Intl.DateTimeFormat('ja-JP', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'Asia/Tokyo',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function getProviderTerms(provider) {
  return provider && provider.terms && typeof provider.terms === 'object'
    ? provider.terms
    : {};
}

function getClaims(provider) {
  const terms = getProviderTerms(provider);
  return Array.isArray(terms.claims)
    ? terms.claims.filter((claim) => claim && typeof claim === 'object')
    : [];
}

function hasEvidence(claims, field) {
  return claims.some((claim) => claim.field === field && safeUrl(claim.url));
}

// access.* は claims に根拠 URL がある項目だけを「確認済み」として扱う。
// 根拠が無い場合は undefined（＝未確認）を返し、推測で yes にしない。
function getAccess(provider) {
  const terms = getProviderTerms(provider);
  const access =
    terms.access && typeof terms.access === 'object' ? terms.access : {};
  const claims = getClaims(provider);
  const read = (field) =>
    hasEvidence(claims, `access.${field}`) ? access[field] : undefined;

  return {
    apiAllowed: read('apiAllowed'),
    externalClient: read('externalClient'),
    proxyAllowed: read('proxyAllowed'),
    resaleAllowed: read('resaleAllowed'),
    automationAllowed: read('automationAllowed'),
    sensitiveData: read('sensitiveData'),
  };
}

function isUnknown(value) {
  return value === undefined || value === null || value === 'unknown';
}

function isBoolUnknown(value) {
  return typeof value !== 'boolean';
}

function policyBadge(map, value) {
  const key = typeof value === 'boolean' ? String(value) : value;
  const item = map[key] || UNKNOWN;
  return badge(item.tone, item.label);
}

function accessSummaryBadges(provider) {
  const access = getAccess(provider);

  const externalMap = {
    yes: { label: '外部OK', tone: 'good' },
    'listed-only': { label: '明記ツールのみ', tone: 'warn' },
    'official-only': { label: '公式のみ', tone: 'muted' },
  };
  const proxyMap = {
    yes: { label: 'プロキシOK', tone: 'good' },
    no: { label: 'プロキシ不可', tone: 'muted' },
  };

  const external = externalMap[access.externalClient] || {
    label: '外部未確認',
    tone: 'muted',
  };
  const proxy = proxyMap[access.proxyAllowed] || {
    label: 'プロキシ未確認',
    tone: 'muted',
  };

  return [badge(external.tone, external.label), badge(proxy.tone, proxy.label)];
}

function boolOrUnknown(value, trueLabel, falseLabel) {
  if (typeof value !== 'boolean') return badge('muted', UNKNOWN.label);
  return el('span', null, value ? trueLabel : falseLabel);
}

function accessMethodBadge(value) {
  if (isBoolUnknown(value)) return badge('muted', UNKNOWN.label);
  return value
    ? badge('good', 'API')
    : badge('warn', '公式ツールのみ / Official tools only');
}

function resaleBadge(value) {
  if (isBoolUnknown(value)) return badge('muted', UNKNOWN.label);
  return value
    ? badge('warn', '可 / Yes')
    : badge('muted', '不可 / No');
}

function buildCardPhoneValue(row) {
  const wrap = el('span', 'llm-inline-values');
  const items = [
    ['カード', row.cardRequired],
    ['電話', row.phoneRequired],
  ];

  items.forEach(([label, value], index) => {
    if (index > 0) wrap.append(el('span', 'llm-sep', ' ／ '));
    wrap.append(el('span', null, `${label}: `));
    if (typeof value === 'boolean') {
      wrap.append(el('span', null, value ? '必要 / Required' : '不要 / Not required'));
    } else {
      wrap.append(badge('muted', UNKNOWN.label));
    }
  });

  return wrap;
}

function buildToolPolicyValue(policy) {
  const wrap = el('div');
  const mode = el('p');
  mode.append(el('strong', null, TOOL_MODES[policy.mode] || TOOL_MODES.unknown));
  wrap.append(mode);

  if (Array.isArray(policy.allowedTools) && policy.allowedTools.length) {
    const chips = el('div', 'llm-model-chips');
    for (const tool of policy.allowedTools) {
      if (typeof tool === 'string' && tool) chips.append(el('span', 'llm-model-chip', tool));
    }
    if (chips.childElementCount) wrap.append(chips);
  }

  if (typeof policy.notes === 'string' && policy.notes) {
    wrap.append(el('p', 'llm-inline-note', policy.notes));
  }

  return wrap;
}

function formatClaimValue(value) {
  if (value === undefined || value === null) return '—';
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return '[object]';
    }
  }
  return String(value);
}

function buildEvidenceSection(provider) {
  const claims = getClaims(provider);
  const section = el('section', 'llm-detail-section');
  const details = el('details', 'llm-evidence');
  const summary = el(
    'summary',
    null,
    `根拠 / Evidence（${claims.length} 件 / ${claims.length}）`
  );
  details.append(summary);

  if (!claims.length) {
    details.append(
      el('p', 'llm-inline-note', '根拠（claims）は未登録です。 / No evidence claims recorded.')
    );
  } else {
    const list = el('ul', 'llm-claims');
    for (const claim of claims) {
      const li = el('li', 'llm-claim');
      const head = el('p', 'llm-claim-head');
      head.append(
        el('span', 'llm-claim-field', claim.field || '—'),
        el('span', 'llm-claim-value', formatClaimValue(claim.value))
      );
      li.append(head);

      const url = safeUrl(claim.url);
      if (url) {
        const line = el('p', 'llm-claim-url');
        line.append(externalLink(url, url));
        li.append(line);
      } else {
        li.append(el('p', 'llm-inline-note', 'URL なし / No URL（未確認扱い / treated as unverified）'));
      }

      if (typeof claim.quote === 'string' && claim.quote.trim()) {
        li.append(el('blockquote', 'llm-claim-quote', claim.quote));
      }
      list.append(li);
    }
    details.append(list);
  }

  section.append(details);
  return section;
}

function isTypingTarget(target) {
  if (!(target instanceof Element)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

/* ── 初期化 ── */

function init() {
  els.harness = document.getElementById('f-harness');
  els.purpose = document.getElementById('f-purpose');
  els.query = document.getElementById('f-query');
  els.external = document.getElementById('f-external');
  els.proxy = document.getElementById('f-proxy');
  els.automation = document.getElementById('f-automation');
  els.includeUnknown = document.getElementById('f-include-unknown');
  els.card = document.getElementById('f-card');
  els.phone = document.getElementById('f-phone');
  els.training = document.getElementById('f-training');
  els.ongoing = document.getElementById('f-ongoing');
  els.coding = document.getElementById('f-coding');
  els.count = document.getElementById('result-count');
  els.list = document.getElementById('llm-list');
  els.updated = document.getElementById('llm-updated');
  els.reset = document.getElementById('reset-filters');
  els.modal = document.getElementById('detail-modal');
  els.panel = els.modal.querySelector('.llm-modal-panel');
  els.detail = document.getElementById('detail-content');
  els.close = els.modal.querySelector('.llm-modal-close');

  els.harness.addEventListener('change', (event) => {
    state.harnessGroupId = event.target.value;
    render();
  });
  els.purpose.addEventListener('change', (event) => {
    state.purpose = event.target.value;
    render();
  });
  els.query.addEventListener('input', (event) => {
    state.query = event.target.value;
    render();
  });
  els.external.addEventListener('change', (event) => {
    state.external = event.target.checked;
    render();
  });
  els.proxy.addEventListener('change', (event) => {
    state.proxy = event.target.checked;
    render();
  });
  els.automation.addEventListener('change', (event) => {
    state.automation = event.target.checked;
    render();
  });
  els.includeUnknown.addEventListener('change', (event) => {
    state.includeUnknown = event.target.checked;
    render();
  });
  els.card.addEventListener('change', (event) => {
    state.card = event.target.checked;
    render();
  });
  els.phone.addEventListener('change', (event) => {
    state.phone = event.target.checked;
    render();
  });
  els.training.addEventListener('change', (event) => {
    state.noTraining = event.target.checked;
    render();
  });
  els.ongoing.addEventListener('change', (event) => {
    state.ongoingOnly = event.target.checked;
    render();
  });
  els.coding.addEventListener('change', (event) => {
    state.coding = event.target.checked;
    render();
  });
  els.reset.addEventListener('click', resetFilters);

  els.modal.addEventListener('click', (event) => {
    if (event.target.closest('[data-close]')) closeDetail();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !els.modal.hidden) {
      event.preventDefault();
      closeDetail();
      return;
    }
    if (event.key === 'Tab' && !els.modal.hidden) {
      trapFocus(event);
      return;
    }
    if (event.key === '/' && !isTypingTarget(event.target)) {
      event.preventDefault();
      els.query.focus();
    }
  });

  syncControls();
  loadData();
}

function syncControls() {
  els.purpose.value = state.purpose;
  els.external.checked = state.external;
  els.proxy.checked = state.proxy;
  els.automation.checked = state.automation;
  els.includeUnknown.checked = state.includeUnknown;
  els.card.checked = state.card;
  els.phone.checked = state.phone;
  els.training.checked = state.noTraining;
  els.ongoing.checked = state.ongoingOnly;
  els.coding.checked = state.coding;
  els.query.value = state.query;
}

function resetFilters() {
  state.purpose = DEFAULTS.purpose;
  state.external = DEFAULTS.external;
  state.proxy = DEFAULTS.proxy;
  state.automation = DEFAULTS.automation;
  state.includeUnknown = DEFAULTS.includeUnknown;
  state.card = DEFAULTS.card;
  state.phone = DEFAULTS.phone;
  state.noTraining = DEFAULTS.noTraining;
  state.ongoingOnly = DEFAULTS.ongoingOnly;
  state.coding = DEFAULTS.coding;
  state.query = DEFAULTS.query;
  syncControls();
  render();
  els.query.focus();
}

/* ── データ読み込み ── */

let loadToken = 0;

async function loadData() {
  const token = ++loadToken;
  showLoading();

  try {
    const response = await fetch(`${DATA_URL}?v=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();

    if (
      !data ||
      !Array.isArray(data.providers) ||
      !Array.isArray(data.harnesses) ||
      !Array.isArray(data.rows)
    ) {
      throw new Error('データ形式が不正です / Invalid data shape');
    }
    if (token !== loadToken) return;

    state.data = data;
    state.providersById = new Map(data.providers.map((p) => [p.id, p]));
    state.harnessesById = new Map(data.harnesses.map((h) => [h.id, h]));

    if (!state.groupsById.has(state.harnessGroupId)) {
      state.harnessGroupId = HARNESS_GROUPS[0] ? HARNESS_GROUPS[0].id : '';
    }

    buildHarnessOptions();
    setUpdated(data.generatedAt);
    render();
  } catch (error) {
    if (token !== loadToken) return;
    showError(error);
  }
}

function buildHarnessOptions() {
  const current = state.harnessGroupId;
  els.harness.replaceChildren();

  const available = HARNESS_GROUPS.filter((g) =>
    g.members.some((id) => state.harnessesById.has(id))
  );

  for (const g of available) {
    const memberNames = g.members
      .filter((id) => state.harnessesById.has(id))
      .map((id) => state.harnessesById.get(id).name || id);
    const option = el('option', null, g.label);
    option.value = g.id;
    option.title = memberNames.join(', ');
    option.dataset.note = g.note || '';
    els.harness.append(option);
  }

  if (!els.harness.options.length) {
    const option = el('option', null, '利用可能なツールなし / No tools');
    option.value = '';
    els.harness.append(option);
  }

  els.harness.value = state.groupsById.has(current) ? current : (els.harness.options[0]?.value || '');
  state.harnessGroupId = els.harness.value;
  els.harness.disabled = false;
  renderHarnessNote();
}

function renderHarnessNote() {
  let note = document.getElementById('f-harness-note');
  if (!note) {
    note = document.createElement('p');
    note.id = 'f-harness-note';
    note.className = 'llm-hint llm-hint--harness';
    els.harness.insertAdjacentElement('afterend', note);
  }
  const g = state.groupsById.get(state.harnessGroupId);
  if (!g) { note.textContent = ''; return; }
  const memberNames = g.members
    .filter((id) => state.harnessesById.has(id))
    .map((id) => state.harnessesById.get(id).name || id);
  note.textContent = `${g.note}（${memberNames.join(', ')}）`;
}

function setUpdated(generatedAt) {
  if (!generatedAt) {
    els.updated.textContent = '—';
    els.updated.removeAttribute('datetime');
    return;
  }
  els.updated.textContent = formatDate(generatedAt);
  const date = new Date(generatedAt);
  if (!Number.isNaN(date.getTime())) {
    els.updated.setAttribute('datetime', date.toISOString().slice(0, 10));
  }
}

function showLoading() {
  els.count.textContent = '読み込み中… / Loading…';
  els.list.replaceChildren(el('p', 'llm-loading', 'データを読み込んでいます… / Loading data…'));
  els.harness.disabled = true;
}

function showError(error) {
  console.error('[free-llm] data.json の読み込みに失敗しました', error);
  els.count.textContent = '読み込みに失敗しました / Failed to load';
  els.updated.textContent = '—';
  els.updated.removeAttribute('datetime');

  const box = el('div', 'llm-error');
  box.setAttribute('role', 'alert');
  box.append(
    el('p', 'llm-error-title', 'データを読み込めませんでした / Could not load data'),
    el(
      'p',
      'llm-error-body',
      'data.json の取得に失敗しました。時間をおいて再読み込みしてください。 / Failed to fetch data.json. Please try again.'
    )
  );
  const retry = el('button', 'llm-retry', '再試行 / Retry');
  retry.type = 'button';
  retry.addEventListener('click', loadData);
  box.append(retry);

  els.list.replaceChildren(box);
}

/* ── フィルタ ── */

function updateFilterSummary() {
  const details = document.getElementById('filters-toggle');
  if (!details) return;
  const summary = details.querySelector('summary');
  if (!summary) return;
  let active = 0;
  if (state.ongoingOnly) active++;
  if (state.card) active++;
  if (state.phone) active++;
  if (state.noTraining) active++;
  if (state.external) active++;
  if (state.proxy) active++;
  if (state.automation) active++;
  if (state.includeUnknown) active++;
  if (state.coding) active++;
  summary.textContent = active > 0 ? `条件で絞り込む / Filters（${active}）` : '条件で絞り込む / Filters';
}

function providerAllowedForGroup(provider, group) {
  const tp = provider?.terms?.toolPolicy || {};
  const mode = tp.mode || 'unknown';
  const allowed = Array.isArray(tp.allowedTools) ? tp.allowedTools : [];
  const access = getAccess(provider);

  // 明示的に「公式/指定ツールのみ」の場合、グループのメンバーが許可リストに含まれるか確認
  if (mode === 'official-only' || mode === 'listed-only' || access.externalClient === 'official-only' || access.externalClient === 'listed-only') {
    if (allowed.length === 0) {
      // 許可リストが無いが制限あり → 未確認扱い
      return state.includeUnknown ? 'unknown' : false;
    }
    const allowedNorm = allowed.map((t) => String(t).toLowerCase());
    const memberIds = group.members.map((m) => m.toLowerCase());
    const memberNames = group.members
      .map((id) => (state.harnessesById.get(id)?.name || id).toLowerCase());
    // T3 Code は OpenCode ハーネス経由なので相互に許容
    const aliases = new Set([...memberIds, ...memberNames]);
    if (aliases.has('t3code') || aliases.has('opencode')) {
      aliases.add('opencode'); aliases.add('t3 code'); aliases.add('t3code');
    }
    const hit = allowedNorm.some((a) => aliases.has(a) || [...aliases].some((m) => a.includes(m) || m.includes(a)));
    if (hit) return true;
    return false;
  }
  return true;
}

function filterRows() {
  const query = state.query.trim().toLowerCase();
  const rows = state.data ? state.data.rows : [];
  const group = state.groupsById.get(state.harnessGroupId);
  if (!group) return [];

  const memberSet = new Set(group.members);
  // providerごとにグループ内のベスト行を選ぶ
  const bestByProvider = new Map(); // providerId -> row
  const rank = (r) => (r.support === 'direct' ? 2 : r.support === 'proxy' ? 1 : 0);

  for (const row of rows) {
    if (!memberSet.has(row.harness)) continue;
    const prev = bestByProvider.get(row.provider);
    if (!prev || rank(row) > rank(prev)) bestByProvider.set(row.provider, row);
  }

  const out = [];
  for (const row of bestByProvider.values()) {
    const provider = state.providersById.get(row.provider);
    const access = getAccess(provider);

    // グループ（ツール）ポリシー制限
    const groupOk = providerAllowedForGroup(provider, group);
    if (groupOk === false) continue;
    if (groupOk === 'unknown' && !state.includeUnknown) continue;

    if (state.purpose === 'business') {
      if (row.commercial === 'no' || row.commercial === 'eval-only') continue;
    }

    if (state.external) {
      const value = access.externalClient;
      if (isUnknown(value)) {
        if (!state.includeUnknown) continue;
      } else if (value !== 'yes') {
        // listed-only/official-only はグループチェックで通った場合のみここに来る想定だが、念のため
        if (!(groupOk === true && (value === 'listed-only' || value === 'official-only'))) continue;
      }
    }
    if (state.proxy) {
      const value = access.proxyAllowed;
      if (isUnknown(value)) { if (!state.includeUnknown) continue; }
      else if (value !== 'yes') continue;
    }
    if (state.automation) {
      const value = access.automationAllowed;
      if (isBoolUnknown(value)) { if (!state.includeUnknown) continue; }
      else if (value !== true) continue;
    }

    if (state.card && row.cardRequired) continue;
    if (state.phone && row.phoneRequired) continue;
    if (state.noTraining && row.trainsOnFreeTier) continue;
    if (state.ongoingOnly && row.free !== 'ongoing') continue;
    if (state.coding) {
      const cv = provider?.capabilities?.coding ?? 'unknown';
      if (cv === 'no') continue;
      if (cv === 'unknown' && !state.includeUnknown) continue;
      // 'yes' or 'partial' pass
    }

    if (query) {
      const haystack = [
        row.providerName, row.provider, provider?.vendor,
        Array.isArray(provider?.free?.models) ? provider.free.models.join(' ') : '',
      ].filter(Boolean).join(' ').toLowerCase();
      if (!haystack.includes(query)) continue;
    }

    out.push(row);
  }

  // 安定ソート: direct優先、verified優先、名前
  out.sort((a, b) => {
    const sr = rank(b) - rank(a);
    if (sr) return sr;
    const va = a.status === 'verified' ? 1 : 0;
    const vb = b.status === 'verified' ? 1 : 0;
    if (vb !== va) return vb - va;
    return (a.providerName || '').localeCompare(b.providerName || '', 'ja');
  });
  return out;
}

function render() {
  if (!state.data) return;
  state.filtered = filterRows();

  const n = state.filtered.length;
  els.count.textContent = `該当 ${n} 件 / ${n} result${n === 1 ? '' : 's'}`;
  updateFilterSummary();

  els.list.replaceChildren();
  if (n === 0) {
    els.list.append(createEmptyState());
    return;
  }

  const fragment = document.createDocumentFragment();
  state.filtered.forEach((row, index) => {
    fragment.append(createCard(row, index));
  });
  els.list.append(fragment);
}

function createEmptyState() {
  const box = el('div', 'llm-empty');
  box.append(
    el('p', 'llm-empty-title', '条件に一致する無料枠がありません / No matching free tiers'),
    el(
      'p',
      'llm-empty-body',
      '条件をゆるめるか、別のハーネスを選んでみてください。アクセス根拠（claims）が未登録の項目は「未確認を含める」をONにすると表示できます。 / Loosen the filters or pick another harness. Unverified access claims can be shown with “Include unverified”.'
    )
  );

  const actions = el('div', 'llm-empty-actions');

  if (!state.includeUnknown) {
    const include = el('button', 'llm-retry', '未確認を含める / Include unverified');
    include.type = 'button';
    include.addEventListener('click', () => {
      state.includeUnknown = true;
      syncControls();
      render();
    });
    actions.append(include);
  }

  const button = el('button', 'llm-retry', '条件をリセット / Reset filters');
  button.type = 'button';
  button.addEventListener('click', resetFilters);
  actions.append(button);

  box.append(actions);
  return box;
}

function createCard(row, index) {
  const provider = state.providersById.get(row.provider);
  const free = FREE_TYPES[row.free] || { label: '未確認 / Unknown', tone: 'muted' };
  const commercial = COMMERCIAL[row.commercial] || COMMERCIAL.unknown;
  const status = STATUS[row.status] || { label: '未確認 / Unknown', tone: 'muted' };
  const support = SUPPORT[row.support];

  const card = el('button', 'llm-card');
  card.type = 'button';
  card.dataset.index = String(index);
  card.setAttribute('aria-haspopup', 'dialog');

  const head = el('div', 'llm-card-head');
  if (support) head.append(badge(support.tone, support.label));
  head.append(badge(free.tone, free.label), badge(status.tone, status.label));

  const accessRow = el('div', 'llm-card-access');
  accessRow.append(...accessSummaryBadges(provider));

  const title = el('h3', 'llm-card-title', row.providerName);
  const vendor = el(
    'p',
    'llm-card-vendor',
    provider && provider.vendor
      ? `${provider.vendor} · ${row.provider}`
      : row.provider
  );

  const quota = el(
    'p',
    'llm-card-quota',
    (provider && provider.free && provider.free.quota) ||
      '無料枠の詳細は公式ドキュメントを確認してください。'
  );
  const checkedAt = provider?.checkedAt || state.data?.generatedAt?.slice(0, 10) || '';
  const asOf = checkedAt ? el('p', 'llm-card-asof', `${checkedAt} 現在 / as of ${checkedAt}`) : null;

  const trainingKnown = typeof row.trainsOnFreeTier === 'boolean';
  const cardKnown = typeof row.cardRequired === 'boolean';
  const phoneKnown = typeof row.phoneRequired === 'boolean';

  const meta = el('div', 'llm-meta-grid');
  meta.append(
    metaItem('商用 / Commercial', commercial.label, commercial.tone),
    metaItem(
      '学習利用 / Training',
      trainingKnown
        ? row.trainsOnFreeTier
          ? 'あり / Yes ⚠'
          : 'なし / No'
        : UNKNOWN.label,
      trainingKnown ? (row.trainsOnFreeTier ? 'warn' : 'good') : 'muted'
    ),
    metaItem(
      'カード / Card',
      cardKnown
        ? row.cardRequired
          ? '必要 / Required'
          : '不要 / Not required'
        : UNKNOWN.label,
      cardKnown && !row.cardRequired ? 'good' : 'muted'
    ),
    metaItem(
      '電話認証 / Phone',
      phoneKnown
        ? row.phoneRequired
          ? '必要 / Required'
          : '不要 / Not required'
        : UNKNOWN.label,
      phoneKnown && !row.phoneRequired ? 'good' : 'muted'
    ),
    (() => {
      const cv = provider?.capabilities?.coding ?? 'unknown';
      const map = { yes: ['向き / Yes', 'good'], partial: ['一部 / Partial', 'warn'], no: ['不向き / No', 'muted'], unknown: [UNKNOWN.label, 'muted'] };
      const [label, tone] = map[cv] || map.unknown;
      return metaItem('コーディング / Coding', label, tone);
    })()
  );

  const footer = el('span', 'llm-card-more', '詳細を見る / Details →');

  const parts = [head, accessRow, title, vendor, quota];
  if (asOf) parts.push(asOf);
  parts.push(meta, footer);
  card.append(...parts);
  card.addEventListener('click', () => openDetail(index));
  return card;
}

function metaItem(label, value, tone) {
  const wrap = el('div', 'llm-meta');
  wrap.append(el('span', 'llm-meta-label', label));
  wrap.append(el('span', `llm-meta-value llm-tone--${tone || 'muted'}`, value));
  return wrap;
}

/* ── 詳細パネル ── */

function openDetail(index) {
  const row = state.filtered[index];
  if (!row) return;

  state.lastFocus = document.activeElement;
  renderDetail(row);

  els.modal.hidden = false;
  document.body.classList.add('llm-modal-open');
  els.panel.scrollTop = 0;
  els.close.focus();
}

function closeDetail() {
  if (els.modal.hidden) return;
  els.modal.hidden = true;
  document.body.classList.remove('llm-modal-open');
  if (state.lastFocus && typeof state.lastFocus.focus === 'function') {
    state.lastFocus.focus();
  }
  state.lastFocus = null;
}

function trapFocus(event) {
  const focusables = els.panel.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  );
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];

  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function renderDetail(row) {
  const provider = state.providersById.get(row.provider) || {};
  const harness = state.harnessesById.get(row.harness);
  const terms = getProviderTerms(provider);
  const access = getAccess(provider);
  const free = FREE_TYPES[row.free] || { label: '未確認 / Unknown', tone: 'muted' };
  const commercial = COMMERCIAL[row.commercial] || COMMERCIAL.unknown;
  const status = STATUS[row.status] || { label: '未確認 / Unknown', tone: 'muted' };
  const support = SUPPORT[row.support];

  const frag = document.createDocumentFragment();

  const head = el('div', 'llm-detail-head');
  const titleWrap = el('div');
  const title = el('h2', 'llm-detail-title', row.providerName);
  title.id = 'detail-title';
  const subtitle = el(
    'p',
    'llm-detail-subtitle',
    [provider.vendor, row.provider].filter(Boolean).join(' · ')
  );
  titleWrap.append(title, subtitle);

  const badges = el('div', 'llm-detail-badges');
  if (support) badges.append(badge(support.tone, support.full));
  badges.append(badge(free.tone, free.label), badge(commercial.tone, commercial.label), badge(status.tone, status.label));
  head.append(titleWrap, badges);

  frag.append(head);

  if (row.support === 'proxy') {
    frag.append(
      el(
        'p',
        'llm-callout llm-callout--warn',
        'このハーネスでは、変換プロキシ（LiteLLM 等）を経由して利用します。 / This harness requires a conversion proxy such as LiteLLM.'
      )
    );
  }

  const accessNote = el('p', 'llm-inline-note');
  accessNote.textContent =
    'アクセス条件は claims に根拠 URL がある項目だけを表示します。根拠が無い項目は「未確認」です。 / Access conditions are shown only when a supporting claim URL exists; otherwise they are marked unverified.';

  const dl = el('dl', 'llm-detail-list');

  addDefinition(
    dl,
    'ベース URL / Base URL',
    buildBaseUrlValue(row, provider)
  );
  addDefinition(
    dl,
    'プロトコル / Protocol',
    el('span', null, PROTOCOLS[row.protocol] || row.protocol || '—')
  );
  addDefinition(
    dl,
    '無料枠 / Free tier',
    buildFreeValue(row, provider, free)
  );
  addDefinition(
    dl,
    'アクセス手段 / Access method',
    accessMethodBadge(access.apiAllowed)
  );
  addDefinition(
    dl,
    '外部クライアント / External client',
    policyBadge(EXTERNAL_CLIENT, access.externalClient)
  );
  addDefinition(
    dl,
    'プロキシ経由 / Proxy (LiteLLM etc.)',
    policyBadge(PROXY_POLICY, access.proxyAllowed)
  );
  addDefinition(
    dl,
    '再配布・共有 / Resale',
    resaleBadge(access.resaleAllowed)
  );
  addDefinition(
    dl,
    '自動化・エージェント / Automation',
    policyBadge(AUTOMATION_POLICY, access.automationAllowed)
  );
  addDefinition(
    dl,
    '商用可否 / Commercial use',
    el('span', null, commercial.label)
  );
  addDefinition(
    dl,
    '学習利用 / Training on free tier',
    boolOrUnknown(
      row.trainsOnFreeTier,
      'あり / Yes（機密情報を入れないでください）',
      'なし / No'
    )
  );
  addDefinition(
    dl,
    '機密データ / Sensitive data',
    policyBadge(SENSITIVE_DATA, access.sensitiveData)
  );
  addDefinition(
    dl,
    'カード・電話認証 / Card & phone',
    buildCardPhoneValue(row)
  );
  addDefinition(
    dl,
    '検証状態 / Verification',
    el('span', null, status.label)
  );

  const toolPolicy = terms.toolPolicy;
  if (toolPolicy && typeof toolPolicy === 'object' && Object.keys(toolPolicy).length) {
    addDefinition(
      dl,
      'ツールポリシー / Tool policy',
      buildToolPolicyValue(toolPolicy)
    );
  }

  if (harness && harness.config && harness.config.notes) {
    addDefinition(
      dl,
      '設定メモ / Setup note',
      el('span', null, harness.config.notes)
    );
  }

  frag.append(accessNote, dl);

  const links = el('div', 'llm-detail-links');
  const keyUrl = safeUrl(provider.keyUrl);
  if (keyUrl) {
    links.append(externalLink(keyUrl, `キー取得 / Get API key（${hostLabel(keyUrl)}）`, 'llm-action-link'));
  }
  const homepage = safeUrl(provider.homepage);
  if (homepage) {
    links.append(externalLink(homepage, `公式サイト / Homepage（${hostLabel(homepage)}）`, 'llm-action-link'));
  }
  if (links.childElementCount) frag.append(links);

  const termsSection = buildTermsSection(provider);
  if (termsSection) frag.append(termsSection);

  frag.append(buildEvidenceSection(provider));

  const config = buildConfigSection(row, provider);
  if (config) frag.append(config);

  const source = el('p', 'llm-detail-source');
  source.append(
    el('span', null, '最終確認日 / Checked: '),
    el('span', null, provider.checkedAt || (state.data && state.data.generatedAt ? state.data.generatedAt.slice(0, 10) : '—'))
  );
  frag.append(source);

  els.detail.replaceChildren(frag);
}

function addDefinition(dl, label, valueNode) {
  const dt = el('dt', null, label);
  const dd = el('dd');
  if (typeof valueNode === 'string') dd.textContent = valueNode;
  else if (valueNode) dd.append(valueNode);
  dl.append(dt, dd);
}

function buildBaseUrlValue(row, provider) {
  const wrap = el('div', 'llm-baseurl');
  const endpoints = provider.endpoints && typeof provider.endpoints === 'object' ? provider.endpoints : {};
  const primary = row.baseURL || endpoints.openai || endpoints.native || endpoints.anthropic || '';

  if (primary) {
    wrap.append(el('code', 'llm-code-inline', primary));
  } else {
    wrap.append(el('span', 'llm-link-missing', '未登録 / Not listed'));
  }

  const others = Object.entries(endpoints).filter(([, value]) => value && value !== primary);
  if (others.length) {
    const list = el('ul', 'llm-endpoint-list');
    for (const [name, value] of others) {
      const li = el('li');
      li.append(el('span', 'llm-endpoint-name', `${name}: `), el('code', 'llm-code-inline', value));
      list.append(li);
    }
    wrap.append(list);
  }

  if (!row.baseURL && primary) {
    wrap.append(el('p', 'llm-inline-note', 'このハーネスではプロキシ設定にこの URL を使用します。 / Use this URL in your proxy config.'));
  }
  return wrap;
}

function buildFreeValue(row, provider, free) {
  const wrap = el('div');
  const type = el('p');
  type.append(el('strong', null, free.label));
  wrap.append(type);
  if (provider.free && provider.free.quota) {
    wrap.append(el('p', 'llm-inline-note', provider.free.quota));
  }
  const models = provider.free && Array.isArray(provider.free.models) ? provider.free.models : [];
  if (models.length) {
    const label = el('p', 'llm-inline-note', '無料枠のモデル / Models in free tier:');
    const list = el('div', 'llm-model-chips');
    for (const model of models) list.append(el('span', 'llm-model-chip', model));
    wrap.append(label, list);
  }
  return wrap;
}

function buildTermsSection(provider) {
  const terms = provider.terms || {};
  const rawLinks = Array.isArray(terms.links)
    ? terms.links
    : Array.isArray(provider.sources)
      ? provider.sources
      : [];

  const links = rawLinks.map(safeUrl).filter(Boolean);
  if (!terms.notes && links.length === 0) return null;

  const section = el('section', 'llm-detail-section');
  section.append(el('h3', null, '規約 / Terms'));

  if (terms.notes) {
    section.append(el('p', 'llm-terms-notes', terms.notes));
  }

  if (links.length) {
    const list = el('ul', 'llm-term-links');
    for (const url of links) {
      const li = el('li');
      li.append(externalLink(url, hostLabel(url) || url));
      list.append(li);
    }
    section.append(
      el('p', 'llm-inline-note', '規約の原文 / Official terms:'),
      list
    );
  }

  return section;
}

function buildConfigSection(row, provider) {
  const section = el('section', 'llm-detail-section');
  const heading = el('h3', null, '設定例 / Config example');
  section.append(heading);

  const snippet = buildSnippet(row, provider);
  const note = el(
    'p',
    'llm-inline-note',
    'OpenCode / opencode.json の設定例です。キーは環境変数から読み込む形にしています。 / Example for OpenCode opencode.json; the key is read from an environment variable.'
  );
  section.append(note);

  const pre = el('pre', 'llm-snippet');
  const code = el('code', null, snippet);
  pre.append(code);

  const copy = el('button', 'llm-copy', 'コピー / Copy');
  copy.type = 'button';
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      copy.textContent = 'コピーしました / Copied';
      window.setTimeout(() => {
        copy.textContent = 'コピー / Copy';
      }, 2000);
    } catch {
      copy.textContent = 'コピーできませんでした / Copy failed';
    }
  });

  section.append(pre, copy);
  return section;
}

function envName(providerId) {
  return (
    String(providerId || 'PROVIDER')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') + '_API_KEY'
  );
}

function buildSnippet(row, provider) {
  const endpoints = provider.endpoints && typeof provider.endpoints === 'object' ? provider.endpoints : {};
  const base =
    row.baseURL || endpoints.openai || endpoints.native || endpoints.anthropic || '';
  const env = envName(provider.id || row.provider);
  const models =
    provider.free && Array.isArray(provider.free.models)
      ? provider.free.models.filter((m) => typeof m === 'string')
      : [];

  if (!base) {
    return `# baseURL が未登録です。${row.providerName} の公式ドキュメントを確認してください。\n# baseURL is not listed. Check the official documentation for ${row.providerName}.`;
  }

  if (row.protocol === 'anthropic-messages') {
    return [
      '# Anthropic Messages 互換エンドポイント（変換プロキシ経由）',
      '# Anthropic Messages compatible endpoint (via a conversion proxy)',
      `export ANTHROPIC_BASE_URL="${base}"`,
      `export ANTHROPIC_AUTH_TOKEN="$${env}"`,
    ].join('\n');
  }

  if (row.protocol === 'gemini-native') {
    return [
      '# Gemini ネイティブ API',
      `export GEMINI_API_KEY="$${env}"`,
      `# baseURL: ${base}`,
    ].join('\n');
  }

  const modelMap = {};
  for (const model of models.slice(0, 6)) modelMap[model] = {};

  const config = {
    $schema: 'https://opencode.ai/config.json',
    provider: {
      [provider.id || row.provider]: {
        npm: '@ai-sdk/openai-compatible',
        name: provider.name || row.providerName,
        options: {
          baseURL: base,
          apiKey: `{env:${env}}`,
        },
        models: modelMap,
      },
    },
  };

  return JSON.stringify(config, null, 2);
}

/* ── 起動 ── */

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
