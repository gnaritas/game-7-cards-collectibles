const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const SITE = "Game 7 Cards & Collectibles"; // clone of template-v2 (casa-prime lineage, lucky-13 server.js 2026-12-06)
const root = path.join(__dirname, "public");
const PORT = process.env.PORT || 3000;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".webp": "image/webp",
};
const CACHE = {
  ".png": "public, max-age=86400",
  ".jpg": "public, max-age=86400",
  ".jpeg": "public, max-age=86400",
  ".svg": "public, max-age=300",
  ".css": "public, max-age=300",
};
const NOINDEX = { "x-robots-tag": "noindex, nofollow" };
function send(res, code, type, body, extra) {
  const head = Object.assign(
    { "Content-Type": type || "text/html; charset=utf-8" },
    NOINDEX,
    extra || {}
  );
  res.writeHead(code, head);
  res.end(body);
}
function serve404(res) {
  fs.readFile(path.join(root, "404.html"), (e, b) =>
    e ? send(res, 404, "text/html; charset=utf-8", "not found") : send(res, 404, "text/html; charset=utf-8", b)
  );
}
function readBody(req, cap, cb) {
  let d = "";
  req.on("data", (c) => {
    d += c;
    if (d.length > cap) req.destroy();
  });
  req.on("end", () => cb(d));
}
// Brevo relay (HTTP API over 443; SMTP egress dead on Railway).
const MAIL = {
  key: process.env.BREVO_API_KEY || "",
  to: process.env.MAIL_TO || "jarvis+websites@onsmalltalk.com",
  from: process.env.MAIL_FROM || "jarvis+websites@onsmalltalk.com",
};
const MAIL_READY = !!MAIL.key;
function relayMail(subject, text, cb) {
  if (!MAIL_READY) return cb(false, "relay not configured");
  const body = JSON.stringify({
    sender: { email: MAIL.from, name: SITE + " website" },
    to: [{ email: MAIL.to }],
    subject,
    htmlContent: "<pre style=\"font:14px/1.5 monospace;white-space:pre-wrap\">" +
      String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") +
      "</pre>",
    textContent: text,
  });
  const req = https.request(
    {
      hostname: "api.brevo.com",
      path: "/v3/smtp/email",
      method: "POST",
      headers: {
        "accept": "application/json",
        "api-key": MAIL.key,
        "content-type": "application/json",
        "content-length": Buffer.byteLength(body),
      },
    },
    (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          let id = "";
          try { id = JSON.parse(d).messageId || ""; } catch (_) {}
          cb(true, id || "accepted");
        } else {
          cb(false, "brevo " + res.statusCode + " " + d.slice(0, 180));
        }
      });
    }
  );
  req.on("error", (e) => cb(false, String(e && e.message)));
  req.write(body);
  req.end();
}
const server = http.createServer((req, res) => {
  const u = req.url.split("?")[0];
  if (u === "/healthz") return send(res, 200, "application/json; charset=utf-8", "ok\n", { "Cache-Control": "no-store" });
  if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "POST")
    return send(res, 405, "text/plain; charset=utf-8", "method not allowed");
  if (u === "/open") {
    const q = new URLSearchParams((req.url.split("?")[1] || ""));
    const t = q.get("t") || "none";
    const ua = (req.headers["user-agent"] || "").slice(0, 60);
    console.log('OPEN ' + SITE + ' {"t":"' + t + '","ua":"' + ua.replace(/"/g, "'") + '","ts":"' + new Date().toISOString() + '"}');
    return fs.readFile(path.join(root, "pixel.gif"), (e, b) =>
      e ? send(res, 404, "image/gif", "") : send(res, 200, "image/gif", b, { "Cache-Control": "no-store" })
    );
  }
  if (u === "/pixel.gif") {
    return fs.readFile(path.join(root, "pixel.gif"), (e, b) =>
      e ? send(res, 404, "image/gif", "") : send(res, 200, "image/gif", b, { "Cache-Control": "no-store" })
    );
  }
  if (u.startsWith("/assets/")) {
    const f = path.normalize(path.join(root, u));
    if (!f.startsWith(path.join(root, "assets"))) return send(res, 403, "text/plain; charset=utf-8", "forbidden");
    return fs.readFile(f, (e, b) =>
      e ? serve404(res) : send(res, 200, TYPES[path.extname(f).toLowerCase()] || "application/octet-stream", b, { "Cache-Control": CACHE[path.extname(f).toLowerCase()] || "public, max-age=60" })
    );
  }
  if (u === "/contact" && req.method === "POST") {
    return readBody(req, 20000, (d) => {
      const p = new URLSearchParams(d);
      const name = (p.get("name") || "").slice(0, 120);
      const phone = (p.get("phone") || "").slice(0, 60);
      const email = (p.get("email") || "").slice(0, 160);
      const message = (p.get("message") || "").slice(0, 4000);
      if (!name || !message) {
        return send(res, 400, "text/plain; charset=utf-8", "name and message required");
      }
      const text =
        "New message from " + SITE + " website\n\n" +
        "Name: " + name + "\n" +
        "Phone: " + (phone || "-") + "\n" +
        "Email: " + (email || "-") + "\n\n" +
        message + "\n";
      console.log('CONTACT ' + SITE + ' {"name":"' + name.replace(/"/g, "'") + '","phone":"' + phone.replace(/"/g, "'") + '","email":"' + email.replace(/"/g, "'") + '","ts":"' + new Date().toISOString() + '"}');
      return relayMail("New message from " + SITE + " website", text, (ok, info) => {
        if (ok) {
          console.log("MAILSENT " + SITE + " " + info);
          res.writeHead(303, { Location: "/thanks" });
          return res.end();
        }
        console.log("MAILERR " + SITE + " " + info);
        send(res, 502, "text/html; charset=utf-8",
          "<!doctype html><meta charset=utf-8><title>Couldn't send</title><body style='font:16px system-ui;max-width:40rem;margin:10vh auto'><h1>Couldn't send just now</h1><p>Please try again, or call the shop directly.</p><p><a href='/contact'>Back to the form</a></p></body>");
      });
    });
  }
  let f = path.normalize(path.join(root, u === "/" ? "/index.html" : u));
  if (!f.startsWith(root)) return send(res, 403, "text/plain; charset=utf-8", "forbidden");
  fs.readFile(f, (e, b) => {
    if (e) {
      if (!path.extname(f)) {
        return fs.readFile(f + ".html", (e2, b2) =>
          e2 ? serve404(res) : send(res, 200, "text/html; charset=utf-8", b2, { "Cache-Control": "public, max-age=60" })
        );
      }
      return serve404(res);
    }
    send(res, 200, TYPES[path.extname(f).toLowerCase()] || "application/octet-stream", b, { "Cache-Control": CACHE[path.extname(f).toLowerCase()] || "public, max-age=60" });
  });
});
server.listen(PORT, () => console.log(SITE + " listening on " + PORT));
