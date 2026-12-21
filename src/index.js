// Cloudflare Worker version of the Vegova wrapper.
// It proxies Moodle at / and EKM at /ekm, injects wrapper/client.js and
// wrapper/client.css, and serves the shared chat and private-files APIs.
// Messages and file metadata are stored in D1. Files are stored in R2.
const DEFAULT_UPSTREAM = "https://moodle2.vegova.si";
const DEFAULT_EKM_UPSTREAM = "https://ekm.vegova.si";
const EKM_PREFIX = "/ekm";
const MOODLE_COOKIE_PATTERN = /^(moodlesession|moodleid)/i;
const EKM_COOKIE_PATTERN = /^(ch_|chamilo|ekm_|phpsessid$|guid$)/i;
const MAX_MESSAGES = 500;
const MAX_BODY_BYTES = 24 * 1024;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_UPLOAD_BYTES = MAX_FILE_BYTES + 2 * 1024 * 1024;
const MAX_PRIVATE_FILE_BYTES = 25 * 1024 * 1024;
const MAX_PRIVATE_UPLOAD_BYTES = MAX_PRIVATE_FILE_BYTES + 2 * 1024 * 1024;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function errorJson(error, status = 400) {
  return json({ error }, status);
}

function sanitizeFileName(name) {
  const clean = String(name || "")
    .replace(/[\r\n\t\\/]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
  return clean || "datoteka";
}

function sanitizeMimeType(type) {
  const clean = String(type || "").split(";")[0].trim().toLowerCase();
  return /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(clean)
    ? clean
    : "application/octet-stream";
}

function isValidFileId(id) {
  return /^[a-f0-9-]{36}$/i.test(String(id || ""));
}

function contentDisposition(name) {
  const fallback =
    String(name).replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_") || "file";
  const encoded = encodeURIComponent(name).replace(/[!'()*]/g, (char) =>
    "%" + char.charCodeAt(0).toString(16).toUpperCase(),
  );
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

function isHtml(contentType) {
  return String(contentType || "").toLowerCase().startsWith("text/html");
}

function isCss(contentType) {
  return String(contentType || "").toLowerCase().startsWith("text/css");
}

function isRewritable(contentType) {
  const type = String(contentType || "").toLowerCase();
  return (
    type.startsWith("text/html") ||
    type.startsWith("text/css") ||
    type.includes("javascript") ||
    type.startsWith("application/json") ||
    type.includes("xml") ||
    type.includes("svg")
  );
}

function rewriteFromUpstream(value, upstream, localBase) {
  const upstreamHost = upstream.host;
  const localUrl = new URL(localBase);
  const localHost = localUrl.host;
  const localPrefix = localUrl.pathname.replace(/\/$/, "");
  const escapedUpstream = upstream.origin.replaceAll("/", "\\/");
  const escapedLocal = localBase.replaceAll("/", "\\/");
  const escapedHostPrefix = `${localHost}${localPrefix}`.replaceAll("/", "\\/");

  return String(value)
    .split(escapedUpstream).join(escapedLocal)
    .split(upstream.origin).join(localBase)
    .split(`//${upstreamHost}`).join(`//${localHost}${localPrefix}`)
    .split(`\\/\\/${upstreamHost}`).join(`\\/\\/${escapedHostPrefix}`)
    .split(encodeURIComponent(upstream.origin)).join(encodeURIComponent(localBase));
}

function rewriteToUpstream(value, upstream, localBase) {
  return String(value).split(localBase).join(upstream.origin);
}

function prefixRootRelative(value, prefix) {
  if (!prefix) return value;
  const attrPattern =
    /(\b(?:href|src|action|poster|formaction|data-src|data-url|data-href|data-action)\s*=\s*["'])\/(?!\/|ekm\/)([^"']*)(["'])/gi;
  let output = String(value).replace(
    attrPattern,
    (_match, before, rest, after) => `${before}${prefix}/${rest}${after}`,
  );
  const urlPattern = /url\(\s*(["']?)\/(?!\/|ekm\/)([^"')]*)\1\s*\)/gi;
  output = output.replace(
    urlPattern,
    (_match, quote, rest) => `url(${quote}${prefix}/${rest}${quote})`,
  );
  return output;
}

function rewriteLocation(value, upstream, localBase, prefix) {
  let output = rewriteFromUpstream(value, upstream, localBase);
  if (
    prefix &&
    output.startsWith("/") &&
    !output.startsWith("//") &&
    !output.startsWith(`${prefix}/`) &&
    output !== prefix
  ) {
    output = `${prefix}${output}`;
  }
  return output;
}

function cookieName(value) {
  const text = String(value || "");
  const eq = text.indexOf("=");
  return (eq === -1 ? text : text.slice(0, eq)).trim();
}

function filterRequestCookies(value, site) {
  const pattern = site === "ekm" ? MOODLE_COOKIE_PATTERN : EKM_COOKIE_PATTERN;
  const kept = String(value || "")
    .split(";")
    .filter((part) => {
      const name = cookieName(part);
      return Boolean(name) && !pattern.test(name);
    })
    .map((part) => part.trim());
  return kept.join("; ");
}

function rewriteSetCookie(cookie) {
  return cookie
    .split(";")
    .filter((part) => !part.trim().toLowerCase().startsWith("domain="))
    .join(";");
}

function injectIntoHtml(html) {
  const style = '<link rel="stylesheet" href="/__vegova/client.css">';
  const script = '<script src="/__vegova/client.js" defer></script>';
  let output = html;

  if (/<\/head>/i.test(output)) {
    output = output.replace(/<\/head>/i, `${style}\n</head>`);
  } else {
    output = `${style}\n${output}`;
  }

  if (/<\/body>/i.test(output)) {
    output = output.replace(/<\/body>/i, `${script}\n</body>`);
  } else {
    output = `${output}\n${script}`;
  }

  return output;
}

async function handleMessages(request, env) {
  if (request.method === "GET") {
    const result = await env.DB.prepare(
      "SELECT id, sender, text, sent_at, file_id, file_name, file_size, file_type FROM messages ORDER BY sent_at ASC, rowid ASC",
    ).all();

    const messages = (result.results || []).map((row) => {
      const message = {
        id: row.id,
        sender: row.sender,
        text: row.text,
        sentAt: row.sent_at,
      };
      if (row.file_id) {
        message.file = {
          id: row.file_id,
          name: row.file_name,
          size: row.file_size,
          type: row.file_type,
        };
      }
      return message;
    });

    return json({ messages });
  }

  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "method_not_allowed" }), {
      status: 405,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Allow: "GET, POST",
        "Cache-Control": "no-store",
      },
    });
  }

  const contentType = request.headers.get("content-type") || "";
  const isMultipart = contentType.toLowerCase().startsWith("multipart/form-data");
  const limit = isMultipart ? MAX_UPLOAD_BYTES : MAX_BODY_BYTES;
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > limit) return errorJson("too_large", 413);

  let raw;
  try {
    raw = await request.arrayBuffer();
  } catch {
    return errorJson("bad_request", 400);
  }
  if (raw.byteLength > limit) return errorJson("too_large", 413);

  let sender = "";
  let text = "";
  let file = null;

  if (isMultipart) {
    try {
      const form = await new Request(request.url, {
        method: "POST",
        headers: { "content-type": contentType },
        body: raw,
      }).formData();
      sender = String(form.get("sender") || "");
      text = String(form.get("text") || "");
      const candidate = form.get("file");
      if (
        candidate &&
        typeof candidate.arrayBuffer === "function" &&
        typeof candidate.name === "string"
      ) {
        file = candidate;
      }
    } catch {
      return errorJson("bad_form", 400);
    }
  } else {
    try {
      const payload = JSON.parse(new TextDecoder().decode(raw) || "{}");
      sender = String(payload.sender || "");
      text = String(payload.text || "");
    } catch {
      return errorJson("bad_json", 400);
    }
  }

  sender = sender.trim().slice(0, 120) || "Uporabnik";
  text = text.replace(/\r\n?/g, "\n").trim().slice(0, 2000);

  if (file && file.size > MAX_FILE_BYTES) return errorJson("file_too_large", 413);
  if (!text && !file) return errorJson("empty_message", 400);

  const messageId = crypto.randomUUID();
  const fileId = file ? crypto.randomUUID() : null;
  let attachment = null;

  if (file) {
    let bytes;
    try {
      bytes = await file.arrayBuffer();
    } catch {
      return errorJson("bad_file", 400);
    }
    if (bytes.byteLength > MAX_FILE_BYTES) return errorJson("file_too_large", 413);

    attachment = {
      id: fileId,
      name: sanitizeFileName(file.name),
      size: bytes.byteLength,
      type: sanitizeMimeType(file.type),
    };

    try {
      await env.UPLOADS.put(`chat/${fileId}`, bytes, {
        httpMetadata: { contentType: attachment.type },
        customMetadata: { originalName: attachment.name },
      });
    } catch (error) {
      console.error("Could not save chat attachment:", error);
      return errorJson("storage_failed", 500);
    }
  }

  const sentAt = Date.now();
  try {
    await env.DB.prepare(
      "INSERT INTO messages (id, sender, text, sent_at, file_id, file_name, file_size, file_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(
        messageId,
        sender,
        text,
        sentAt,
        attachment?.id || null,
        attachment?.name || null,
        attachment?.size ?? null,
        attachment?.type || null,
      )
      .run();
  } catch (error) {
    if (fileId) await env.UPLOADS.delete(`chat/${fileId}`).catch(() => {});
    console.error("Could not save message:", error);
    return errorJson("storage_failed", 500);
  }

  // Keep the same 500-message history limit as the original Node server.
  try {
    const obsolete = await env.DB.prepare(
      "SELECT id, file_id FROM messages ORDER BY sent_at DESC, rowid DESC LIMIT -1 OFFSET ?",
    )
      .bind(MAX_MESSAGES)
      .all();

    if (obsolete.results?.length) {
      await env.DB.batch(
        obsolete.results.map((row) =>
          env.DB.prepare("DELETE FROM messages WHERE id = ?").bind(row.id),
        ),
      );
      await Promise.all(
        obsolete.results
          .filter((row) => row.file_id)
          .map((row) => env.UPLOADS.delete(`chat/${row.file_id}`)),
      );
    }
  } catch (error) {
    // A failed cleanup should not make a successfully stored message appear failed.
    console.error("Could not prune old messages:", error);
  }

  const message = {
    id: messageId,
    sender,
    text,
    sentAt,
    ...(attachment ? { file: attachment } : {}),
  };
  return json({ message }, 201);
}

