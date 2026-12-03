# MW-09 開發狀態

更新日期：2026-12-03（Asia/Taipei）

## 階段成果

| 階段 | 實際成果 | 驗證狀態 |
|---|---|---|
| L01 | 建立單檔發布 header、模組契約、建置與人工 Release 打包工具、專案結構 | 已實作；本機 Node 建置／測試通過，待 CI 與 iPhone 驗證 |
| L02 | 固定 Launcher、離線 Widget 路徑、獨立維護介面；未含自我更新 | 已實作；待 Scriptable 實機驗證 |
| L03 | latest stable 查詢、immutable／固定來源／SemVer 驗證、安裝與更新前核可 | 已實作；待實際 GitHub Release 與實機驗證 |
| L04 | 鎖定 Release/asset id、size、SHA-256、版本與 API 相容性、健康檢查、不可變版本檔、狀態備份與切換日誌 | 已實作；本機自動測試通過，仍須實機中斷驗證 |
| L05 | 強制重裝、完整性資訊、錯誤紀錄、相容上一版復原 | 已實作；待實機驗證 |
| L06 | 建立不含記帳功能的 v0.1.0 與 v0.3.0 合成檔及跨版測試 | 桌面跨版測試通過；尚未建立 GitHub Releases 或完成 iPhone 跨版 |
| L07 | 建立損毀、狀態備份復原與跨版自動案例，以及 16 項實機清單 | 桌面損毀／狀態復原測試通過；異常中斷、離線與復原仍待 iPhone 證據 |

## 已撰寫的桌面測試

- SHA-256 標準向量與 UTF-8。
- 穩定版 SemVer 比較及 prerelease 拒絕。
- 固定來源與 Release/asset 身分鎖定。
- 缺 digest、mutable release、prerelease、錯誤來源拒絕。
- 損毀下載及 header/tag 版本不符拒絕。
- v0.1.0 直接更新 v0.3.0 並保留上一版。
- 狀態切換中斷只剩 backup、primary JSON 損毀時復原。
- 上一版本狀態交換。

本機使用 `D:\software\NodeJS\node.exe` v26.14.0 執行；建置一致性與 2026-12-03 測試結果見 [TEST-EVIDENCE.md](TEST-EVIDENCE.md)。建立 GitHub 後 CI 仍須執行 `npm run check`。

## 未完成／阻擋正式發布

- GitHub 公開儲存庫與固定 owner/repo 已建立；兩個 immutable Releases 尚未建立。
- GitHub Actions CI 尚未執行。
- 所有 iPhone 實機案例尚未執行。
- 公開授權條款尚未決定。
- 正式 Release 尚未送交使用者核可，也未發布。

## 安全邊界

安裝系統只管理 `MoneyWidget-System` 下的程式版本、狀態、暫存、日誌與備份；本階段完全不建立或修改 `config.json`、`transactions.json`。未來正式記帳版本仍須另行完成資料遷移、交易寫入互斥與程式／資料一致性切換驗證。
