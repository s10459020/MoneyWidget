# MW-09 Release 手冊

## 固定格式

- Tag：`vX.Y.Z`，只接受穩定版 SemVer，不接受 prerelease 或 build metadata。
- Release：非 draft、非 prerelease，且必須啟用 GitHub immutable release。
- Asset：必須且只能有一個名為 `MoneyWidget.js` 的資產。
- 主程式第一行必須是單行 JSON：

```javascript
// @moneywidget-release {"formatVersion":1,"product":"MoneyWidget","version":"0.1.0","launcherApi":{"min":1,"max":1}}
```

- GitHub API 回傳的 asset `size` 與 `digest`（`sha256:<64 hex>`）缺一即拒絕安裝。
- Release tag、檔案 header 版本與匯出模組的 `manifest.version` 必須完全相同。
- Release 一旦正式發布不得替換資產或重用版本號；修正一律增加版本。

## 人工建立 GitHub Release

1. 更新 `src/main/MoneyWidget.js` 第一行與 `manifest.version`，兩者必須一致。
2. 執行：

   ```powershell
   npm run build
   npm run check
   node scripts/prepare-release.mjs --version X.Y.Z
   ```

3. 檢查 `release/vX.Y.Z/release-record.json` 的 size 與 SHA-256。
4. 提交程式、測試結果、變更說明與實機證據供使用者核可。
5. 核可後才在固定公開儲存庫建立 `vX.Y.Z` Release，上傳 `release/vX.Y.Z/MoneyWidget.js`。
6. 啟用／確認 immutable release 後發布。不得上傳 Launcher 作為主程式 asset，也不得上傳個人財務資料。
7. 用 GitHub API 的 latest release 回應複核：draft=false、prerelease=false、immutable=true、唯一 asset 的 name/size/digest 與本機紀錄一致。
8. 以一般模式從 iPhone 主動檢查並核可更新，保存結果截圖與版本／完整性畫面。

## 發布前核對

- 公開內容只含通用程式與合成資料。
- `SETTINGS.owner/repo` 已固定且沒有任意來源入口。
- `npm run check` 通過。
- iPhone 首次安裝、跨版、離線、損毀下載、中斷、主程式損毀及復原均有實機證據。
- 已知限制仍符合風險接受決定。
- 使用者已明確核可本次正式 Release。

## 不可變更規則

同一 tag 或版本不得重新上傳不同內容。若 GitHub 回傳缺少 immutable 或 digest，Launcher 會停止安裝；不得以關閉驗證作為修復方式。