async function handleAttachment(request, env, fileId) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(JSON.stringify({ error: "method_not_allowed" }), {
      status: 405,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Allow: "GET, HEAD",
        "Cache-Control": "no-store",
      },
    });
  }

  if (!isValidFileId(fileId)) return errorJson("not_found", 404);

  const row = await env.DB.prepare(
    "SELECT file_id, file_name, file_size, file_type FROM messages WHERE file_id = ? LIMIT 1",
  )
    .bind(fileId)
    .first();

  if (!row) return errorJson("not_found", 404);

  const object = await env.UPLOADS.get(`chat/${fileId}`);
  if (!object) return errorJson("not_found", 404);

  const headers = new Headers({
    "Content-Type": row.file_type || "application/octet-stream",
    "Content-Disposition": contentDisposition(row.file_name || "file"),
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  });
  if (row.file_size != null) headers.set("Content-Length", String(row.file_size));

  return new Response(request.method === "HEAD" ? null : object.body, {
    status: 200,
    headers,
  });
}

function sanitizeOwner(owner) {
  const clean = String(owner || "").trim();
  return /^[a-zA-Z0-9:_-]{1,120}$/.test(clean) ? clean : "";
}

function serializeFileRow(row) {
  return {
    id: row.id,
    name: row.name,
    size: row.size,
    type: row.type,
    addedAt: row.added_at,
  };
}

