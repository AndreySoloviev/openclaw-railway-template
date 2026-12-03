import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { collectMemorySample } from "../src/memory-diagnostic.js";

test("reports only memory numbers; separates process RSS, anonymous RAM and page cache", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "leonid-memory-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const procRoot = path.join(root, "proc");
  const cgroupRoot = path.join(root, "cgroup");
  const group = path.join(cgroupRoot, "railway");
  await Promise.all(["proc/self", "proc/42", "cgroup/railway"].map(p => fs.mkdir(path.join(root,p), { recursive: true })));
  await Promise.all([
    fs.writeFile(path.join(procRoot, "self/cgroup"), "0::/railway\n"),
    fs.writeFile(path.join(procRoot, "42/status"), "Name:\tfake-process\nVmRSS:\t512000 kB\nRssAnon:\t307200 kB\n"),
    fs.writeFile(path.join(group, "memory.current"), "1048576000\n"),
    fs.writeFile(path.join(group, "memory.max"), "3000000000\n"),
    fs.writeFile(path.join(group, "memory.stat"), "anon 629145600\nfile 314572800\ninactive_file 209715200\n"),
    fs.writeFile(path.join(group, "memory.events"), "oom 3\noom_kill 2\n"),
  ]);
  assert.deepEqual(await collectMemorySample({ gatewayPid: 42, wrapperRss: 50 * 1048576, procRoot, cgroupRoot }), {
    cgroupMiB: 1000, workingSetMiB: 800, limitMiB: 2861, anonMiB: 600, fileMiB: 300,
    gatewayRssMiB: 500, gatewayAnonRssMiB: 300, wrapperRssMiB: 50, oomKillCount: 2,
  });
  assert.equal(await collectMemorySample({ gatewayPid: undefined }), null);
});

test("missing metrics and an unlimited cgroup do not appear as zero or break the wrapper", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "leonid-memory-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  assert.equal(await collectMemorySample({ gatewayPid: 4, procRoot: root, cgroupRoot: root }), null);
  await fs.writeFile(path.join(root, "memory.current"), "1048576\n");
  await fs.writeFile(path.join(root, "memory.max"), "max\n");
  const sample = await collectMemorySample({ gatewayPid: 4, procRoot: root, cgroupRoot: root });
  assert.equal(sample.cgroupMiB, 1);
  assert.equal(sample.limitMiB, undefined);
  assert.equal(sample.gatewayRssMiB, undefined);
});
