import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';
const projectRoot = dirname(fileURLToPath(import.meta.url));
const staticRoot = join(projectRoot, process.env.STATIC_DIR || 'src');

async function loadLocalEnvironment() {
  try {
    const contents = await readFile(join(projectRoot, '.env'), 'utf8');
    for (const rawLine of contents.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const separator = line.indexOf('=');
      if (separator < 1) continue;
      const key = line.slice(0, separator).trim();
      if (!/^[A-Z_][A-Z0-9_]*$/i.test(key) || process.env[key]) continue;
      let value = line.slice(separator + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      process.env[key] = value;
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}

await loadLocalEnvironment();

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

async function readJson(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 16_384) throw new Error('Request is too large.');
  }
  return JSON.parse(body || '{}');
}

function responseText(response) {
  if (typeof response.output_text === 'string') return response.output_text;
  for (const item of response.output || []) {
    for (const content of item.content || []) {
      if (content.type === 'output_text' && typeof content.text === 'string') return content.text;
    }
  }
  return '';
}

async function breakDownTask(req, res) {
  if (!process.env.OPENAI_API_KEY) {
    sendJson(res, 503, { error: 'GPT-5.6 needs OPENAI_API_KEY on the server.' });
    return;
  }
  let input;
  try {
    input = await readJson(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid request.' });
    return;
  }
  const title = String(input.title || '').trim().slice(0, 70);
  const description = String(input.description || '').trim().slice(0, 140);
  if (!title) {
    sendJson(res, 400, { error: 'A task name is required.' });
    return;
  }
  try {
    const apiResponse = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || 'gpt-5.6',
        reasoning: { effort: 'low' },
        store: false,
        max_output_tokens: 700,
        instructions: 'Turn one overwhelming productivity task into 2 to 5 concrete, short, independently completable steps. Preserve the user intent. Do not add generic planning advice or commentary.',
        input: `Task: ${title}${description ? `\nContext: ${description}` : ''}`,
        text: {
          format: {
            type: 'json_schema',
            name: 'task_breakdown',
            strict: true,
            schema: {
              type: 'object',
              additionalProperties: false,
              properties: {
                subtasks: {
                  type: 'array',
                  minItems: 2,
                  maxItems: 5,
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    properties: { title: { type: 'string', minLength: 1, maxLength: 70 } },
                    required: ['title'],
                  },
                },
              },
              required: ['subtasks'],
            },
          },
        },
      }),
    });
    const apiPayload = await apiResponse.json().catch(() => ({}));
    if (!apiResponse.ok) {
      const messages = {
        400: 'The GPT-5.6 request configuration is invalid.',
        401: 'The server API key is invalid.',
        403: 'This API key cannot use GPT-5.6.',
        404: 'GPT-5.6 is not available for this API project.',
        429: 'The OpenAI API limit was reached. Try again shortly.',
      };
      const message = messages[apiResponse.status] || 'GPT-5.6 could not break down this task. Try again.';
      sendJson(res, apiResponse.status === 429 ? 429 : 502, { error: message });
      return;
    }
    const parsed = JSON.parse(responseText(apiPayload));
    const subtasks = Array.isArray(parsed.subtasks)
      ? parsed.subtasks.map(item => ({ title: String(item.title || '').trim().slice(0, 70) })).filter(item => item.title).slice(0, 5)
      : [];
    if (subtasks.length < 2) throw new Error('Incomplete structured response.');
    sendJson(res, 200, { subtasks, model: apiPayload.model || process.env.OPENAI_MODEL || 'gpt-5.6' });
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError';
    sendJson(res, 502, { error: timedOut ? 'GPT-5.6 took too long. Try again.' : 'GPT-5.6 returned an unusable plan. Try again.' });
  }
}

http.createServer(async (req, res) => {
  const urlPath = req.url?.split('?')[0] || '/';
  if (req.method === 'GET' && urlPath === '/api/openai-status') {
    sendJson(res, 200, { available: Boolean(process.env.OPENAI_API_KEY) });
    return;
  }
  if (req.method === 'POST' && urlPath === '/api/break-down-task') {
    await breakDownTask(req, res);
    return;
  }
  if (!['GET', 'HEAD'].includes(req.method || '')) {
    res.writeHead(405); res.end('Method not allowed');
    return;
  }
  const requested = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath).replace(/^\/+/, '');
  const filePath = normalize(join(staticRoot, requested));
  if (!filePath.startsWith(`${staticRoot}/`) && filePath !== staticRoot) {
    res.writeHead(403); res.end('Forbidden');
    return;
  }
  try {
    const file = await readFile(filePath);
    res.writeHead(200, { 'Content-Type': types[extname(filePath)] || 'application/octet-stream' });
    res.end(req.method === 'HEAD' ? undefined : file);
  } catch {
    res.writeHead(404); res.end('Not found');
  }
}).listen(port, host, () => console.log(`Tendli running at http://${host}:${port}`));
