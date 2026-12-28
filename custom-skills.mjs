import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const SKILL_NAME_RE = /^[a-z][a-z0-9_]{1,31}$/;

function decodeHtml(str = '') {
  return String(str)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function createSkillStore(filePath, builtInToolNames) {
  const allowedTools = new Set([...builtInToolNames]);

  function loadSkills() {
    if (!existsSync(filePath)) return [];
    try {
      const raw = JSON.parse(readFileSync(filePath, 'utf8'));
      return Array.isArray(raw) ? raw.filter(isValidSkill) : [];
    } catch {
      return [];
    }
  }

  function saveSkills(skills) {
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, JSON.stringify(skills, null, 2), 'utf8');
  }

  function isValidSkill(s) {
    if (!s || typeof s !== 'object') return false;
    if (!SKILL_NAME_RE.test(String(s.name || ''))) return false;
    if (typeof s.description !== 'string' || !s.description.trim()) return false;
    if (!Array.isArray(s.steps) || !s.steps.length || s.steps.length > 10) return false;
    for (const st of s.steps) {
      if (!st || typeof st !== 'object' || typeof st.tool !== 'string') return false;
      if (!allowedTools.has(st.tool)) return false;
      if (st.args !== undefined && (typeof st.args !== 'object' || Array.isArray(st.args))) return false;
    }
    return true;
  }

  function upsertSkill(skill) {
    const clean = {
      name: String(skill?.name || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_'),
      description: String(skill?.description || '').trim().slice(0, 140),
      parameters: (skill?.parameters && typeof skill.parameters === 'object' && !Array.isArray(skill.parameters))
        ? skill.parameters
        : { type: 'object', properties: {} },
      steps: Array.isArray(skill?.steps) ? skill.steps.map(st => ({
        tool: String(st?.tool || '').trim(),
        args: (st?.args && typeof st.args === 'object' && !Array.isArray(st.args)) ? st.args : {},
      })) : [],
      createdAt: skill?.createdAt || new Date().toISOString(),
    };
    if (!isValidSkill(clean)) return { ok: false, error: '技能格式或步骤工具校验未通过' };
    if (allowedTools.has(clean.name)) return { ok: false, error: `技能名「${clean.name}」与内置工具冲突` };
    const list = loadSkills().filter(x => x.name !== clean.name);
    list.push(clean);
    saveSkills(list);
    return { ok: true, skill: clean, total: list.length };
  }

  function removeSkill(name) {
    const list = loadSkills();
    const next = list.filter(x => x.name !== name);
    saveSkills(next);
    return next.length !== list.length;
  }

  function interpolateValue(val, args) {
    if (typeof val === 'string') {
      const exact = val.match(/^\{\{(\w+)\}\}$/);
      if (exact && args[exact[1]] !== undefined) return args[exact[1]];
      return val.replace(/\{\{(\w+)\}\}/g, (_, k) => args[k] !== undefined ? String(args[k]) : '');
    }
    if (Array.isArray(val)) return val.map(v => interpolateValue(v, args));
    if (val && typeof val === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(val)) out[k] = interpolateValue(v, args);
      return out;
    }
    return val;
  }

  function expandSkillSteps(skill, args = {}) {
    if (!skill?.steps?.length) return [];
    return skill.steps.map(st => ({
      function: {
        name: st.tool,
        arguments: interpolateValue(st.args || {}, args || {}),
      },
    }));
  }

  return { loadSkills, saveSkills, upsertSkill, removeSkill, expandSkillSteps, isValidSkill };
}

