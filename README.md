# agents-2118-repro

Minimal reproduction for [cloudflare/agents#2118](https://github.com/cloudflare/agents/issues/2118): a rejected sub-agent WebSocket connection retries forever and the client never surfaces an error.

**Live demo:** https://agents-2118-repro.chakrabortyurjit.workers.dev

## The bug

When a parent agent rejects a sub-agent WebSocket connection (e.g. `onBeforeSubAgent` returns a 404), the rejection happens before the upgrade, so the client sees a failed HTTP handshake instead of a WebSocket close frame. partysocket turns that into a made-up close event with code 1000. `isTerminalCloseEvent` in `agents` only treats 1008 and 4000-4999 as final, so the client retries forever and `connectionError` is never set. The app has no way to show an error.

## Reproduce in the browser

Open the live demo. It connects partysocket (the reconnection client `agents` uses) to an endpoint on the same worker that rejects every upgrade with 404. Watch the counters: every failed handshake shows up as close code 1000, none are terminal, and the retries never stop.

## Reproduce locally

```
npm install
node repro.mjs
```

Starts a local server that rejects upgrades with 404, points partysocket at it for 5 seconds, and prints what the client observed:

```
tcp connections reaching server: 21
rejected upgrade attempts in 5s: 21
client error messages: [ 'Unexpected server response: 404' ]
close events seen by client: 21
distinct close codes: [ 1000 ]
any close classified terminal: false
client retryCount: 21
verdict: retries forever, nothing terminal ever surfaces
```

## Files

- `repro.mjs` - local Node reproduction, no Cloudflare account needed
- `worker.mjs` - the deployed demo: rejects WebSocket upgrades with 404 and serves the demo page
- `wrangler.jsonc` - deploy with `npx wrangler deploy`

Versions: `agents@0.19.0` (same behavior on main), `partysocket@1.3.0`.
