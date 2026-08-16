// Live repro for cloudflare/agents#2118.
//
// Any WebSocket upgrade is rejected with a plain 404 Response. This is the
// same shape a parent Agent produces when `onBeforeSubAgent` returns a
// Response: the rejection happens before the upgrade, so the client sees a
// failed handshake, never a WebSocket close frame.
const PAGE = /* html */ `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>agents#2118 repro</title>
<style>
  body { font: 15px/1.5 system-ui, sans-serif; max-width: 44rem; margin: 3rem auto; padding: 0 1rem; color: #222; }
  h1 { font-size: 1.2rem; }
  code { background: #f0f0f0; padding: 0.1em 0.3em; border-radius: 4px; }
  table { border-collapse: collapse; margin: 1rem 0; }
  td { padding: 0.25rem 0.75rem 0.25rem 0; }
  td:first-child { color: #666; }
  #verdict { font-weight: 600; padding: 0.6rem 0.8rem; border-radius: 6px; background: #f5f5f5; }
  #verdict.bad { background: #fdecec; color: #9f1d1d; }
  #log { font: 12px/1.6 ui-monospace, monospace; background: #f8f8f8; border-radius: 6px; padding: 0.6rem 0.8rem; height: 12rem; overflow-y: auto; white-space: pre; }
  a { color: inherit; }
</style>
</head>
<body>
<h1>cloudflare/agents#2118: rejected sub-agent connection retries forever</h1>
<p>
This page connects partysocket (the reconnection client <code>agents</code> uses) to a
WebSocket endpoint on this worker that rejects every upgrade with 404, the way a parent
agent's <code>onBeforeSubAgent</code> rejection surfaces to the client. Each failed
handshake becomes a made-up close event with <b>code 1000</b>, which
<code>isTerminalCloseEvent</code> (only 1008 and 4000-4999 are final) lets retry forever.
<code>connectionError</code> would never be set, so an app can never show an error.
</p>
<p><a href="https://github.com/cloudflare/agents/issues/2118">Issue</a> ·
<a href="https://github.com/urjitc/agents-2118-repro">Source</a></p>
<table>
  <tr><td>endpoint</td><td><code id="endpoint"></code></td></tr>
  <tr><td>HTTP probe of endpoint</td><td id="probe">…</td></tr>
  <tr><td>elapsed</td><td id="elapsed">0s</td></tr>
  <tr><td>rejected attempts</td><td id="attempts">0</td></tr>
  <tr><td>close codes seen</td><td id="codes">none</td></tr>
  <tr><td>any close terminal</td><td id="terminal">no</td></tr>
</table>
<p id="verdict">connecting…</p>
<div id="log"></div>
<p><button id="stop">Stop retrying</button> (the client never stops on its own)</p>
<script type="module">
import ReconnectingWebSocket from "https://esm.sh/partysocket@1.3.0/ws";

// Copied from agents' isTerminalCloseEvent (packages/agents/src/client.ts:32-34).
const isTerminal = (e) => e.code === 1008 || (e.code >= 4000 && e.code <= 4999);

const $ = (id) => document.getElementById(id);
const wsUrl = location.origin.replace(/^http/, "ws") + "/agents/parent/sub";
$("endpoint").textContent = wsUrl;
fetch("/agents/parent/sub").then(
  (r) => { $("probe").textContent = "HTTP " + r.status + " (server is up and rejecting)"; },
  () => { $("probe").textContent = "unreachable"; },
);

const started = Date.now();
const codes = new Set();
let attempts = 0;
let anyTerminal = false;

const log = (line) => {
  const el = $("log");
  el.textContent += new Date().toISOString().slice(11, 19) + " " + line + "\\n";
  el.scrollTop = el.scrollHeight;
};

const ws = new ReconnectingWebSocket(wsUrl, [], {
  minReconnectionDelay: 500,
  maxReconnectionDelay: 2000,
});
ws.addEventListener("close", (e) => {
  attempts += 1;
  codes.add(e.code);
  anyTerminal ||= isTerminal(e);
  $("attempts").textContent = String(attempts);
  $("codes").textContent = [...codes].join(", ");
  $("terminal").textContent = anyTerminal ? "yes" : "no";
  log("close code=" + e.code + " terminal=" + isTerminal(e) + " retryCount=" + ws.retryCount);
  if (attempts >= 5 && !anyTerminal) {
    const v = $("verdict");
    v.className = "bad";
    v.textContent = "Bug reproduced: every failed handshake surfaces as close 1000, " +
      "never terminal, so the client retries forever and connectionError is never set.";
  }
});
ws.addEventListener("error", () => log("error: handshake rejected (HTTP 404, no upgrade)"));

setInterval(() => { $("elapsed").textContent = Math.round((Date.now() - started) / 1000) + "s"; }, 1000);
$("stop").onclick = () => { ws.close(); log("stopped manually"); };
</script>
</body>
</html>`;

export default {
	fetch(request) {
		if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
			return new Response("Chat thread not found", { status: 404 });
		}

		const url = new URL(request.url);
		if (url.pathname === "/") {
			return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8" } });
		}

		return new Response("not found", { status: 404 });
	},
};
