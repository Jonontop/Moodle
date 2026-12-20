import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const HOST = '127.0.0.1';
const requestedPort = Number(process.env.PORT);
const PORT = Number.isInteger(requestedPort) && requestedPort > 0 ? requestedPort : 5173;
const UPSTREAM = new URL(process.env.MOODLE_ORIGIN || 'https://moodle2.vegova.si');
const CLIENT_DIR = path.join(ROOT, 'wrapper');
const DATA_DIR = path.join(ROOT, '.wrapper-data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const MESSAGES_FILE = path.join(DATA_DIR, 'messages.json');
const MAX_MESSAGES = 500;
const MAX_BODY_BYTES = 24 * 1024;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_UPLOAD_BYTES = MAX_FILE_BYTES + 2 * 1024 * 1024;

function localOrigin(req) {
  const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  return `${proto}://${req.headers.host || `${HOST}:${PORT}`}`;
}

function rewriteFromUpstream(value, origin) {
  const upstreamHost = UPSTREAM.host;
  const localHost = new URL(origin).host;
  const escapedUpstream = UPSTREAM.origin.replaceAll('/', '\\/');
  const escapedLocal = origin.replaceAll('/', '\\/');

  return String(value)
    .split(escapedUpstream).join(escapedLocal)
    .split(UPSTREAM.origin).join(origin)
    .split(`//${upstreamHost}`).join(`//${localHost}`)
    .split(`\\/\\/${upstreamHost}`).join(`\\/\\/${localHost}`)
    .split(encodeURIComponent(UPSTREAM.origin)).join(encodeURIComponent(origin));
}

function rewriteToUpstream(value, origin) {
  return String(value).split(origin).join(UPSTREAM.origin);
}

function rewriteSetCookie(cookie) {
  return cookie
    .split(';')
    .filter((part) => {
      const key = part.trim().toLowerCase();
      return key !== 'secure' && !key.startsWith('domain=');
    })
    .join(';');
}

function injectIntoHtml(html) {
  const style = '<link rel="stylesheet" href="/__vegova/client.css">';
  const script = '<script src="/__vegova/client.js" defer></script>';
  let out = html;

  if (/<\/head>/i.test(out)) {
    out = out.replace(/<\/head>/i, `${style}\n</head>`);
  } else {
    out = `${style}\n${out}`;
  }

  if (/<\/body>/i.test(out)) {
    out = out.replace(/<\/body>/i, `${script}\n</body>`);
  } else {
    out = `${out}\n${script}`;
  }

  return out;
}

function isHtml(contentType) {
  return String(contentType || '').toLowerCase().startsWith('text/html');
}

function isRewritable(contentType) {
  const type = String(contentType || '').toLowerCase();
  return (
    type.startsWith('text/html') ||
    type.startsWith('text/css') ||
    type.includes('javascript') ||
    type.startsWith('application/json') ||
    type.includes('xml') ||
    type.includes('svg')
  );
}

function stripHopByHop(headers) {
  delete headers.connection;
  delete headers['keep-alive'];
  delete headers['proxy-authenticate'];
  delete headers['proxy-authorization'];
  delete headers.te;
  delete headers.trailer;
  delete headers.upgrade;
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function isValidAttachment(file) {
  return Boolean(
    file &&
      typeof file.id === 'string' &&
      typeof file.name === 'string' &&
      typeof file.type === 'string' &&
      Number.isFinite(file.size) &&
      file.size >= 0,
  );
}

function sanitizeFileName(name) {
  const clean = String(name || '')
    .replace(/[\r\n\t\\/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  return clean || 'datoteka';
}

function sanitizeMimeType(type) {
  const clean = String(type || '').split(';')[0].trim().toLowerCase();
  return /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(clean) ? clean : 'application/octet-stream';
}

function attachmentPath(id) {
  const clean = String(id || '');
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(clean)) return null;
  return path.join(UPLOAD_DIR, clean);
}

function deleteAttachment(id) {
  const filePath = attachmentPath(id);
  if (!filePath) return;
  try {
    fs.rmSync(filePath, { force: true });
  } catch (error) {
    console.error('Could not delete chat attachment:', error.message);
  }
}

function loadMessages() {
  try {
    const parsed = JSON.parse(fs.readFileSync(MESSAGES_FILE, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    const loaded = [];
    for (const message of parsed) {
      if (
        !message ||
        typeof message.id !== 'string' ||
        typeof message.sender !== 'string' ||
        typeof message.text !== 'string' ||
        typeof message.sentAt !== 'number'
      ) {
        continue;
      }
      const clean = {
        id: message.id,
        sender: message.sender,
        text: message.text,
        sentAt: message.sentAt,
      };
      if (isValidAttachment(message.file)) {
        clean.file = {
          id: message.file.id,
          name: sanitizeFileName(message.file.name),
          size: message.file.size,
          type: sanitizeMimeType(message.file.type),
        };
      }
      loaded.push(clean);
    }
    return loaded.slice(-MAX_MESSAGES);
  } catch {
    return [];
  }
}

function saveMessages(messages) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(MESSAGES_FILE, JSON.stringify(messages, null, 2));
}

const messages = loadMessages();

function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (tooLarge) {
        const error = new Error('too_large');
        error.status = 413;
        reject(error);
        return;
      }
      resolve(Buffer.concat(chunks));
    });

    req.on('error', reject);
  });
}

