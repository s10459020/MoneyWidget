# MoneyWidget

MoneyWidget 是一套免費、基於 iOS Scriptable 的個人預算管理工具。此儲存庫目前只實作 MW-09：固定 Launcher、完整單檔主程式的安裝／更新、完整性驗證、安全切換及故障維護；尚未實作任何記帳功能，也不建立 `config.json` 或 `transactions.json`。

## 目前成果

- `dist/MoneyWidget Launcher.js`：使用者只需首次手動放入 Scriptable 的固定入口。第一階段不自我更新。
- `dist/MoneyWidget.js`：可放入 GitHub 正式 Release 的完整單檔主程式。
- Launcher 只接受固定公開 GitHub 儲存庫的 latest stable、immutable Release 與唯一的 `MoneyWidget.js` asset。
- 使用者核可後才下載；下載後驗證 asset id、size、SHA-256、版本 header、Launcher API 相容範圍及無資料寫入的健康檢查。
- 程式採不可變版本目錄；完成驗證前不切換狀態，並保留上一個版本、狀態備份及更新日誌。
- Widget 執行只讀取本機已安裝版本，不檢查更新或下載。
- 開發者模式提供強制重裝、即時完整性檢查、錯誤／更新日誌及上一版本復原。

## 專案結構

```text
src/launcher/        Launcher 核心與 Scriptable 入口
src/main/            目前完整主程式（MW-09 測試殼）
dist/                產生後、可傳送或發布的單檔
test/fixtures/       不含記帳功能的 0.1.0 與 0.3.0 合成版本
test/                自動測試
scripts/             建置及 Release 打包工具
docs/                發布、iPhone 實測與開發狀態
```

## 開發指令

需要 Node.js 20 以上，不使用第三方 npm 套件。

```powershell
npm run build
npm test
npm run check
node scripts/prepare-release.mjs --version 0.1.0
```

`npm run build` 將 Launcher 核心嵌入單一檔案並複製主程式至 `dist/`。`prepare-release` 只在本機 `release/vX.Y.Z/` 建立待人工上傳的資產與 SHA-256 紀錄；不連線、不建立 GitHub Release，也不發布。

## 建立 GitHub 後的必要設定

1. 在 `src/launcher/entry.js` 的 `SETTINGS.owner` 填入 GitHub owner；`repo` 預設為 `MoneyWidget`，若名稱不同也一併修改。
2. 執行 `npm run build`，確認 `npm run check` 通過。
3. 依 [Release 手冊](docs/RELEASE.md)建立 immutable 正式 Release。
4. 將 `dist/MoneyWidget Launcher.js` 傳入 iPhone Scriptable，依 [iPhone 實測](docs/IPHONE-TEST.md)完成證據紀錄。

正式 Release 發布前必須由使用者核可。本專案尚未決定公開授權條款，因此建立公開儲存庫前也應先決定是否加入 LICENSE。
