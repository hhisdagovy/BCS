import { Client } from "npm:@modelcontextprotocol/sdk@1.32.2/client/index.js";
import { StreamableHTTPClientTransport } from "npm:@modelcontextprotocol/sdk@1.32.2/client/streamableHttp.js";
import { createTradeDeskMcp, hashKey, type Store } from "./trade-desk-mcp.ts";
import { assertEquals } from "jsr:@std/assert@1";

const base = "https://stage.invalid/functions/v1/trade-desk-mcp";
const spy = {id:"10000000-0000-4000-8000-000000000001",stock:"SPY"};
const nvda = {id:"10000000-0000-4000-8000-000000000002",stock:"NVDA"};
const stranger = {id:"10000000-0000-4000-8000-000000000003",stock:"META"};
function fixture(enabled = true) {
  const members = new Map([["alice",["SPY"]],["bob",["NVDA"]]]);
  const grants = new Map<string, NonNullable<Awaited<ReturnType<Store["grantByUser"]>>>>();
  let now = Date.UTC(2026,11,8);
  const store: Store = {
    memberId: async (jwt) => jwt === "alice-jwt" ? "alice" : jwt === "bob-jwt" ? "bob" : null,
    tickers: async (user) => members.get(user) ?? [],
    grantByHash: async (hash) => [...grants.values()].find((g) => g.token_hash === hash) ?? null,
    grantByUser: async (user) => grants.get(user) ?? null,
    save: async (grant) => { grants.set(grant.user_id, grant); },
    revoke: async (user, at) => { const row = grants.get(user); if (row) { row.revoked_at = at; row.alerts_opted_in_at = null; } },
    setAlerts: async (grant, at) => { grant.alerts_opted_in_at = at; },
    read: async (tickers, {id, limit}) => [spy,nvda,stranger].filter((s) => tickers.includes(s.stock) && (!id || id === s.id)).slice(0,limit),
  };
  const app = createTradeDeskMcp({ store, enabled, now: () => now, pilots: new Set(["alice"]), alertUserId: "alice", origins: new Set(["https://bcs.ad"]) });
  const fetch: typeof globalThis.fetch = (input,init) => app(new Request(input,init));
  const manage = (jwt:string, action:string) => fetch(base+"/manage", {
    method:"POST", headers:{authorization:"Bearer "+jwt,origin:"https://bcs.ad"}, body:JSON.stringify({action,user_id:"bob"}),
  });
  const probe = (key:string) => fetch(base, { method:"POST", headers:{authorization:"Bearer "+key}, body:"{}" });
  return { app,fetch,manage,probe,members,grants,advance:()=>{now+=8*86400000;} };
}

Deno.test("member-controlled key scopes a real MCP client and revocation is enforced", async () => {
  const f = fixture();
  assertEquals((await f.manage("bob-jwt","create")).status,403);
  assertEquals((await f.manage("nobody","create")).status,401);
  const issuing = await f.manage("alice-jwt","create");
  assertEquals(issuing.status,201);
  const {key} = await issuing.json();
  assertEquals(f.grants.get("alice")?.token_hash,await hashKey(key));
  assertEquals(f.grants.has("bob"),false);
  const status = await (await f.manage("alice-jwt","status")).json();
  assertEquals(status.connected,true);
  assertEquals("key" in status,false);
  assertEquals((await f.manage(key,"disconnect")).status,401);
  const client = new Client({name:"bcs-pilot-test",version:"0.1.0"});
  const transport = new StreamableHTTPClientTransport(new URL(base), {fetch:f.fetch,requestInit:{headers:{authorization:"Bearer "+key}}});
  try {
    await client.connect(transport);
    assertEquals((await client.listTools()).tools.map((tool: {name:string})=>tool.name).sort(),["get_signal","list_signals"]);
    assertEquals((await client.callTool({name:"list_signals",arguments:{}})).structuredContent,{signals:[spy]});
    assertEquals((await client.callTool({name:"list_signals",arguments:{ticker:"NVDA"}})).structuredContent,{signals:[]});
    assertEquals((await client.callTool({name:"get_signal",arguments:{signalId:spy.id}})).structuredContent,{signal:spy});
    const locked = await client.callTool({name:"get_signal",arguments:{signalId:nvda.id}});
    assertEquals(locked.isError,true);
    await f.manage("bob-jwt","disconnect");
    assertEquals((await client.listTools()).tools.length,2);
    f.members.set("alice",[]);
    assertEquals((await f.probe(key)).status,401);
    assertEquals((await (await f.manage("alice-jwt","status")).json()).connected,true);
    f.members.set("alice",["SPY"]);
    await f.manage("alice-jwt","disconnect");
    assertEquals((await f.probe(key)).status,401);
  } finally { await client.close(); }
});

Deno.test("pilot is off by default and browser origins, rotation and expiry are enforced", async () => {
  const off=fixture(false);
  assertEquals(await (await off.manage("alice-jwt","status")).json(),{available:false,connected:false,expiresAt:null,alertsAvailable:false,alertsEnabled:false});
  const f=fixture();
  const a=(await (await f.manage("alice-jwt","create")).json()).key;
  const b=(await (await f.manage("alice-jwt","create")).json()).key;
  assertEquals(a===b,false);
  assertEquals((await f.probe(a)).status,401);
  assertEquals((await f.fetch(base+"/manage",{method:"OPTIONS",headers:{origin:"https://other.invalid"}})).status,403);
  assertEquals((await f.fetch(base,{method:"POST",headers:{origin:"https://bcs.ad",authorization:"Bearer "+b},body:"{}"})).status,403);
  f.advance();
  assertEquals((await f.probe(b)).status,401);
});


Deno.test("alerts require a connected member and explicit opt-in; key rotation resets consent", async () => {
  const f=fixture();
  assertEquals((await f.manage("alice-jwt","alerts-on")).status,403);
  assertEquals((await f.manage("bob-jwt","alerts-on")).status,403);
  const {key,alertsEnabled} = await (await f.manage("alice-jwt","create")).json();
  assertEquals(alertsEnabled,false);
  assertEquals((await f.manage(key,"alerts-on")).status,401);
  const prefs=await (await f.manage("alice-jwt","alerts-on")).json();
  assertEquals(prefs.alertsEnabled,true);
  assertEquals(f.grants.get("alice")?.alerts_opted_in_at != null,true);
  assertEquals((await (await f.manage("alice-jwt","alerts-off")).json()).alertsEnabled,false);
  await f.manage("alice-jwt","alerts-on");
  await f.manage("alice-jwt","create");
  assertEquals((await (await f.manage("alice-jwt","status")).json()).alertsEnabled,false);
  f.members.set("alice",[]);
  assertEquals((await f.manage("alice-jwt","alerts-on")).status,403);
});