async function readMessagePayload(req) {
  const contentType = String(req.headers['content-type'] || '');

  if (contentType.toLowerCase().startsWith('multipart/form-data')) {
    const raw = await readBody(req, MAX_UPLOAD_BYTES);
    let form;
    try {
      form = await new Request('http://localhost/__vegova/api/messages', {
        method: 'POST',
        headers: { 'content-type': contentType },
        body: raw,
      }).formData();
    } catch {
      const error = new Error('bad_form');
      error.status = 400;
      throw error;
    }
    const file = form.get('file');
    return {
      sender: String(form.get('sender') || ''),
      text: String(form.get('text') || ''),
      file:
        file && typeof file === 'object' && typeof file.arrayBuffer === 'function' && typeof file.name === 'string'
          ? file
          : null,
    };
  }

  const raw = await readBody(req, MAX_BODY_BYTES);
  let payload;
  try {
    payload = JSON.parse(raw.toString('utf8') || '{}');
  } catch {
    const error = new Error('bad_json');
    error.status = 400;
    throw error;
  }
  return {
    sender: String(payload.sender || ''),
    text: String(payload.text || ''),
    file: null,
  };
}

async function handleMessagesApi(req, res) {
  if (req.method === 'GET') {
    sendJson(res, 200, { messages });
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    sendJson(res, 405, { error: 'method_not_allowed' });
    return;
  }

  let payload;
  try {
    payload = await readMessagePayload(req);
  } catch (error) {
    sendJson(res, error.status || 400, { error: error.message || 'bad_request' });
    return;
  }

  const sender = payload.sender.trim().slice(0, 120) || 'Uporabnik';
  const text = payload.text.replace(/\r\n?/g, '\n').trim().slice(0, 2000);

  let attachment = null;
  if (payload.file) {
    if (payload.file.size > MAX_FILE_BYTES) {
      sendJson(res, 413, { error: 'file_too_large' });
      return;
    }
    let data;
    try {
      data = Buffer.from(await payload.file.arrayBuffer());
    } catch {
      sendJson(res, 400, { error: 'bad_file' });
      return;
    }
    if (data.length > MAX_FILE_BYTES) {
      sendJson(res, 413, { error: 'file_too_large' });
      return;
    }
    const fileId = crypto.randomUUID();
    try {
      fs.mkdirSync(UPLOAD_DIR, { recursive: true });
      fs.writeFileSync(path.join(UPLOAD_DIR, fileId), data);
    } catch (error) {
      console.error('Could not save chat attachment:', error.message);
      sendJson(res, 500, { error: 'storage_failed' });
      return;
    }
    attachment = {
      id: fileId,
      name: sanitizeFileName(payload.file.name),
      size: data.length,
      type: sanitizeMimeType(payload.file.type),
    };
  }

  if (!text && !attachment) {
    sendJson(res, 400, { error: 'empty_message' });
    return;
  }

  const message = {
    id: crypto.randomUUID(),
    sender,
    text,
    sentAt: Date.now(),
  };
  if (attachment) message.file = attachment;

  messages.push(message);
  if (messages.length > MAX_MESSAGES) {
    messages.splice(0, messages.length - MAX_MESSAGES);
  }

  try {
    saveMessages(messages);
  } catch (error) {
    messages.pop();
    if (attachment) deleteAttachment(attachment.id);
    console.error('Could not save messages:', error.message);
    sendJson(res, 500, { error: 'storage_failed' });
    return;
  }

  sendJson(res, 201, { message });
}

function contentDisposition(name) {
  const fallback = String(name).replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'file';
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

function serveAttachment(req, res, id) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    sendJson(res, 405, { error: 'method_not_allowed' });
    return;
  }

  const message = messages.find((item) => item.file && item.file.id === id);
  const filePath = message ? attachmentPath(message.file.id) : null;
  if (!message || !filePath) {
    sendJson(res, 404, { error: 'not_found' });
    return;
  }

  let stats;
  try {
    stats = fs.statSync(filePath);
  } catch {
    sendJson(res, 404, { error: 'not_found' });
    return;
  }
  if (!stats.isFile()) {
    sendJson(res, 404, { error: 'not_found' });
    return;
  }

  res.writeHead(200, {
    'Content-Type': message.file.type || 'application/octet-stream',
    'Content-Length': stats.size,
    'Content-Disposition': contentDisposition(message.file.name),
    'Cache-Control': 'private, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
  });

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  stream.on('error', (error) => {
    console.error('Could not read chat attachment:', error.message);
    res.destroy();
  });
  stream.pipe(res);
}

