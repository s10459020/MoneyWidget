// This import is replaced with an embedded module by scripts/build.mjs.
const Core = importModule("core");

// Fill these two values after the public GitHub repository is created.
// The release source is intentionally fixed in the Launcher (U09/U12).
const SETTINGS = Object.freeze({
  owner: "s10459020",
  repo: "MoneyWidget",
  assetName: "MoneyWidget.js",
  maxAssetBytes: 2 * 1024 * 1024,
  githubApiVersion: "2022-11-28",
  requestTimeoutSeconds: 30,
  updateLeaseSeconds: 5 * 60,
});

const fm = FileManager.local();
const root = fm.joinPath(fm.documentsDirectory(), "MoneyWidget-System");
const directories = Object.freeze({
  root,
  programs: fm.joinPath(root, "programs"),
  staging: fm.joinPath(root, "staging"),
  records: fm.joinPath(root, "records"),
});
const paths = Object.freeze({
  state: fm.joinPath(root, "install-state.json"),
  stateBackup: fm.joinPath(root, "install-state.backup.json"),
  journal: fm.joinPath(root, "update-journal.json"),
  lease: fm.joinPath(root, "update-lease.json"),
  errors: fm.joinPath(root, "update-errors.log"),
});

function nowIso() {
  return new Date().toISOString();
}

function token() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function ensureDirectories() {
  for (const path of Object.values(directories)) {
    if (!fm.fileExists(path)) fm.createDirectory(path, true);
  }
}

function resolveProgramPath(relativePath) {
  assert(typeof relativePath === "string", "程式相對路徑無效");
  const parts = relativePath.split("/");
  assert(parts.length >= 2 && parts.every((part) => /^[A-Za-z0-9._-]+$/.test(part) && part !== ".."), "程式相對路徑不安全");
  let path = root;
  for (const part of parts) path = fm.joinPath(path, part);
  return path;
}

const files = {
  exists(path) { return fm.fileExists(path); },
  readString(path) { return fm.readString(path); },
  writeString(path, value) { fm.writeString(path, value); },
  move(source, destination) { fm.move(source, destination); },
  remove(path) { fm.remove(path); },
};
const stateStore = Core.createStateStore(
  files,
  { primary: paths.state, backup: paths.stateBackup },
  token,
);

function readJson(path) {
  if (!fm.fileExists(path)) return null;
  return JSON.parse(fm.readString(path));
}

function writeJson(path, value) {
  fm.writeString(path, JSON.stringify(value, null, 2));
}

function removeIfExists(path) {
  if (fm.fileExists(path)) fm.remove(path);
}

function formatError(error) {
  if (!error) return "未知錯誤";
  return error.stack || error.message || String(error);
}

function appendError(operation, error) {
  const entry = `[${nowIso()}] ${operation}\n${formatError(error)}\n\n`;
  let existing = "";
  try {
    if (fm.fileExists(paths.errors)) existing = fm.readString(paths.errors);
  } catch (_) { /* an error log must never hide the original failure */ }
  const combined = (existing + entry).slice(-64 * 1024);
  try { fm.writeString(paths.errors, combined); } catch (_) { /* best effort */ }
}

async function alert(title, message) {
  const view = new Alert();
  view.title = title;
  view.message = message;
  view.addAction("好");
  await view.presentAlert();
}

async function confirm(title, message, actionTitle) {
  const view = new Alert();
  view.title = title;
  view.message = message;
  view.addAction(actionTitle);
  view.addCancelAction("取消");
  return (await view.presentAlert()) === 0;
}

async function choose(title, message, actions) {
  const view = new Alert();
  view.title = title;
  view.message = message;
  for (const action of actions) view.addAction(action);
  view.addCancelAction("取消");
  return view.presentSheet();
}

function sourceConfigured() {
  return SETTINGS.owner !== "REPLACE_WITH_GITHUB_OWNER" && /^[A-Za-z0-9-]+$/.test(SETTINGS.owner);
}

function requireConfiguredSource() {
  assert(sourceConfigured(), "Launcher 尚未設定 GitHub owner。請在發布前修改 SETTINGS.owner。");
  assert(/^[A-Za-z0-9._-]+$/.test(SETTINGS.repo), "GitHub repo 設定無效");
}

function githubRequest(url) {
  const request = new Request(url);
  request.timeoutInterval = SETTINGS.requestTimeoutSeconds;
  request.headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": SETTINGS.githubApiVersion,
    "User-Agent": "MoneyWidget-Launcher",
  };
  return request;
}

