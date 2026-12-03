# MW-09 桌面測試證據

執行日期：2026-12-03（Asia/Taipei）

執行器：`D:\software\NodeJS\node.exe` v26.14.0

平台：Windows / PowerShell

## 實際執行

```powershell
& 'D:\software\NodeJS\node.exe' 'scripts/build.mjs'
& 'D:\software\NodeJS\node.exe' 'scripts/build.mjs' --check
& 'D:\software\NodeJS\node.exe' --test
& 'D:\software\NodeJS\node.exe' 'scripts/prepare-release.mjs' --version 0.1.0
```

結果：建置成功、產物一致；最終執行 16/16 測試通過（0 failed、0 skipped）；本機 Release 資產與紀錄產生成功，未連線或發布。

另以 Node `vm.SourceTextModule` 直接讀取 UTF-8 檔案，確認產生後 Launcher 的 ES module／top-level await 語法可解析。第一次用 PowerShell 文字管線時因管線編碼破壞中文而失敗；改為 Node 直接讀檔後通過，該次失敗不是來源檔語法錯誤。

## 當時產物

| 檔案 | bytes | SHA-256 |
|---|---:|---|
| `dist/MoneyWidget Launcher.js` | 33,240 | `b5312532831e7fb1d37f404472a28a1d8c09a3038db76c77e2f3a49b9c12a261` |
| `dist/MoneyWidget.js` | 1,322 | `12ec2ea059ac1facb91fb3c2fd7262e794300e1d2da1171b8d88b878158c0c62` |

任何來源變更都會使上述雜湊失效；正式 Release 應以 `prepare-release.mjs` 當次產生的紀錄為準。

## 證據邊界

桌面測試證明純 JavaScript SHA-256、版本／Release 規則、損毀拒絕、狀態備份復原及建置一致性；它不證明 Scriptable 的 FileManager、Request、`importModule`、App/Widget 共用、實際中斷行為或 iOS 網路行為。這些仍依 [IPHONE-TEST.md](IPHONE-TEST.md) 執行。