function serveClientFile(req, res, pathname) {
  const name = pathname === '/__vegova/client.js' ? 'client.js' : 'client.css';
  const filePath = path.join(CLIENT_DIR, name);
  fs.readFile(filePath, (error, data) => {
    if (error) {
      sendJson(res, 404, { error: 'not_found' });
      return;
    }
    res.writeHead(200, {
      'Content-Type': name.endsWith('.css')
        ? 'text/css; charset=utf-8'
        : 'text/javascript; charset=utf-8',
      'Content-Length': data.length,
      'Cache-Control': 'no-store',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

function proxyRequest(req, res) {
  const origin = localOrigin(req);
  const headers = { ...req.headers };

  delete headers.host;
  delete headers.connection;
  delete headers['proxy-connection'];
  delete headers['accept-encoding'];
  headers.host = UPSTREAM.host;
  headers['accept-encoding'] = 'identity';
  headers['user-agent'] = headers['user-agent'] || 'VegovaMoodleWrapper/1.0';

  if (headers.origin) headers.origin = UPSTREAM.origin;
  if (headers.referer) headers.referer = rewriteToUpstream(headers.referer, origin);

  const targetUrl = new URL(req.url || '/', UPSTREAM.origin);
  const transport = targetUrl.protocol === 'https:' ? https : http;

  const upstreamReq = transport.request(
    {
      protocol: targetUrl.protocol,
      hostname: targetUrl.hostname,
      port: targetUrl.port || undefined,
      method: req.method,
      path: `${targetUrl.pathname}${targetUrl.search}`,
      headers,
    },
    (upstreamRes) => {
      const status = upstreamRes.statusCode || 502;
      const responseHeaders = { ...upstreamRes.headers };

      delete responseHeaders['content-security-policy'];
      delete responseHeaders['content-security-policy-report-only'];

      if (responseHeaders['set-cookie']) {
        responseHeaders['set-cookie'] = [].concat(responseHeaders['set-cookie']).map(rewriteSetCookie);
      }
      if (responseHeaders.location) {
        responseHeaders.location = rewriteFromUpstream(responseHeaders.location, origin);
      }

      const contentType = responseHeaders['content-type'];
      const encoding = String(responseHeaders['content-encoding'] || '').toLowerCase();
      const encoded = Boolean(encoding && encoding !== 'identity');
      const rewritable = !encoded && isRewritable(contentType) && req.method !== 'HEAD';

      if (!rewritable) {
        res.writeHead(status, responseHeaders);
        upstreamRes.pipe(res);
        return;
      }

      const chunks = [];
      upstreamRes.on('data', (chunk) => chunks.push(chunk));
      upstreamRes.on('end', () => {
        let text = Buffer.concat(chunks).toString('utf8');
        text = rewriteFromUpstream(text, origin);
        if (isHtml(contentType)) text = injectIntoHtml(text);
        const body = Buffer.from(text, 'utf8');

        stripHopByHop(responseHeaders);
        delete responseHeaders['content-encoding'];
        delete responseHeaders['transfer-encoding'];
        responseHeaders['content-length'] = body.length;

        res.writeHead(status, responseHeaders);
        res.end(body);
      });
    },
  );

  upstreamReq.setTimeout(30000, () => {
    upstreamReq.destroy(new Error('Moodle request timed out'));
  });

  upstreamReq.on('error', (error) => {
    console.error('Moodle proxy error:', error.message);
    if (res.headersSent) {
      res.destroy();
      return;
    }
    const body = Buffer.from(
      '<!doctype html><html lang="sl"><meta charset="utf-8"><title>Napaka | Vegova ovoj</title>' +
        '<body style="font-family:sans-serif;padding:2rem"><h1>Povezava do Moodle ni uspela</h1>' +
        '<p>Preverite internetno povezavo in poskusite znova.</p></body></html>',
    );
    res.writeHead(502, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
    });
    res.end(body);
  });

  req.on('aborted', () => upstreamReq.destroy());
  req.pipe(upstreamReq);
}

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url || '/', `http://${req.headers.host || `${HOST}:${PORT}`}`).pathname;

  if (pathname === '/__vegova/api/messages') {
    void handleMessagesApi(req, res);
    return;
  }

  if (pathname.startsWith('/__vegova/api/attachments/')) {
    let fileId = '';
    try {
      fileId = decodeURIComponent(pathname.slice('/__vegova/api/attachments/'.length));
    } catch {
      fileId = '';
    }
    serveAttachment(req, res, fileId);
    return;
  }

  if (pathname === '/__vegova/client.js' || pathname === '/__vegova/client.css') {
    serveClientFile(req, res, pathname);
    return;
  }

  proxyRequest(req, res);
});

server.listen(PORT, HOST, () => {
  console.log(`Vegova Moodle wrapper: http://${HOST}:${PORT}/`);
  console.log(`Real Moodle upstream: ${UPSTREAM.origin}`);
});