export async function webSearch(query) {
  const q = String(query || '').trim().slice(0, 120);
  if (!q) return { query: '', source: 'none', results: [], error: '空查询' };

  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
  };

  // 1. Bing HTML search
  try {
    const res = await fetch(`https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=zh-CN`, {
      headers,
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const html = await res.text();
      const blocks = html.match(/<li class="b_algo"[\s\S]*?<\/li>/gi) || [];
      const results = [];
      for (const blk of blocks) {
        const lm = blk.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
        if (!lm) continue;
        const sm = blk.match(/<div class="b_caption"[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i)
          || blk.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
        const title = decodeHtml(lm[2]).slice(0, 90);
        const url = lm[1].trim();
        const snippet = decodeHtml(sm?.[1] || '').slice(0, 180);
        if (title && /^https?:\/\//i.test(url)) {
          results.push({ title, snippet, url });
          if (results.length >= 5) break;
        }
      }
      if (results.length) return { query: q, source: 'bing', results };
    }
  } catch {}

  // 2. DuckDuckGo HTML fallback
  try {
    const res = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, {
      headers,
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const html = await res.text();
      const results = [];
      const re = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/div>)?/gi;
      let m;
      while ((m = re.exec(html)) && results.length < 5) {
        const url = decodeHtml(m[1]);
        const title = decodeHtml(m[2]).slice(0, 90);
        const snippet = decodeHtml(m[3] || m[4] || '').slice(0, 180);
        if (title) results.push({ title, snippet, url });
      }
      if (results.length) return { query: q, source: 'duckduckgo', results };
    }
  } catch {}

  return { query: q, source: 'none', results: [], error: '网络搜索暂时无结果或受限' };
}

export async function designSkillWithArchitect({ request, webContext = '', builtInTools = [], ollamaUrl = 'http://127.0.0.1:11434', fallbackModel = '' }) {
  const sys = `你是住宅管家的技能架构师。请把用户的需求编写为一个可复用的JSON复合技能，仅使用下列内置原子工具组合：
${builtInTools.join('\n')}

只输出一个JSON对象，字段严格为：
{
  "name": "英文小写下划线技能名，例如 cinema_mode",
  "description": "简短中文描述何时使用此技能",
  "parameters": { "type": "object", "properties": {} },
  "steps": [
    { "tool": "内置工具名", "args": { ... } }
  ]
}
注意：每一步 tool 必须严格来自上述内置工具名，args 中可使用 "{{参数名}}" 引用 parameters.properties 中的字段。`;

  const user = `需求：${request}${webContext ? `\n联网参考：\n${webContext.slice(0, 1200)}` : ''}`;

  // Option A: Optional OpenAI-compatible external free LLM endpoint (FREE_LLM_URL)
  const freeUrl = (process.env.FREE_LLM_URL || '').trim();
  if (freeUrl) {
    try {
      const headers = { 'Content-Type': 'application/json' };
      const freeKey = (process.env.FREE_LLM_KEY || '').trim();
      if (freeKey) headers.Authorization = `Bearer ${freeKey}`;
      const r = await fetch(freeUrl, {
        method: 'POST',
        headers,
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          model: process.env.FREE_LLM_MODEL || 'gpt-4o-mini',
          temperature: 0.1,
          response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: sys }, { role: 'user', content: user }],
        }),
      });
      if (r.ok) {
        const j = await r.json();
        const text = j.choices?.[0]?.message?.content || '';
        const parsed = JSON.parse(text);
        if (parsed?.name && Array.isArray(parsed?.steps)) {
          return { ok: true, skill: parsed, architect: 'external' };
        }
      }
    } catch {}
  }

  // Option B: Prefer stronger local Ollama model (qwen3.5:9b*) if installed, else active model
  let architectModel = fallbackModel;
  try {
    const tags = await fetch(`${ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(3000) }).then(r => r.json());
    const names = (tags?.models || []).map(m => m.name).filter(Boolean);
    const stronger = names.find(n => /^qwen3\.5:9b/i.test(n)) || names.find(n => /^qwen3\.5:/i.test(n)) || names[0];
    if (stronger) architectModel = stronger;
  } catch {}

  if (!architectModel) return { ok: false, error: '没有可用的技能编写模型' };

  try {
    const r = await fetch(`${ollamaUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        model: architectModel,
        stream: false,
        think: false,
        format: 'json',
        keep_alive: '2m',
        options: { num_ctx: 4096, num_predict: 420, temperature: 0.08 },
        messages: [{ role: 'system', content: sys }, { role: 'user', content: user }],
      }),
    });
    if (!r.ok) return { ok: false, error: `架构模型 HTTP ${r.status}` };
    const data = await r.json();
    const content = data?.message?.content || '';
    const parsed = JSON.parse(content);
    if (!parsed?.name || !Array.isArray(parsed?.steps)) {
      return { ok: false, error: '模型返回的技能 JSON 缺少 name 或 steps' };
    }
    return { ok: true, skill: parsed, architect: architectModel };
  } catch (err) {
    return { ok: false, error: err?.message || '编写新技能失败' };
  }
}
