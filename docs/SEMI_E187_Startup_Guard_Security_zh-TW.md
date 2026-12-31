# 啟動檢查權限隔離

後台服務的靜態資源啟動檢查應以 `User=deploy` 執行，不使用 `+` 前綴。

檢查工具安裝在 `/usr/local/libexec/semi-e187/verify_static_assets.py`，由 root 擁有，檔案權限為 `0644`，父目錄為 root 擁有的 `0755` 目錄；服務帳號不得修改工具或父目錄。啟動命令使用系統 Python 的 `-I -S`，排除工作目錄、`PYTHONPATH`、使用者套件與 site 自訂載入。

```ini
[Service]
ExecStartPre=
ExecStartPre=/usr/bin/python3 -I -S /usr/local/libexec/semi-e187/verify_static_assets.py --release /srv/semi-e187/app
```

啟動檢查驗證公開檔案權限與 manifest，不需要 root。部署時如需驗證 Nginx 帳戶的實際可讀性，可由維運管理員執行上述固定、root 管理的工具並加上 `--reader www-data`；不得以 root 執行 release 內的檢查程式或使用應用程式的 Python 虛擬環境。

變更前應備份現行服務設定。變更後先驗證工具與所有父目錄均不允許 `deploy` 寫入，再確認實際啟動檢查的 effective UID 為 `deploy`，並檢查前後台健康狀態。回復應用版本時保留已加固的啟動檢查設定，僅將 `/srv/semi-e187/app` 指回已驗證的舊版本；不可回復會提升檢查權限的舊設定。

部署驗證與 Django 管理指令使用 `deploy` 帳戶執行。資料庫備份、服務控制等主機管理動作由 root 使用系統工具處理。

## 正式機驗證紀錄

2026-12-31 已將正式機啟動檢查改為上述設定。實際啟動紀錄的 effective UID 為 `999`（deploy），工具與父目錄皆不允許 deploy 寫入。Python 匯入路徑僅包含系統標準函式庫，不含應用目錄或虛擬環境。

維運時為驗證 `www-data` 的實際讀取權限，會單次以 root 呼叫固定的工具；這類報告中的 `effectiveUid: 0` 與 systemd 啟動檢查不同。工具必須持續由 root 管理，並使用 `/usr/bin/python3 -I -S`。正式站的 loopback HTTP 探測使用 `--proxy-host e187.tw`，不變更網站允許主機或 HTTPS 安全設定。

切換前已演練舊版回復目標的啟動路徑，並在全部修改上線後確認三個服務、18 個中英文頁面及 271 個靜態資源正常。這項演練沒有在上線後強制回退新版本。資料庫、媒體與服務設定備份保留在正式機的部署備份目錄中。

完整檢查範圍、備份雜湊與驗證限制見 [正式機安全修復與全部修改部署紀錄](fixes/2026-12-31-e187-all-updates-security-deployment.json)。
