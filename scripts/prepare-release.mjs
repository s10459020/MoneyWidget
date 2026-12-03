import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import process from "node:process";

const projectRoot = resolve(import.meta.dirname, "..");
const versionIndex = process.argv.indexOf("--version");
if (versionIndex < 0 || !process.argv[versionIndex + 1]) {
  throw new Error("Usage: node scripts/prepare-release.mjs --version X.Y.Z");
}
const version = process.argv[versionIndex + 1];
if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
  throw new Error(`Stable SemVer required: ${version}`);
}

const sourcePath = resolve(projectRoot, "dist/MoneyWidget.js");
const bytes = await readFile(sourcePath);
const firstLine = bytes.toString("utf8").split(/\r?\n/, 1)[0];
const prefix = "// @moneywidget-release ";
if (!firstLine.startsWith(prefix)) throw new Error("Missing release header");
const manifest = JSON.parse(firstLine.slice(prefix.length));
if (manifest.version !== version) throw new Error(`Asset version ${manifest.version} does not match ${version}`);

const outputDirectory = resolve(projectRoot, `release/v${version}`);
const assetPath = resolve(outputDirectory, "MoneyWidget.js");
const digest = createHash("sha256").update(bytes).digest("hex");
const record = {
  tag: `v${version}`,
  asset: basename(assetPath),
  size: bytes.length,
  sha256: digest,
  githubDigest: `sha256:${digest}`,
  releaseManifest: manifest,
};
await mkdir(outputDirectory, { recursive: true });
await copyFile(sourcePath, assetPath);
await writeFile(resolve(outputDirectory, "release-record.json"), `${JSON.stringify(record, null, 2)}\n`, "utf8");
console.log(JSON.stringify(record, null, 2));