async function handleFiles(request, env) {
  if (request.method === "GET") {
    const url = new URL(request.url);
    const owner = sanitizeOwner(url.searchParams.get("owner"));
    if (!owner) return errorJson("bad_owner", 400);

    const result = await env.DB.prepare(
      "SELECT id, name, size, type, added_at FROM files WHERE owner = ? ORDER BY added_at DESC, rowid DESC",
    )
      .bind(owner)
      .all();
    return json({ files: (result.results || []).map(serializeFileRow) });
  }

  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "method_not_allowed" }), {
      status: 405,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Allow: "GET, POST",
        "Cache-Control": "no-store",
      },
    });
  }

  const contentType = request.headers.get("content-type") || "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    return errorJson("bad_form", 400);
  }

  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > MAX_PRIVATE_UPLOAD_BYTES) return errorJson("file_too_large", 413);

  let raw;
  try {
    raw = await request.arrayBuffer();
  } catch {
    return errorJson("bad_request", 400);
  }
  if (raw.byteLength > MAX_PRIVATE_UPLOAD_BYTES) return errorJson("file_too_large", 413);

  let owner = "";
  let file = null;
  try {
    const form = await new Request(request.url, {
      method: "POST",
      headers: { "content-type": contentType },
      body: raw,
    }).formData();
    owner = sanitizeOwner(form.get("owner"));
    const candidate = form.get("file");
    if (
      candidate &&
      typeof candidate.arrayBuffer === "function" &&
      typeof candidate.name === "string"
    ) {
      file = candidate;
    }
  } catch {
    return errorJson("bad_form", 400);
  }

  if (!owner) return errorJson("bad_owner", 400);
  if (!file) return errorJson("empty_file", 400);
  if (file.size > MAX_PRIVATE_FILE_BYTES) return errorJson("file_too_large", 413);

  let bytes;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    return errorJson("bad_file", 400);
  }
  if (bytes.byteLength > MAX_PRIVATE_FILE_BYTES) return errorJson("file_too_large", 413);

  const stored = {
    id: crypto.randomUUID(),
    name: sanitizeFileName(file.name),
    size: bytes.byteLength,
    type: sanitizeMimeType(file.type),
    addedAt: Date.now(),
  };

  try {
    await env.UPLOADS.put(`files/${stored.id}`, bytes, {
      httpMetadata: { contentType: stored.type },
      customMetadata: { originalName: stored.name },
    });
  } catch (error) {
    console.error("Could not save private file:", error);
    return errorJson("storage_failed", 500);
  }

  try {
    await env.DB.prepare(
      "INSERT INTO files (id, owner, name, size, type, added_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
      .bind(
        stored.id,
        owner,
        stored.name,
        stored.size,
        stored.type,
        stored.addedAt,
      )
      .run();
  } catch (error) {
    await env.UPLOADS.delete(`files/${stored.id}`).catch(() => {});
    console.error("Could not save private file record:", error);
    return errorJson("storage_failed", 500);
  }

  return json({ file: stored }, 201);
}

