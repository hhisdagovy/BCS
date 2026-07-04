/**
 * Test-only launcher: forces Deno.serve onto TEST_FUNC_PORT so an Edge
 * Function under test never collides with whatever occupies the default
 * port 8000 on a dev machine, then imports the untouched function module.
 *
 * Usage: deno run --allow-net --allow-env --allow-read serve_shim.ts <file-url-of-index.ts>
 */

const origServe = Deno.serve;
const port = Number(Deno.env.get("TEST_FUNC_PORT") ?? 8000);

// @ts-ignore intentional override for tests
Deno.serve = ((arg1: unknown, arg2?: unknown) => {
  if (typeof arg1 === "function") {
    return origServe({ port, onListen: () => {} }, arg1 as Deno.ServeHandler);
  }
  const opts = { ...(arg1 as Record<string, unknown>), port, onListen: () => {} };
  const handler = (arg2 ?? (arg1 as { handler?: unknown }).handler) as Deno.ServeHandler;
  return origServe(opts as Deno.ServeOptions, handler);
}) as typeof Deno.serve;

await import(Deno.args[0]);
