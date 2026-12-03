"use strict";

const PRODUCT = "MoneyWidget";
const RELEASE_FORMAT_VERSION = 1;
const STATE_SCHEMA_VERSION = 1;
const LAUNCHER_API_VERSION = 1;
const HEADER_PREFIX = "// @moneywidget-release ";
const STABLE_SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function invariant(condition, message) {
  if (!condition) throw new Error(message);
}

function parseSemver(input) {
  invariant(typeof input === "string", "版本必須是字串");
  const match = STABLE_SEMVER.exec(input);
  invariant(match, `不是穩定版 SemVer：${input}`);
  return {
    raw: input,
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

function versionFromTag(tag) {
  invariant(typeof tag === "string" && tag.startsWith("v"), `Release tag 必須為 vX.Y.Z：${tag}`);
  return parseSemver(tag.slice(1)).raw;
}

function compareSemver(left, right) {
  const a = parseSemver(left);
  const b = parseSemver(right);
  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;
  return 0;
}

function rightRotate(value, amount) {
  return (value >>> amount) | (value << (32 - amount));
}

// Scriptable exposes raw Data bytes but no documented digest API. This is a
// dependency-free SHA-256 implementation over bytes so the exact downloaded
// asset, rather than a decoded/re-encoded string, is verified.
function sha256(bytes) {
  invariant(Array.isArray(bytes), "SHA-256 輸入必須是 byte array");
  const input = bytes.slice();
  for (const byte of input) {
    invariant(Number.isInteger(byte) && byte >= 0 && byte <= 255, "SHA-256 輸入含無效 byte");
  }

  const bitLengthHigh = Math.floor(input.length / 0x20000000);
  const bitLengthLow = (input.length << 3) >>> 0;
  input.push(0x80);
  while (input.length % 64 !== 56) input.push(0);
  input.push(
    (bitLengthHigh >>> 24) & 0xff,
    (bitLengthHigh >>> 16) & 0xff,
    (bitLengthHigh >>> 8) & 0xff,
    bitLengthHigh & 0xff,
    (bitLengthLow >>> 24) & 0xff,
    (bitLengthLow >>> 16) & 0xff,
    (bitLengthLow >>> 8) & 0xff,
    bitLengthLow & 0xff,
  );

  const constants = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  let hash = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];

  for (let offset = 0; offset < input.length; offset += 64) {
    const words = new Array(64);
    for (let i = 0; i < 16; i += 1) {
      const j = offset + i * 4;
      words[i] = ((input[j] << 24) | (input[j + 1] << 16) | (input[j + 2] << 8) | input[j + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i += 1) {
      const x = words[i - 15];
      const y = words[i - 2];
      const s0 = rightRotate(x, 7) ^ rightRotate(x, 18) ^ (x >>> 3);
      const s1 = rightRotate(y, 17) ^ rightRotate(y, 19) ^ (y >>> 10);
      words[i] = (words[i - 16] + s0 + words[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i += 1) {
      const sum1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
      const choice = (e & f) ^ (~e & g);
      const temp1 = (h + sum1 + choice + constants[i] + words[i]) >>> 0;
      const sum0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (sum0 + majority) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    hash = [
      (hash[0] + a) >>> 0, (hash[1] + b) >>> 0,
      (hash[2] + c) >>> 0, (hash[3] + d) >>> 0,
      (hash[4] + e) >>> 0, (hash[5] + f) >>> 0,
      (hash[6] + g) >>> 0, (hash[7] + h) >>> 0,
    ];
  }

  return hash.map((word) => word.toString(16).padStart(8, "0")).join("");
}

function normalizeDigest(digest) {
  invariant(typeof digest === "string", "Release asset 缺少 SHA-256 digest");
  const match = /^sha256:([0-9a-fA-F]{64})$/.exec(digest);
  invariant(match, "Release asset digest 必須是 sha256:<64 hex>");
  return match[1].toLowerCase();
}

function validateManifest(manifest) {
  invariant(manifest && typeof manifest === "object", "程式版本資訊不存在");
  invariant(manifest.formatVersion === RELEASE_FORMAT_VERSION, "不支援的程式發布格式");
  invariant(manifest.product === PRODUCT, "下載檔案不是 MoneyWidget");
  parseSemver(manifest.version);
  invariant(manifest.launcherApi && typeof manifest.launcherApi === "object", "缺少 Launcher 相容性資訊");
  invariant(Number.isInteger(manifest.launcherApi.min), "launcherApi.min 無效");
  invariant(Number.isInteger(manifest.launcherApi.max), "launcherApi.max 無效");
  invariant(manifest.launcherApi.min <= manifest.launcherApi.max, "Launcher 相容範圍無效");
  return manifest;
}

function parseReleaseManifest(source) {
  invariant(typeof source === "string", "程式內容無法解碼為 UTF-8");
  const firstLine = source.split(/\r?\n/, 1)[0];
  invariant(firstLine.startsWith(HEADER_PREFIX), "程式第一行缺少 MoneyWidget 發布資訊");
  let manifest;
  try {
    manifest = JSON.parse(firstLine.slice(HEADER_PREFIX.length));
  } catch (error) {
    throw new Error(`程式發布資訊不是有效 JSON：${error.message}`);
  }
  return validateManifest(manifest);
}

function expectedAssetPrefix(owner, repo) {
  return `https://github.com/${owner}/${repo}/releases/download/`;
}

function lockLatestRelease(release, configuration) {
  invariant(release && typeof release === "object", "GitHub Release 回應無效");
  invariant(release.draft === false, "一般模式不可安裝草稿 Release");
  invariant(release.prerelease === false, "一般模式不可安裝 prerelease");
  invariant(release.immutable === true, "正式 Release 必須啟用 GitHub immutable release");
  invariant(Number.isSafeInteger(release.id), "Release id 無效");
  const version = versionFromTag(release.tag_name);
  invariant(Array.isArray(release.assets), "Release assets 無效");
  invariant(release.assets.length === 1, "Release 必須且只能包含一個 asset");
  const matches = release.assets.filter((asset) => asset && asset.name === configuration.assetName);
  invariant(matches.length === 1, `Release 必須且只能包含一個 ${configuration.assetName}`);
  const asset = matches[0];
  invariant(Number.isSafeInteger(asset.id), "Release asset id 無效");
  invariant(asset.state === "uploaded", "Release asset 尚未完成上傳");
  invariant(Number.isSafeInteger(asset.size) && asset.size > 0, "Release asset size 無效");
  invariant(asset.size <= configuration.maxAssetBytes, "Release asset 超過允許大小");
  const sha256Hex = normalizeDigest(asset.digest);
  invariant(typeof asset.browser_download_url === "string", "Release asset 缺少下載網址");
  invariant(
    asset.browser_download_url.startsWith(expectedAssetPrefix(configuration.owner, configuration.repo)),
    "Release asset 下載網址不屬於固定發布來源",
  );
  invariant(asset.browser_download_url.endsWith(`/${configuration.assetName}`), "Release asset 下載檔名不符");
  invariant(typeof release.html_url === "string" && release.html_url.startsWith(`https://github.com/${configuration.owner}/${configuration.repo}/releases/`), "Release 網址不屬於固定發布來源");
  return Object.freeze({
    version,
    tag: release.tag_name,
    releaseId: release.id,
    releaseName: typeof release.name === "string" ? release.name : release.tag_name,
    releaseNotes: typeof release.body === "string" ? release.body : "",
    releaseUrl: release.html_url,
    publishedAt: release.published_at || null,
    immutable: release.immutable === true,
    assetId: asset.id,
    assetName: asset.name,
    assetSize: asset.size,
    assetSha256: sha256Hex,
    assetUrl: asset.browser_download_url,
  });
}

function verifyDownloadedAsset(bytes, source, lockedRelease) {
  invariant(bytes.length === lockedRelease.assetSize, `檔案大小不符：預期 ${lockedRelease.assetSize}，實際 ${bytes.length}`);
  const actualSha256 = sha256(bytes);
  invariant(actualSha256 === lockedRelease.assetSha256, `SHA-256 不符：預期 ${lockedRelease.assetSha256}，實際 ${actualSha256}`);
  const manifest = parseReleaseManifest(source);
  invariant(manifest.version === lockedRelease.version, "程式版本與 Release tag 不符");
  invariant(
    manifest.launcherApi.min <= LAUNCHER_API_VERSION && manifest.launcherApi.max >= LAUNCHER_API_VERSION,
    `程式不相容 Launcher API ${LAUNCHER_API_VERSION}`,
  );
  return { manifest, actualSha256 };
}

function validateInstalledRecord(record) {
  invariant(record && typeof record === "object", "安裝版本紀錄無效");
  parseSemver(record.version);
  invariant(typeof record.programPath === "string" && record.programPath.length > 0, "安裝程式路徑無效");
  invariant(/^[0-9a-f]{64}$/.test(record.sha256), "安裝 SHA-256 無效");
  invariant(Number.isSafeInteger(record.assetId), "安裝 asset id 無效");
  return record;
}

function validateState(state) {
  invariant(state && typeof state === "object", "安裝狀態無效");
  invariant(state.schemaVersion === STATE_SCHEMA_VERSION, "不支援的安裝狀態格式");
  validateInstalledRecord(state.current);
  if (state.previous !== null) validateInstalledRecord(state.previous);
  return state;
}

function installedRecord(lockedRelease, programPath, installedAt) {
  return {
    version: lockedRelease.version,
    tag: lockedRelease.tag,
    releaseId: lockedRelease.releaseId,
    assetId: lockedRelease.assetId,
    assetName: lockedRelease.assetName,
    size: lockedRelease.assetSize,
    sha256: lockedRelease.assetSha256,
    programPath,
    releaseUrl: lockedRelease.releaseUrl,
    publishedAt: lockedRelease.publishedAt,
    installedAt,
  };
}

function nextInstallState(previousState, newRecord, changedAt) {
  if (previousState) validateState(previousState);
  validateInstalledRecord(newRecord);
  return {
    schemaVersion: STATE_SCHEMA_VERSION,
    current: newRecord,
    previous: previousState ? previousState.current : null,
    changedAt,
  };
}

function rollbackState(state, changedAt) {
  validateState(state);
  invariant(state.previous, "沒有可復原的上一版本");
  return {
    schemaVersion: STATE_SCHEMA_VERSION,
    current: state.previous,
    previous: state.current,
    changedAt,
  };
}

function parseJson(text, label) {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${label} JSON 損毀：${error.message}`);
  }
}

function createStateStore(files, paths, tokenFactory) {
  function readCandidate(path) {
    if (!files.exists(path)) return null;
    return validateState(parseJson(files.readString(path), path));
  }

  function read() {
    let primaryError = null;
    try {
      const primary = readCandidate(paths.primary);
      if (primary) return { state: primary, source: "primary" };
    } catch (error) {
      primaryError = error;
      // The backup below is the recovery path for corrupt or interrupted writes.
    }
    try {
      const backup = readCandidate(paths.backup);
      if (backup) return { state: backup, source: "backup", warning: primaryError };
    } catch (backupError) {
      return { state: null, source: "corrupt", error: backupError, warning: primaryError };
    }
    if (primaryError) return { state: null, source: "corrupt", error: primaryError };
    return { state: null, source: "none" };
  }

  function commit(state) {
    validateState(state);
    const temporary = `${paths.primary}.new-${tokenFactory()}`;
    const backupTemporary = `${paths.backup}.new-${tokenFactory()}`;
    files.writeString(temporary, JSON.stringify(state, null, 2));
    validateState(parseJson(files.readString(temporary), temporary));
    try {
      if (files.exists(paths.primary)) {
        let primaryText = null;
        try {
          primaryText = files.readString(paths.primary);
          validateState(parseJson(primaryText, paths.primary));
        } catch (_) {
          // A corrupt primary must never replace an existing valid backup.
          primaryText = null;
        }
        if (primaryText !== null) {
          files.writeString(backupTemporary, primaryText);
          validateState(parseJson(files.readString(backupTemporary), backupTemporary));
          files.move(backupTemporary, paths.backup);
          validateState(parseJson(files.readString(paths.backup), paths.backup));
        }
      }
      files.move(temporary, paths.primary);
      validateState(parseJson(files.readString(paths.primary), paths.primary));
    } finally {
      if (files.exists(temporary)) files.remove(temporary);
      if (files.exists(backupTemporary)) files.remove(backupTemporary);
    }
  }

  return { read, commit };
}

function utf8Bytes(text) {
  const bytes = [];
  for (let i = 0; i < text.length; i += 1) {
    let code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      invariant(next >= 0xdc00 && next <= 0xdfff, "無效 UTF-16 surrogate pair");
      i += 1;
      code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return bytes;
}

module.exports = {
  PRODUCT,
  RELEASE_FORMAT_VERSION,
  STATE_SCHEMA_VERSION,
  LAUNCHER_API_VERSION,
  HEADER_PREFIX,
  compareSemver,
  createStateStore,
  installedRecord,
  lockLatestRelease,
  nextInstallState,
  normalizeDigest,
  parseReleaseManifest,
  parseSemver,
  rollbackState,
  sha256,
  utf8Bytes,
  validateManifest,
  validateState,
  verifyDownloadedAsset,
  versionFromTag,
};
