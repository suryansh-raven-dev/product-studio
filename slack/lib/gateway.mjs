// The one way out for the recording browsers. Every request a page makes, framed pages,
// pictures, scripts and redirects included, comes through this small proxy, which looks the
// name up itself, refuses private addresses (unless an admin listed the app) and connects to
// the very address it checked, so a name cannot change its answer in between.
import { createServer, request } from "node:http";
import { connect, isIP } from "node:net";
import { lookup } from "node:dns";
import { privateHost, webAddress } from "./browser.mjs";

const REFUSED = "The bot does not open private addresses.";

/** Starts the gateway on this machine only. Resolves { url, close }. find is for tests. */
export async function openGateway(apps = {}, find = lookup) {
  const listed = new Set(
    Object.values(apps).filter((a) => webAddress(a.url)).map((a) => {
      const u = new URL(a.url);
      return `${u.hostname}:${u.port || (u.protocol === "https:" ? 443 : 80)}`;
    })
  );
  // How to reach host:port, or null when it is written as a private address. A name is judged
  // by what it leads to, at the moment of connecting.
  const route = (hostname, port) => {
    const host = hostname.replace(/^\[|\]$/g, "");
    if (listed.has(`${hostname}:${port}`)) return { host, port };
    if (privateHost(hostname)) return null;
    if (isIP(host)) return { host, port };
    const checked = (name, options, done) =>
      find(name, options, (e, found, family) => {
        const all = Array.isArray(found) ? found.map((a) => a.address) : [found];
        if (!e && all.some(privateHost)) e = new Error(REFUSED);
        done(e, found, family);
      });
    return { host, port, lookup: checked };
  };

  const server = createServer((req, res) => {
    const no = (code, why) => (res.headersSent ? res.destroy() : res.writeHead(code, { "content-type": "text/plain" }).end(why));
    const u = webAddress(req.url) && new URL(req.url);
    const to = u?.protocol === "http:" && route(u.hostname, Number(u.port || 80));
    if (!to) return no(403, REFUSED);
    const headers = { ...req.headers };
    delete headers["proxy-connection"];
    const out = request({ ...to, method: req.method, path: u.pathname + u.search, headers }, (r) => {
      res.writeHead(r.statusCode, r.headers);
      r.pipe(res);
    });
    out.on("error", (e) => no(e.message === REFUSED ? 403 : 502, e.message));
    res.on("close", () => out.destroy());
    req.pipe(out);
  });
  // https and web sockets: a plain tunnel to the checked address.
  server.on("connect", (req, socket, head) => {
    socket.on("error", () => {});
    const m = req.url.match(/^(.+):(\d+)$/);
    const to = m && route(m[1].toLowerCase(), Number(m[2]));
    if (!to) return socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
    let open = false;
    const out = connect(to, () => {
      open = true;
      socket.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length) out.write(head);
      out.pipe(socket).pipe(out);
    });
    out.on("error", () => (open ? socket.destroy() : socket.end("HTTP/1.1 502 Bad Gateway\r\n\r\n")));
    out.on("close", () => socket.destroy());
    socket.on("close", () => out.destroy());
  });
  await new Promise((ok, fail) => server.once("error", fail).listen(0, "127.0.0.1", ok));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
