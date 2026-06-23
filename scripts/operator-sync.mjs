#!/usr/bin/env node
// operator-sync.mjs — reconcile the local Operator Model (git) with Supabase (canonical).
//
// Supabase public.operator_signals is the cross-surface source of truth. This script is
// how THIS surface (Claude Code) reads from and writes to it. The same data is reachable
// by other surfaces (Claude chat, cowork, Codex) through the operator-model Edge Function.
//
//   node scripts/operator-sync.mjs pull        # Supabase -> local think-bank operator nodes
//   node scripts/operator-sync.mjs push        # local operator nodes -> Supabase
//   node scripts/operator-sync.mjs push --dry-run
//
// Credentials: SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from .env at repo root (walks up,
// like think-bank-push.mjs). Exits cleanly (code 0) if creds are absent, so it is safe to
// call from hooks / scheduled sessions in containers without secrets.

import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const JSON_PATH = resolve(ROOT, ".claude/think-bank.json");
const cmd = process.argv[2] || "pull";
const DRY = process.argv.includes("--dry-run");

function loadEnv() {
  let dir = ROOT;
  for (let i = 0; i < 5; i++) {
    try {
      const raw = readFileSync(resolve(dir, ".env"), "utf8");
      return Object.fromEntries(
        raw.split(/\r?\n/)
          .filter((l) => l && !l.startsWith("#") && l.includes("="))
          .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }),
      );
    } catch { dir = resolve(dir, ".."); }
  }
  return {};
}

const env = { ...loadEnv(), ...process.env };
const SUPABASE_URL = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
const SERVICE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.log("operator-sync: no Supabase creds (.env) — skipping. Local git model is authoritative this run.");
  process.exit(0); // clean skip — never a hard failure in a credless container
}

const headers = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

const data = JSON.parse(readFileSync(JSON_PATH, "utf8"));
const localOps = (data.nodes || []).filter((n) => n.category === "operator");

async function push() {
  // Descriptive fields only — status/hit_count/refute_count/surfaces are owned by the
  // canonical store + the operator_log_signal RPC, so we never clobber them here.
  const rows = localOps.map((n) => ({
    id: n.id,
    tendency: n.learned,
    evidence: n.context ?? null,
    tier: n.tier ?? 3,
    confidence: n.confidence ?? "high",
    tags: n.tags ?? [],
    created: n.created ?? null,
    updated: n.updated ?? null,
  }));
  console.log(`operator-sync push: ${rows.length} operator signals → ${SUPABASE_URL}`);
  if (DRY) { console.log("  [dry-run] no writes"); return; }
  const res = await fetch(`${SUPABASE_URL}/rest/v1/operator_signals?on_conflict=id`, {
    method: "POST",
    headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows),
  });
  if (!res.ok) throw new Error(`push failed (${res.status}): ${await res.text()}`);
  console.log("  push complete.");
}

async function pull() {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/operator_signals?select=*&order=tier.asc`,
    { headers },
  );
  if (!res.ok) throw new Error(`pull failed (${res.status}): ${await res.text()}`);
  const remote = await res.json();
  console.log(`operator-sync pull: ${remote.length} operator signals from Supabase`);

  const byId = new Map(data.nodes.map((n, i) => [n.id, i]));
  let updated = 0, added = 0;
  for (const r of remote) {
    const patch = {
      learned: r.tendency,
      context: r.evidence ?? null,
      tier: r.tier ?? 3,
      confidence: r.confidence ?? "high",
      updated: r.updated ?? new Date().toISOString().slice(0, 10),
    };
    if (byId.has(r.id)) {
      Object.assign(data.nodes[byId.get(r.id)], patch);
      updated++;
    } else {
      data.nodes.push({
        id: r.id, name: r.tendency.slice(0, 60), category: "operator",
        source: "operator-signal", tags: r.tags ?? [], triggers: [],
        created: r.created ?? patch.updated, ...patch,
      });
      added++;
    }
  }
  if (DRY) { console.log(`  [dry-run] would update ${updated}, add ${added}`); return; }
  writeFileSync(JSON_PATH, JSON.stringify(data, null, 2) + "\n");
  console.log(`  pull complete: ${updated} updated, ${added} added. Run think-bank.sh build to refresh the card.`);
}

try {
  if (cmd === "push") await push();
  else if (cmd === "pull") await pull();
  else { console.error("usage: operator-sync.mjs [pull|push] [--dry-run]"); process.exit(1); }
} catch (e) {
  console.error("operator-sync error:", e.message);
  process.exit(1);
}
