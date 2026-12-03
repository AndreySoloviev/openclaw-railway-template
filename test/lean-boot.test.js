import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { inspectLeanBootSettings, UNUSED_PLUGIN_IDS } from "../src/lean-boot.js";

const settings = () => ({
  gateway: { resources: { profile: "lean" } },
  plugins: { entries: Object.fromEntries(UNUSED_PLUGIN_IDS.map((id) => [id, { enabled: false }])) },
});

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "leonid-lean-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return path.join(dir, "openclaw.json");
}

test("skips only settings that are literally confirmed as applied", async (t) => {
  const file = await fixture(t);
  const c = settings();
  c.plugins.entries["yandex-messenger"] = { enabled: true };
  c.plugins.entries.telegram = { enabled: true };
  await fs.writeFile(file, JSON.stringify(c));
  assert.deepEqual(await inspectLeanBootSettings(file), { lean: true, unusedDisabled: true });
  c.plugins.entries.ollama.enabled = "false";
  await fs.writeFile(file, JSON.stringify(c));
  assert.deepEqual(await inspectLeanBootSettings(file), { lean: true, unusedDisabled: false });
  c.plugins.entries.ollama.enabled = false;
  c.gateway.resources.profile = "standard";
  await fs.writeFile(file, JSON.stringify(c));
  assert.deepEqual(await inspectLeanBootSettings(file), { lean: false, unusedDisabled: true });
});

test("delegates missing, dynamic, and non-JSON configurations to OpenClaw CLI", async (t) => {
  const file = await fixture(t);
  const unknown = { lean: false, unusedDisabled: false };
  assert.deepEqual(await inspectLeanBootSettings(file), unknown);
  for (const data of [
    "{bad json}",
    "null",
    JSON.stringify({ ...settings(), $include: "more.json" }),
    JSON.stringify({ ...settings(), custom: "${TOKEN}" }),
  ]) {
    await fs.writeFile(file, data);
    assert.deepEqual(await inspectLeanBootSettings(file), unknown);
  }
});
