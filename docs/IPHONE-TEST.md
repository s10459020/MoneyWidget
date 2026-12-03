# MW-09 iPhone 實機驗證

模擬與桌面測試不能取代本清單。每一案例應記錄日期、iOS 版本、Scriptable 版本、裝置、Release/asset id、預期、實際結果及截圖；未執行者維持「待驗證」。測試只使用不含記帳功能的合成版本。

## 前置準備

1. 建立兩個經使用者核可的 immutable 正式測試 Release：`v0.1.0` 與 `v0.3.0`。兩者的 `MoneyWidget.js` 都不得建立財務資料。
2. 在 Launcher 固定正確 owner/repo，重新建置後只手動傳送 `MoneyWidget Launcher.js` 一次。
3. 記錄 Scriptable 的 iCloud Drive 設定；同一組案例至少驗證專案預定採用的設定。

## 必測案例

| ID | 操作 | 預期結果 | 狀態 |
|---|---|---|---|
| IP01 | 無主程式時執行 Launcher，取消安裝 | 不下載、不建立目前版本 | 待驗證 |
| IP02 | 核可安裝 v0.1.0 | size、SHA-256、版本、相容性及健康檢查通過後才切換 | 待驗證 |
| IP03 | 已是 v0.1.0 再檢查 | 顯示已是最新版，不重複安裝 | 待驗證 |
| IP04 | 發布 v0.3.0，從 v0.1.0 直接更新 | 不經 v0.2.0，Widget 不需重新設定 | 待驗證 |
| IP05 | 關閉網路後執行既有 Widget | 不發網路請求，既有版本可用 | 待驗證 |
| IP06 | 關閉網路後手動檢查更新 | 顯示錯誤，舊版仍可用，錯誤紀錄存在 | 待驗證 |
| IP07 | 下載途中切斷網路 | 不切換狀態，舊版仍可用 | 待驗證 |
| IP08 | 使用錯誤 digest／截斷 asset 的測試 Release | 安裝停止，舊版仍可用 | 待驗證 |
| IP09 | 在 downloaded、verified、program-stored、state switch 附近強制終止 | 再啟動時由正式或備份狀態載入可用舊版 | 待驗證 |
| IP10 | 損毀目前主程式檔案 | Launcher 仍可開啟維護介面；Widget 顯示維護訊息 | 待驗證 |
| IP11 | 開發者模式復原上一版 | 先驗證上一版完整性與相容性，核可後切換 | 待驗證 |
| IP12 | 同時快速啟動兩次更新 | 最多一個成功；若租約競態發生，狀態仍可復原 | 待驗證 |
| IP13 | App 與 Widget 同時讀取／切換 | 無不可恢復狀態；執行中的舊版可完成 | 待驗證 |
| IP14 | latest 為 prerelease、draft、mutable 或缺 digest | 一般模式拒絕安裝 | 待驗證 |
| IP15 | latest 版本低於本機 | 一般及強制重裝皆拒絕降級 | 待驗證 |
| IP16 | 主程式有語法錯誤或健康檢查失敗 | 不切換；錯誤可由開發者模式查看 | 待驗證 |

## 中斷注入方式

Scriptable 沒有受控斷電注入 API。測試可在專用測試 Launcher 中加入僅限測試的 phase hook，在寫入 `update-journal.json` 各 phase 後丟出錯誤，再另做真正強制關閉 App 的案例。測試 hook 不得進入正式 Launcher。

## 技術限制與判定

- Scriptable `FileManager.move` 文件說明會取代目的檔，但未保證原子性；因此以狀態備份、日誌與不可變程式檔恢復，不能宣稱底層切換是原子的。
- Scriptable 沒有文件化的排他建立／檔案鎖 API。租約採「寫入後重讀 token」的最佳努力方式，仍無法在理論上消除同時起跑的競態；IP12/IP13 必須實機驗證。
- `importModule` 會執行模組頂層程式，Scriptable 沒有沙箱可證明下載程式不寫資料。發布契約要求頂層無副作用、`healthCheck({allowWrites:false})` 不寫資料，並以審查與實機測試佐證。
- 官方文件只明確指出 cache/temporary directory 不在 app、action extension 與 Siri 間共享，沒有對所有 Widget/App 組合提供完整一致性保證。實作使用 `FileManager.local().documentsDirectory()`；共享行為仍以 IP13 實機結果為準。