async function handleFilesMove(request, env) {
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "method_not_allowed" }), {
      status: 405,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Allow: "POST",
        "Cache-Control": "no-store",
      },
    });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return errorJson("bad_json", 400);
  }

  const from = sanitizeOwner(payload && payload.from);
  const to = sanitizeOwner(payload && payload.to);
  if (!from || !to) return errorJson("bad_owner", 400);
  if (!from.startsWith("browser:") || !to.startsWith("moodle-user:")) {
    return errorJson("bad_move", 400);
  }

  try {
    const result = await env.DB.prepare("UPDATE files SET owner = ? WHERE owner = ?")
      .bind(to, from)
      .run();
    return json({ moved: result.meta?.changes ?? 0 });
  } catch (error) {
    console.error("Could not move private files:", error);
    return errorJson("storage_failed", 500);
  }
}

async function handleFileItem(request, env, fileId) {
  const url = new URL(request.url);
  const owner = sanitizeOwner(url.searchParams.get("owner"));
  if (!owner) return errorJson("bad_owner", 400);
  if (!isValidFileId(fileId)) return errorJson("not_found", 404);

  if (request.method === "DELETE") {
    const row = await env.DB.prepare(
      "SELECT id FROM files WHERE id = ? AND owner = ? LIMIT 1",
    )
      .bind(fileId, owner)
      .first();
    if (!row) return errorJson("not_found", 404);

    try {
      await env.DB.prepare("DELETE FROM files WHERE id = ? AND owner = ?")
        .bind(fileId, owner)
        .run();
    } catch (error) {
      console.error("Could not delete private file record:", error);
      return errorJson("storage_failed", 500);
    }
    await env.UPLOADS.delete(`files/${fileId}`).catch(() => {});
    return json({ deleted: true });
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(JSON.stringify({ error: "method_not_allowed" }), {
      status: 405,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Allow: "GET, HEAD, DELETE",
        "Cache-Control": "no-store",
      },
    });
  }

  const row = await env.DB.prepare(
    "SELECT id, name, size, type FROM files WHERE id = ? AND owner = ? LIMIT 1",
  )
    .bind(fileId, owner)
    .first();
  if (!row) return errorJson("not_found", 404);

  const object = await env.UPLOADS.get(`files/${fileId}`);
  if (!object) return errorJson("not_found", 404);

  const headers = new Headers({
    "Content-Type": row.type || "application/octet-stream",
    "Content-Disposition": contentDisposition(row.name || "file"),
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  if (row.size != null) headers.set("Content-Length", String(row.size));

  return new Response(request.method === "HEAD" ? null : object.body, {
    status: 200,
    headers,
  });
}

async function proxyUpstream(request, env, upstream, prefix = "") {
  const incomingUrl = new URL(request.url);
  const origin = incomingUrl.origin;
  const localBase = origin + prefix;
  const upstreamPath = prefix
    ? incomingUrl.pathname.slice(prefix.length) || "/"
    : incomingUrl.pathname;
  const targetUrl = new URL(`${upstreamPath}${incomingUrl.search}`, upstream.origin);

  const site = prefix === EKM_PREFIX ? "ekm" : "moodle";
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete("host");
  requestHeaders.delete("connection");
  requestHeaders.delete("proxy-connection");
  requestHeaders.delete("accept-encoding");
  if (requestHeaders.has("cookie")) {
    const filtered = filterRequestCookies(requestHeaders.get("cookie"), site);
    if (filtered) requestHeaders.set("cookie", filtered);
    else requestHeaders.delete("cookie");
  }
  if (requestHeaders.has("origin")) requestHeaders.set("origin", upstream.origin);
  if (requestHeaders.has("referer")) {
    requestHeaders.set(
      "referer",
      rewriteToUpstream(requestHeaders.get("referer"), upstream, localBase),
    );
  }
  if (!requestHeaders.has("user-agent")) {
    requestHeaders.set("user-agent", "VegovaMoodleWrapper/1.0");
  }

  const init = {
    method: request.method,
    headers: requestHeaders,
    redirect: "manual",
  };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
  }

  let upstreamResponse;
  try {
    upstreamResponse = await fetch(targetUrl, init);
  } catch (error) {
    console.error(`${upstream.host} proxy error:`, error);
    return new Response(
      '<!doctype html><html lang="sl"><meta charset="utf-8"><title>Napaka | Vegova ovoj</title><body style="font-family:sans-serif;padding:2rem"><h1>Povezava do strežnika ni uspela</h1><p>Preverite internetno povezavo in poskusite znova.</p></body></html>',
      {
        status: 502,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const responseHeaders = new Headers(upstreamResponse.headers);
  responseHeaders.delete("content-security-policy");
  responseHeaders.delete("content-security-policy-report-only");

  const cookies =
    typeof upstreamResponse.headers.getSetCookie === "function"
      ? upstreamResponse.headers.getSetCookie()
      : [];
  if (cookies.length) {
    responseHeaders.delete("set-cookie");
    for (const cookie of cookies) {
      responseHeaders.append("set-cookie", rewriteSetCookie(cookie));
    }
  } else if (responseHeaders.has("set-cookie")) {
    responseHeaders.set(
      "set-cookie",
      rewriteSetCookie(responseHeaders.get("set-cookie")),
    );
  }

  if (responseHeaders.has("location")) {
    responseHeaders.set(
      "location",
      rewriteLocation(responseHeaders.get("location"), upstream, localBase, prefix),
    );
  }

  const contentType = responseHeaders.get("content-type");
  const canRewrite =
    request.method !== "HEAD" &&
    upstreamResponse.body &&
    isRewritable(contentType) &&
    upstreamResponse.status !== 204 &&
    upstreamResponse.status !== 304;

  if (!canRewrite) {
    return new Response(request.method === "HEAD" ? null : upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders,
    });
  }

  let body = await upstreamResponse.text();
  body = rewriteFromUpstream(body, upstream, localBase);
  if (prefix && (isHtml(contentType) || isCss(contentType))) {
    body = prefixRootRelative(body, prefix);
  }
  if (isHtml(contentType)) body = injectIntoHtml(body);

  responseHeaders.delete("content-length");
  responseHeaders.delete("content-encoding");
  responseHeaders.delete("transfer-encoding");

  return new Response(body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    try {
      if (url.pathname === "/__vegova/api/messages") {
        return await handleMessages(request, env);
      }

      if (url.pathname === "/__vegova/api/files") {
        return await handleFiles(request, env);
      }

      if (url.pathname === "/__vegova/api/files/move") {
        return await handleFilesMove(request, env);
      }

      const filesPrefix = "/__vegova/api/files/";
      if (url.pathname.startsWith(filesPrefix)) {
        let fileId = "";
        try {
          fileId = decodeURIComponent(url.pathname.slice(filesPrefix.length));
        } catch {
          return errorJson("not_found", 404);
        }
        return await handleFileItem(request, env, fileId);
      }

      const attachmentPrefix = "/__vegova/api/attachments/";
      if (url.pathname.startsWith(attachmentPrefix)) {
        let fileId = "";
        try {
          fileId = decodeURIComponent(url.pathname.slice(attachmentPrefix.length));
        } catch {
          return errorJson("not_found", 404);
        }
        return await handleAttachment(request, env, fileId);
      }

      if (
        url.pathname === "/__vegova/client.js" ||
        url.pathname === "/__vegova/client.css"
      ) {
        return env.ASSETS.fetch(request);
      }

      if (url.pathname === EKM_PREFIX) {
        return Response.redirect(`${url.origin}${EKM_PREFIX}/${url.search}`, 302);
      }

      if (url.pathname.startsWith(`${EKM_PREFIX}/`)) {
        const ekmUpstream = new URL(env.EKM_ORIGIN || DEFAULT_EKM_UPSTREAM);
        return await proxyUpstream(request, env, ekmUpstream, EKM_PREFIX);
      }

      const moodleUpstream = new URL(env.MOODLE_ORIGIN || DEFAULT_UPSTREAM);
      return await proxyUpstream(request, env, moodleUpstream, "");
    } catch (error) {
      console.error("Unhandled Worker error:", error);
      return errorJson("internal_error", 500);
    }
  },
};
