import fs from "node:fs/promises";
import path from "node:path";

function amount(value) {
  const clean = value.trim();
  if (!/^\d+$/.test(clean)) return undefined;
  const bytes = Number(clean);
  return Number.isSafeInteger(bytes) ? Math.round(bytes / 1048576) : undefined;
}

function statusMemory(source, key) {
  const match = source.match(new RegExp(`^${key}:\\s+(\\d+) kB$`, "m"));
  return match ? amount(String(Number(match[1]) * 1024)) : undefined;
}

function metric(source, key) {
  return source.match(new RegExp(`^${key} (\\d+)$`, "m"))?.[1];
}

async function readOrEmpty(file) {
  try {
    return await fs.readFile(file, "utf8");
  } catch {
    return "";
  }
}

/** Only numeric memory measurements; never read command lines or environment. */
export async function collectMemorySample({
  gatewayPid, wrapperRss = process.memoryUsage.rss(),
  procRoot = "/proc", cgroupRoot = "/sys/fs/cgroup",
}) {
  if (!Number.isSafeInteger(gatewayPid) || gatewayPid <= 0) return null;
  const cgroupInfo = await readOrEmpty(path.join(procRoot, "self/cgroup"));
  const cgroupPath = cgroupInfo.match(/^0::(\/[^\n]*)$/m)?.[1];
  const relative = cgroupPath && !cgroupPath.split("/").includes("..")
    ? path.join(cgroupRoot, cgroupPath)
    : cgroupRoot;
  let cgroup = relative;
  let current = await readOrEmpty(path.join(cgroup, "memory.current"));
  if (!current && cgroup !== cgroupRoot) {
    cgroup = cgroupRoot;
    current = await readOrEmpty(path.join(cgroup, "memory.current"));
  }
  const [stat, events, limit, gatewayStatus] = await Promise.all([
    readOrEmpty(path.join(cgroup, "memory.stat")),
    readOrEmpty(path.join(cgroup, "memory.events")),
    readOrEmpty(path.join(cgroup, "memory.max")),
    readOrEmpty(path.join(procRoot, String(gatewayPid), "status")),
  ]);
  if (!current && !gatewayStatus) return null;
  const file = metric(stat, "file");
  const inactive = metric(stat, "inactive_file");
  const anon = metric(stat, "anon");
  const oomKill = metric(events, "oom_kill");
  return {
    cgroupMiB: amount(current),
    workingSetMiB: current && inactive ? amount(String(Math.max(0, Number(current) - Number(inactive)))) : undefined,
    limitMiB: amount(limit),
    anonMiB: anon ? amount(anon) : undefined,
    fileMiB: file ? amount(file) : undefined,
    gatewayRssMiB: statusMemory(gatewayStatus, "VmRSS"),
    gatewayAnonRssMiB: statusMemory(gatewayStatus, "RssAnon"),
    wrapperRssMiB: amount(String(wrapperRss)),
    oomKillCount: oomKill !== undefined ? Number(oomKill) : undefined,
  };
}