async function latestRelease() {
  requireConfiguredSource();
  const url = `https://api.github.com/repos/${SETTINGS.owner}/${SETTINGS.repo}/releases/latest`;
  const request = githubRequest(url);
  const release = await request.loadJSON();
  const status = request.response && request.response.statusCode;
  assert(status === 200, `GitHub Release 查詢失敗（HTTP ${status || "?"}）`);
  return Core.lockLatestRelease(release, SETTINGS);
}

function readInstalledState() {
  const result = stateStore.read();
  if (!result.state) return result;
  const currentPath = resolveProgramPath(result.state.current.programPath);
  if (fm.fileExists(currentPath)) return result;
  if (result.state.previous) {
    const previousPath = resolveProgramPath(result.state.previous.programPath);
    if (fm.fileExists(previousPath)) {
      return {
        state: Core.rollbackState(result.state, nowIso()),
        source: "previous-fallback",
      };
    }
  }
  return { state: result.state, source: "program-missing" };
}

function stateSummary(result) {
  if (!result.state) {
    if (result.source === "corrupt") return "安裝狀態損毀且無有效備份；可查看錯誤紀錄或重新安裝最新版。";
    return "尚未安裝主程式";
  }
  const state = result.state;
  const sourceLabels = {
    primary: "正式狀態",
    backup: "備份狀態（正式狀態需修復）",
    "previous-fallback": "上一版本（目前版本檔案遺失）",
    "program-missing": "程式檔案遺失",
  };
  return [
    `目前版本：${state.current.version}`,
    `狀態來源：${sourceLabels[result.source] || result.source}`,
    `安裝時間：${state.current.installedAt}`,
    `Release：${state.current.releaseId}`,
    `Asset：${state.current.assetId}`,
    `大小：${state.current.size} bytes`,
    `SHA-256：${state.current.sha256}`,
    `上一版本：${state.previous ? state.previous.version : "無"}`,
  ].join("\n");
}

function acquireUpdateLease() {
  const currentTime = Date.now();
  let existing = null;
  try {
    existing = readJson(paths.lease);
  } catch (error) {
    appendError("recover-corrupt-update-lease", error);
    removeIfExists(paths.lease);
  }
  if (existing && typeof existing.expiresAt === "number" && existing.expiresAt > currentTime) {
    throw new Error("另一個更新程序可能仍在執行，請稍後再試");
  }
  removeIfExists(paths.lease);
  const lease = {
    token: token(),
    acquiredAt: nowIso(),
    expiresAt: currentTime + SETTINGS.updateLeaseSeconds * 1000,
  };
  writeJson(paths.lease, lease);
  const confirmed = readJson(paths.lease);
  assert(confirmed && confirmed.token === lease.token, "無法取得更新租約");
  return lease;
}

function releaseUpdateLease(lease) {
  try {
    const current = readJson(paths.lease);
    if (current && current.token === lease.token) removeIfExists(paths.lease);
  } catch (_) { /* an expired lease can be recovered by the next updater */ }
}

function updateJournal(phase, lockedRelease, details) {
  writeJson(paths.journal, {
    schemaVersion: 1,
    phase,
    changedAt: nowIso(),
    approvedRelease: lockedRelease,
    details: details || null,
  });
}

function validateExportedModule(loaded, expectedVersion) {
  assert(loaded && typeof loaded === "object", "主程式沒有 module.exports");
  const manifest = Core.validateManifest(loaded.manifest);
  assert(manifest.version === expectedVersion, "載入模組版本與下載版本不符");
  assert(typeof loaded.healthCheck === "function", "主程式缺少 healthCheck() ");
  assert(typeof loaded.run === "function", "主程式缺少 run() ");
  return manifest;
}

async function healthCheckProgram(programPath, expectedVersion) {
  const loaded = importModule(programPath);
  validateExportedModule(loaded, expectedVersion);
  const result = await loaded.healthCheck({
    mode: "install-verification",
    allowWrites: false,
    launcherApiVersion: Core.LAUNCHER_API_VERSION,
  });
  assert(result && result.ok === true, "主程式健康檢查失敗");
  return result;
}

async function downloadLockedAsset(lockedRelease) {
  const request = githubRequest(lockedRelease.assetUrl);
  const data = await request.load();
  const status = request.response && request.response.statusCode;
  assert(status === 200, `主程式下載失敗（HTTP ${status || "?"}）`);
  return data;
}

