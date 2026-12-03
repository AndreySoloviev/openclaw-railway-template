import fs from "node:fs/promises";

export const UNUSED_PLUGIN_IDS = Object.freeze([
  "ollama", "elevenlabs", "talk-voice", "canvas", "cua-computer", "geolocation",
]);

const unknown = Object.freeze({ lean: false, unusedDisabled: false });

// Confirm only literal persisted settings. Configuration with includes,
// interpolation, JSON5, or unreadable files goes through OpenClaw's own CLI.
export async function inspectLeanBootSettings(configFile) {
  try {
    const source = await fs.readFile(configFile, "utf8");
    if (source.includes("$include") || source.includes("${")) return unknown;

    const config = JSON.parse(source);
    if (!config || Array.isArray(config) || typeof config !== "object") return unknown;
    return {
      lean: config.gateway?.resources?.profile === "lean",
      unusedDisabled: UNUSED_PLUGIN_IDS.every(
        (id) => config.plugins?.entries?.[id]?.enabled === false,
      ),
    };
  } catch {
    return unknown;
  }
}
