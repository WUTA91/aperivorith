// Cloudflare Pages Function: POST /api/submit
// Stores feedback / report submissions as GitHub Issues.
// Put this file at the root of the deployed project: functions/api/submit.js

const MAX_MESSAGE = 2000;
const MAX_FIELD = 300;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}

// Keep user text from turning into GitHub mentions or issue references.
// Zero-width spaces are invisible but stop "@name" / "#123" from linking.
function guard(text, max = MAX_FIELD) {
  return String(text || '')
    .slice(0, max)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/@/g, '@\u200b')
    .replace(/#(\d)/g, '#\u200b$1')
    .replace(/GH-/g, 'GH-\u200b');
}

// Single-line field: collapse whitespace and cap the length.
function line(value, max = MAX_FIELD) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

async function handlePost(context) {
  const { request, env } = context;

  if (!request.headers.get('content-type')?.includes('application/json')) {
    return json({ ok: false, error: 'Expected JSON' }, 415);
  }

  let data;
  try {
    data = await request.json();
  } catch (_) {
    return json({ ok: false, error: 'Invalid JSON' }, 400);
  }

  if (!data || typeof data !== 'object') {
    return json({ ok: false, error: 'Invalid payload' }, 400);
  }

  // Honeypot: bots fill it, humans never see it.
  if (data.website) { return json({ ok: true }); }

  const kind = data.kind === 'report' ? 'report' : 'feedback';
  const message = String(data.message || '').trim().slice(0, MAX_MESSAGE);
  const target = line(data.target);

  if (!message) { return json({ ok: false, error: 'Message is required' }, 400); }
  if (kind === 'report' && !target) { return json({ ok: false, error: 'Target is required' }, 400); }

  const token = env.GITHUB_FORM_TOKEN;
  const repo = env.GITHUB_REPO || 'WUTA91/wujing';
  if (!token) { return json({ ok: false, error: 'Server token missing' }, 500); }
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    return json({ ok: false, error: 'Invalid repository' }, 500);
  }

  const category = line(data.category || data.reason || '其他', 60) || '其他';
  const name = line(data.name, 60) || '匿名';
  // Contacts stay readable (so the team can click an email) but lose any formatting.
  const contact = line(data.contact, 120).replace(/[`<>]/g, '') || '未填写';
  const receivedAt = new Date().toISOString();
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';

  const title = kind === 'report'
    ? `[举报] ${category} · ${guard(target, 40)}`
    : `[反馈] ${category} · ${guard(name, 40)}`;

  const body = [
    `**类型**：${kind === 'report' ? '举报' : '反馈'}`,
    `**分类**：${guard(category, 60)}`,
    `**称呼**：${guard(name, 60)}`,
    `**联系方式**：${contact}`,
    kind === 'report' ? `**举报对象**：${guard(target)}` : '',
    '',
    '**内容**',
    '> ' + guard(message, MAX_MESSAGE).replace(/\n/g, '\n> '),
    '',
    '---',
    `提交时间：${receivedAt}`,
    `来源 IP：${guard(ip, 60)}`,
    '来源：WUJING 無境網絡官网「相遇」页面',
    ''
  ].filter(Boolean).join('\n');

  const labels = kind === 'report' ? ['report'] : ['feedback'];

  const github = await fetch(`https://api.github.com/repos/${repo}/issues`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
      'User-Agent': 'wujing-contact-form'
    },
    body: JSON.stringify({ title, body, labels })
  });

  if (!github.ok) {
    const detail = await github.text();
    return json({ ok: false, error: 'GitHub API failed', detail: detail.slice(0, 200) }, 502);
  }

  const issue = await github.json();
  return json({ ok: true, issue_number: issue.number, issue_url: issue.html_url });
}

// Single catch-all export: the method check lives inside so the behaviour is the
// same whether Pages dispatches onRequest first or onRequestPost first.
export async function onRequest(context) {
  if (context.request.method !== 'POST') {
    return json({ ok: false, error: 'Method not allowed', allow: 'POST' }, 405);
  }
  return handlePost(context);
}