function approvalMessage(lockedRelease, currentVersion, force) {
  const notes = lockedRelease.releaseNotes.trim() || "（未提供更新說明）";
  return [
    `目前版本：${currentVersion || "未安裝"}`,
    `目標版本：${lockedRelease.version}`,
    `檔案：${lockedRelease.assetName}`,
    `大小：${lockedRelease.assetSize} bytes`,
    `SHA-256：${lockedRelease.assetSha256}`,
    `Release id：${lockedRelease.releaseId}`,
    `Asset id：${lockedRelease.assetId}`,
    force ? "模式：強制重新安裝" : "",
    "",
    "更新說明：",
    notes.slice(0, 2500),
  ].filter((line) => line !== "").join("\n");
}

async function installRelease(lockedRelease, options) {
  const stateResult = readInstalledState();
  const currentState = stateResult.state;
  const currentVersion = currentState ? currentState.current.version : null;
  if (currentVersion) {
    const comparison = Core.compareSemver(lockedRelease.version, currentVersion);
    assert(comparison >= 0, "一般更新及重新安裝都不可降級");
    if (comparison === 0 && !options.force) {
      await alert("已是最新版", `目前已安裝 ${currentVersion}，未重複安裝。`);
      return false;
    }
  }

  const approved = await confirm(
    currentVersion ? "核可更新" : "核可首次安裝",
    approvalMessage(lockedRelease, currentVersion, options.force),
    options.force ? "重新安裝" : (currentVersion ? "更新" : "安裝"),
  );
  if (!approved) return false;

  const lease = acquireUpdateLease();
  let stagedPath = null;
  try {
    updateJournal("approved", lockedRelease, { force: options.force === true });
    const data = await downloadLockedAsset(lockedRelease);
    stagedPath = fm.joinPath(directories.staging, `MoneyWidget-${lockedRelease.version}-${token()}.js`);
    fm.write(stagedPath, data);
    updateJournal("downloaded", lockedRelease, { stagedPath, bytes: data.getBytes().length });

    const bytes = fm.read(stagedPath).getBytes();
    const source = fm.read(stagedPath).toRawString("UTF-8");
    Core.verifyDownloadedAsset(bytes, source, lockedRelease);
    updateJournal("integrity-verified", lockedRelease, { stagedPath });

    await healthCheckProgram(stagedPath, lockedRelease.version);
    updateJournal("health-checked", lockedRelease, { stagedPath });

    const installToken = token();
    const relativeDirectory = `programs/${lockedRelease.version}-${lockedRelease.assetId}-${lockedRelease.assetSha256.slice(0, 12)}-${installToken}`;
    const relativeProgram = `${relativeDirectory}/${SETTINGS.assetName}`;
    const finalDirectory = resolveProgramPath(relativeDirectory);
    const finalProgram = resolveProgramPath(relativeProgram);
    fm.createDirectory(finalDirectory, true);
    fm.move(stagedPath, finalProgram);
    stagedPath = null;
    const record = Core.installedRecord(lockedRelease, relativeProgram, nowIso());
    writeJson(fm.joinPath(finalDirectory, "release-record.json"), record);
    updateJournal("program-stored", lockedRelease, { programPath: relativeProgram });

    const next = Core.nextInstallState(currentState, record, nowIso());
    stateStore.commit(next);
    updateJournal("state-switched", lockedRelease, { programPath: relativeProgram });
    removeIfExists(paths.journal);
    await alert("安裝完成", `MoneyWidget ${lockedRelease.version} 已通過驗證並切換。\n上一個可用版本仍保留。`);
    return true;
  } catch (error) {
    appendError("install-release", error);
    try { updateJournal("failed", lockedRelease, { error: formatError(error).slice(0, 4000) }); } catch (_) { /* best effort */ }
    throw error;
  } finally {
    if (stagedPath && fm.fileExists(stagedPath)) {
      try { fm.remove(stagedPath); } catch (_) { /* staging is safe to leave */ }
    }
    releaseUpdateLease(lease);
  }
}

async function checkAndMaybeInstall(force) {
  const locked = await latestRelease();
  const current = readInstalledState().state;
  if (current && Core.compareSemver(locked.version, current.current.version) < 0) {
    throw new Error(`遠端最新版 ${locked.version} 低於已安裝版本 ${current.current.version}，已拒絕降級`);
  }
  return installRelease(locked, { force });
}

async function runInstalled() {
  const result = readInstalledState();
  assert(result.state, "MoneyWidget 主程式尚未安裝");
  assert(result.source !== "program-missing", "目前與上一版本程式檔案都不存在");
  const record = result.state.current;
  const path = resolveProgramPath(record.programPath);
  assert(fm.fileExists(path), "已安裝的主程式檔案不存在");
  const loaded = importModule(path);
  validateExportedModule(loaded, record.version);
  return loaded.run({
    launcherApiVersion: Core.LAUNCHER_API_VERSION,
    installedVersion: record.version,
    stateSource: result.source,
  });
}

