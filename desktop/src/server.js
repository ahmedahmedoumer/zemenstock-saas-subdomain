"use strict";

const fs = require("node:fs");
const path = require("node:path");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

/** Set by the browser part for its own address, and wrong or private on the way to the server. */
const LEFT_OUT = /^(origin|referer|cookie|host|connection|content-length|sec-.*)$/i;

function policy(addresses) {
  const images = [...new Set(addresses.map((address) => new URL(address).origin))].join(" ");
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https: ${images}`,
    "font-src 'self' data:",
    "media-src 'self' data: blob:",
    "connect-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * Answers every request of the page: its own files from the installed app, and the two servers under
 * /__api and /__auth. The page itself cannot reach any other address.
 */
function createServer({ folder, apiUrl, authUrl, send, token }) {
  const root = path.resolve(folder);
  const headers = { "Content-Security-Policy": policy([apiUrl, authUrl]), "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };

  async function forward(request, base, rest, auth) {
    const out = new Headers();
    for (const [name, value] of request.headers) if (!LEFT_OUT.test(name)) out.set(name, value);
    if (auth) {
      // The sign-in service knows the phone and the computer by this name.
      out.set("expo-origin", "zemenstock://");
      const known = token();
      if (known && !out.has("authorization")) out.set("authorization", `Bearer ${known}`);
    }
    const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
    try {
      const answer = await send(`${base}/${rest}`, { method: request.method, headers: out, body, credentials: "omit", cache: "no-store", signal: request.signal });
      const back = new Headers(answer.headers);
      // The body arrives here already unpacked.
      for (const name of ["content-encoding", "content-length", "set-cookie"]) back.delete(name);
      return new Response(answer.status === 204 || answer.status === 304 ? null : answer.body, { status: answer.status, headers: back });
    } catch {
      return Response.error();
    }
  }

  function file(pathname) {
    const wanted = path.resolve(root, `.${pathname}`);
    const inside = wanted === root || wanted.startsWith(root + path.sep);
    const extension = path.extname(wanted).toLowerCase();
    if (inside && TYPES[extension] && fs.existsSync(wanted)) return { path: wanted, type: TYPES[extension] };
    // A page of the app, such as /sales/new, is drawn by the one HTML file.
    return extension && TYPES[extension] ? null : { path: path.join(root, "index.html"), type: TYPES[".html"] };
  }

  return async function handle(request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/__api/")) return forward(request, apiUrl, url.pathname.slice(7) + url.search, false);
    if (url.pathname.startsWith("/__auth/")) return forward(request, authUrl, url.pathname.slice(8) + url.search, true);
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return new Response("Bad request", { status: 400 });
    }
    const found = file(pathname);
    if (!found) return new Response("Not found", { status: 404, headers });
    return new Response(await fs.promises.readFile(found.path), { headers: { ...headers, "Content-Type": found.type } });
  };
}

module.exports = { createServer };
