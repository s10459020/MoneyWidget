"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const Core = require("../src/launcher/core.js");

function fixture(version) {
  const source = fs.readFileSync(path.join(__dirname, "fixtures", `MoneyWidget-${version}.js`), "utf8");
  return { source, bytes: Array.from(Buffer.from(source, "utf8")) };
}

function releaseFor(version, id = 100) {
  const item = fixture(version);
  return {
    draft: false,
    prerelease: false,
    immutable: true,
    id,
    tag_name: `v${version}`,
    name: `MoneyWidget ${version}`,
    body: "Synthetic release without bookkeeping data.",
    html_url: `https://github.com/example/MoneyWidget/releases/tag/v${version}`,
    published_at: "2026-12-03T00:00:00Z",
    assets: [{
      id: id + 1,
      name: "MoneyWidget.js",
      state: "uploaded",
      size: item.bytes.length,
      digest: `sha256:${Core.sha256(item.bytes)}`,
      browser_download_url: `https://github.com/example/MoneyWidget/releases/download/v${version}/MoneyWidget.js`,
    }],
  };
}

const configuration = {
  owner: "example",
  repo: "MoneyWidget",
  assetName: "MoneyWidget.js",
  maxAssetBytes: 2 * 1024 * 1024,
};

test("SHA-256 matches standard vectors including UTF-8", () => {
  assert.equal(Core.sha256([]), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  assert.equal(Core.sha256(Core.utf8Bytes("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  const text = "MoneyWidget 台灣";
  const expected = require("node:crypto").createHash("sha256").update(text, "utf8").digest("hex");
  assert.equal(Core.sha256(Core.utf8Bytes(text)), expected);
});

test("stable SemVer comparison rejects prerelease strings", () => {
  assert.equal(Core.compareSemver("0.1.0", "0.3.0"), -1);
  assert.equal(Core.compareSemver("2.0.0", "1.99.99"), 1);
  assert.throws(() => Core.parseSemver("1.0.0-beta.1"), /不是穩定版/);
});

test("release identity is locked and exact downloaded bytes verify", () => {
  const raw = releaseFor("0.1.0");
  const locked = Core.lockLatestRelease(raw, configuration);
  assert.equal(locked.version, "0.1.0");
  assert.equal(locked.assetId, 101);
  assert(Object.isFrozen(locked));
  const item = fixture("0.1.0");
  const result = Core.verifyDownloadedAsset(item.bytes, item.source, locked);
  assert.equal(result.manifest.version, "0.1.0");
});

test("missing digest, mutable release, prerelease, and wrong source are rejected", () => {
  const missing = releaseFor("0.1.0");
  missing.assets[0].digest = null;
  assert.throws(() => Core.lockLatestRelease(missing, configuration), /缺少 SHA-256/);

  const mutable = releaseFor("0.1.0");
  mutable.immutable = false;
  assert.throws(() => Core.lockLatestRelease(mutable, configuration), /immutable/);

  const prerelease = releaseFor("0.1.0");
  prerelease.prerelease = true;
  assert.throws(() => Core.lockLatestRelease(prerelease, configuration), /prerelease/);

  const wrongSource = releaseFor("0.1.0");
  wrongSource.assets[0].browser_download_url = "https://example.invalid/MoneyWidget.js";
  assert.throws(() => Core.lockLatestRelease(wrongSource, configuration), /固定發布來源/);

  const extraAsset = releaseFor("0.1.0");
  extraAsset.assets.push({ ...extraAsset.assets[0], id: 999, name: "unexpected.txt" });
  assert.throws(() => Core.lockLatestRelease(extraAsset, configuration), /只能包含一個 asset/);
});

test("corrupt download and header/tag mismatch are rejected before switching", () => {
  const locked = Core.lockLatestRelease(releaseFor("0.1.0"), configuration);
  const item = fixture("0.1.0");
  const corrupt = item.bytes.slice();
  corrupt[corrupt.length - 1] ^= 1;
  assert.throws(() => Core.verifyDownloadedAsset(corrupt, item.source, locked), /SHA-256 不符/);

  const other = fixture("0.3.0");
  const forgedRelease = releaseFor("0.1.0");
  forgedRelease.assets[0].size = other.bytes.length;
  forgedRelease.assets[0].digest = `sha256:${Core.sha256(other.bytes)}`;
  const forgedLock = Core.lockLatestRelease(forgedRelease, configuration);
  assert.throws(() => Core.verifyDownloadedAsset(other.bytes, other.source, forgedLock), /版本與 Release tag 不符/);
});

class MemoryFiles {
  constructor() { this.items = new Map(); }
  exists(key) { return this.items.has(key); }
  readString(key) {
    if (!this.items.has(key)) throw new Error(`missing ${key}`);
    return this.items.get(key);
  }
  writeString(key, value) { this.items.set(key, value); }
  move(source, destination) {
    if (!this.items.has(source)) throw new Error(`missing ${source}`);
    this.items.set(destination, this.items.get(source));
    this.items.delete(source);
  }
  remove(key) { this.items.delete(key); }
}

function record(version, assetId) {
  return {
    version,
    tag: `v${version}`,
    releaseId: assetId - 1,
    assetId,
    assetName: "MoneyWidget.js",
    size: 123,
    sha256: "a".repeat(64),
    programPath: `programs/${version}/MoneyWidget.js`,
    releaseUrl: `https://github.com/example/MoneyWidget/releases/tag/v${version}`,
    publishedAt: "2026-12-03T00:00:00Z",
    installedAt: "2026-12-03T00:00:00Z",
  };
}

test("first install and direct cross-version update retain one previous version", () => {
  const files = new MemoryFiles();
  let sequence = 0;
  const store = Core.createStateStore(files, { primary: "state", backup: "backup" }, () => String(sequence++));
  const first = Core.nextInstallState(null, record("0.1.0", 101), "2026-12-03T00:00:00Z");
  store.commit(first);
  assert.equal(store.read().state.current.version, "0.1.0");
  const crossVersion = Core.nextInstallState(first, record("0.3.0", 301), "2026-12-03T01:00:00Z");
  store.commit(crossVersion);
  const installed = store.read().state;
  assert.equal(installed.current.version, "0.3.0");
  assert.equal(installed.previous.version, "0.1.0");
  assert.equal(JSON.parse(files.readString("backup")).current.version, "0.1.0");
});

test("state reader falls back after interruption leaves only backup", () => {
  const files = new MemoryFiles();
  const store = Core.createStateStore(files, { primary: "state", backup: "backup" }, () => "token");
  const state = Core.nextInstallState(null, record("0.1.0", 101), "2026-12-03T00:00:00Z");
  store.commit(state);
  files.move("state", "backup");
  const recovered = store.read();
  assert.equal(recovered.source, "backup");
  assert.equal(recovered.state.current.version, "0.1.0");
});

test("state reader ignores corrupt primary when a valid backup exists", () => {
  const files = new MemoryFiles();
  const store = Core.createStateStore(files, { primary: "state", backup: "backup" }, () => "token");
  const state = Core.nextInstallState(null, record("0.1.0", 101), "2026-12-03T00:00:00Z");
  files.writeString("backup", JSON.stringify(state));
  files.writeString("state", "{broken");
  const recovered = store.read();
  assert.equal(recovered.source, "backup");
  assert.equal(recovered.state.current.version, "0.1.0");
});

test("state reader reports unrecoverable corruption instead of treating it as uninstalled", () => {
  const files = new MemoryFiles();
  const store = Core.createStateStore(files, { primary: "state", backup: "backup" }, () => "token");
  files.writeString("state", "{broken");
  const result = store.read();
  assert.equal(result.source, "corrupt");
  assert.equal(result.state, null);
  assert.match(result.error.message, /JSON 損毀/);
});

test("failed state replacement preserves the previous primary state", () => {
  const files = new MemoryFiles();
  let failReplacement = false;
  const originalMove = files.move.bind(files);
  files.move = (source, destination) => {
    if (failReplacement && destination === "state" && source.startsWith("state.new-")) {
      failReplacement = false;
      throw new Error("synthetic interruption");
    }
    originalMove(source, destination);
  };
  let sequence = 0;
  const store = Core.createStateStore(files, { primary: "state", backup: "backup" }, () => String(sequence++));
  const first = Core.nextInstallState(null, record("0.1.0", 101), "2026-12-03T00:00:00Z");
  store.commit(first);
  const second = Core.nextInstallState(first, record("0.3.0", 301), "2026-12-03T01:00:00Z");
  failReplacement = true;
  assert.throws(() => store.commit(second), /synthetic interruption/);
  const recovered = store.read();
  assert.equal(recovered.source, "primary");
  assert.equal(recovered.state.current.version, "0.1.0");
});

test("failed backup preparation aborts before replacing the primary state", () => {
  const files = new MemoryFiles();
  let failBackup = false;
  const originalMove = files.move.bind(files);
  files.move = (source, destination) => {
    if (failBackup && destination === "backup" && source.startsWith("backup.new-")) {
      failBackup = false;
      throw new Error("synthetic backup failure");
    }
    originalMove(source, destination);
  };
  let sequence = 0;
  const store = Core.createStateStore(files, { primary: "state", backup: "backup" }, () => String(sequence++));
  const first = Core.nextInstallState(null, record("0.1.0", 101), "2026-12-03T00:00:00Z");
  store.commit(first);
  const second = Core.nextInstallState(first, record("0.3.0", 301), "2026-12-03T01:00:00Z");
  failBackup = true;
  assert.throws(() => store.commit(second), /synthetic backup failure/);
  assert.equal(store.read().state.current.version, "0.1.0");
});

test("corrupt primary never overwrites a valid backup during a failed replacement", () => {
  const files = new MemoryFiles();
  let failReplacement = true;
  const originalMove = files.move.bind(files);
  files.move = (source, destination) => {
    if (failReplacement && destination === "state" && source.startsWith("state.new-")) {
      failReplacement = false;
      throw new Error("synthetic interruption");
    }
    originalMove(source, destination);
  };
  const store = Core.createStateStore(files, { primary: "state", backup: "backup" }, () => "token");
  const validBackup = Core.nextInstallState(null, record("0.1.0", 101), "2026-12-03T00:00:00Z");
  files.writeString("backup", JSON.stringify(validBackup));
  files.writeString("state", "{broken");
  const replacement = Core.nextInstallState(validBackup, record("0.3.0", 301), "2026-12-03T01:00:00Z");
  assert.throws(() => store.commit(replacement), /synthetic interruption/);
  const recovered = store.read();
  assert.equal(recovered.state.current.version, "0.1.0");
});

test("rollback swaps only validated current and previous records", () => {
  const first = Core.nextInstallState(null, record("0.1.0", 101), "2026-12-03T00:00:00Z");
  const second = Core.nextInstallState(first, record("0.3.0", 301), "2026-12-03T01:00:00Z");
  const rolledBack = Core.rollbackState(second, "2026-12-03T02:00:00Z");
  assert.equal(rolledBack.current.version, "0.1.0");
  assert.equal(rolledBack.previous.version, "0.3.0");
});