async function showWidgetFailure(error) {
  appendError("widget-launch", error);
  const widget = new ListWidget();
  widget.addText("MoneyWidget 需要維護");
  const detail = widget.addText(error.message || String(error));
  detail.font = Font.systemFont(11);
  detail.textColor = Color.gray();
  Script.setWidget(widget);
}

async function verifyRecord(record) {
  const path = resolveProgramPath(record.programPath);
  assert(fm.fileExists(path), `程式檔案不存在：${record.programPath}`);
  const data = fm.read(path);
  const bytes = data.getBytes();
  assert(bytes.length === record.size, `大小不符：紀錄 ${record.size}，實際 ${bytes.length}`);
  const digest = Core.sha256(bytes);
  assert(digest === record.sha256, `SHA-256 不符：紀錄 ${record.sha256}，實際 ${digest}`);
  const manifest = Core.parseReleaseManifest(data.toRawString("UTF-8"));
  assert(manifest.version === record.version, "程式 header 版本與安裝紀錄不符");
  return { path, digest, manifest };
}

async function integrityInformation() {
  const result = readInstalledState();
  assert(result.state, "尚未安裝主程式");
  const verified = await verifyRecord(result.state.current);
  await alert(
    "版本及完整性資訊",
    `${stateSummary(result)}\n\n即時驗證：通過\nLauncher API：${Core.LAUNCHER_API_VERSION}\n程式路徑：${verified.path}`,
  );
}

async function showErrorLog() {
  const contents = fm.fileExists(paths.errors) ? fm.readString(paths.errors) : "尚無更新錯誤紀錄。";
  const journal = fm.fileExists(paths.journal) ? fm.readString(paths.journal) : "無未完成更新日誌。";
  await alert("更新錯誤紀錄", `${contents.slice(-7000)}\n\n更新日誌：\n${journal.slice(-3000)}`);
}

async function restorePrevious() {
  const result = readInstalledState();
  assert(result.state, "沒有可復原的安裝狀態");
  const usingFallback = result.source === "previous-fallback";
  assert(usingFallback || result.state.previous, "沒有可復原的上一版本");
  const target = usingFallback ? result.state.current : result.state.previous;
  const verified = await verifyRecord(target);
  const approved = await confirm(
    "復原上一版本",
    usingFallback
      ? `目前版本檔案遺失。將把可用的 ${target.version} 正式設為目前版本。\n已驗證 SHA-256：${verified.digest}`
      : `將從 ${result.state.current.version} 切換至 ${target.version}。\n已驗證 SHA-256：${verified.digest}`,
    "復原",
  );
  if (!approved) return;
  const lease = acquireUpdateLease();
  try {
    await healthCheckProgram(verified.path, target.version);
    stateStore.commit(usingFallback
      ? { ...result.state, previous: null, changedAt: nowIso() }
      : Core.rollbackState(result.state, nowIso()));
    await alert("復原完成", `目前版本已切換為 ${target.version}。`);
  } finally {
    releaseUpdateLease(lease);
  }
}

async function developerMenu() {
  const selection = await choose("MoneyWidget 開發者模式", "進階維護操作", [
    "強制重新安裝最新版本",
    "查看版本及完整性資訊",
    "查看更新錯誤紀錄",
    "復原相容的上一版本",
  ]);
  if (selection < 0) return;
  if (selection === 0) await checkAndMaybeInstall(true);
  if (selection === 1) await integrityInformation();
  if (selection === 2) await showErrorLog();
  if (selection === 3) await restorePrevious();
}

async function appMenu() {
  const result = readInstalledState();
  const installed = Boolean(result.state);
  const selection = await choose("MoneyWidget Launcher", stateSummary(result), [
    installed ? "啟動 MoneyWidget" : "安裝最新版本",
    "檢查更新",
    "查看目前版本",
    "開發者模式",
  ]);
  if (selection < 0) return;
  if (selection === 0) {
    if (installed) await runInstalled();
    else await checkAndMaybeInstall(false);
  }
  if (selection === 1) {
    await checkAndMaybeInstall(false);
  }
  if (selection === 2) await alert("目前版本", stateSummary(result));
  if (selection === 3) await developerMenu();
}

async function main() {
  ensureDirectories();
  if (config.runsInWidget) {
    try { await runInstalled(); } catch (error) { await showWidgetFailure(error); }
    return;
  }
  try {
    await appMenu();
  } catch (error) {
    appendError("launcher", error);
    await alert("MoneyWidget 錯誤", error.message || String(error));
  }
}

await main();
Script.complete();
