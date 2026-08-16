// Repro for cloudflare/agents#2118 (client half).
//
// A server rejects every WebSocket upgrade with 404, the way a parent agent's
// onBeforeSubAgent rejection surfaces to the client. A partysocket
// ReconnectingWebSocket points at it. We log the synthesized close code,
// whether agents' isTerminalCloseEvent would treat it as final, and whether
// the retries ever stop.
import { createServer } from "node:http";
import { WebSocket as NodeWebSocket } from "ws";
import ReconnectingWebSocket from "partysocket/ws";

// Same classification as agents' isTerminalCloseEvent (packages/agents/src/client.ts:32-34).
const isTerminalCloseEvent = (e) => e.code === 1008 || (e.code >= 4000 && e.code <= 4999);

let upgradeAttempts = 0;
let tcpConnections = 0;
const server = createServer((_req, res) => {
	res.writeHead(404).end("not found");
});
server.on("connection", () => {
	tcpConnections += 1;
});
server.on("upgrade", (_req, socket) => {
	upgradeAttempts += 1;
	socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
	socket.destroy();
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;

const closes = [];
const ws = new ReconnectingWebSocket(`ws://127.0.0.1:${port}/agents/parent/sub`, [], {
	WebSocket: NodeWebSocket,
	minReconnectionDelay: 50,
	maxReconnectionDelay: 300,
});
ws.addEventListener("close", (e) => {
	closes.push({ code: e.code, reason: e.reason, terminal: isTerminalCloseEvent(e) });
});
const errorMessages = new Set();
ws.addEventListener("error", (e) => {
	errorMessages.add(String(e?.error?.message ?? e?.message ?? "unknown"));
});

await new Promise((resolve) => setTimeout(resolve, 5000));

console.log("tcp connections reaching server:", tcpConnections);
console.log("rejected upgrade attempts in 5s:", upgradeAttempts);
console.log("client error messages:", [...errorMessages]);
console.log("close events seen by client:", closes.length);
console.log("distinct close codes:", [...new Set(closes.map((c) => c.code))]);
console.log("any close classified terminal:", closes.some((c) => c.terminal));
console.log("client retryCount:", ws.retryCount);
console.log("verdict:", upgradeAttempts > 3 && !closes.some((c) => c.terminal)
	? "retries forever, nothing terminal ever surfaces"
	: "stopped or surfaced a terminal close");

ws.close();
server.close();
