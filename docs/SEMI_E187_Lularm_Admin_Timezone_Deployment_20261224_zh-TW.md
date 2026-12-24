# 測試站後台登入時間時區修正與 CI 核對紀錄

測試站：[後台](https://lularm.com/admin/)。切換完成時間：2026-12-24 15:11（Asia/Taipei）。正式環境 e187.tw 未更新。

## 版本與變更

- 功能提交：`ee66a1434856c939cee25cd8f1e867513c360688`，已提交 main 並上傳 GitHub。
- 後台版本：`/srv/semi-e187/releases/20261224-070229-timezone-ee66a14`。
- 前一版本：`/srv/semi-e187/releases/20261224-062133-submenu-e9877fe`。
- 預設 `TIME_ZONE` 由 UTC 改為 `Asia/Taipei`；`USE_TZ=True` 保留，不改寫既有登入時間、帳號個人時區或資料庫結構。

未設定個人時區時，後台顯示台灣時間。例如測試資料 `2026-12-24 06:45 UTC` 顯示為 `2026-12-24 14:45`；UTC 16:30 顯示為台灣隔日 00:30。已明確自訂時區的帳號仍沿用個人設定。

這次更新只涉及後台設定與三項回歸測試。前台來源雜湊與原建置一致，沿用既有建置與服務工作目錄。既有子選單隱藏偏好、中文 6 筆消息及 1 筆公告、英文 2 筆消息均保留。

## 驗證結果

| 項目 | 結果 |
| --- | --- |
| 本機完整後端測試 | 561 項執行，550 通過、11 項 Windows 不支援的 Nginx 測試略過 |
| 測試機 Linux 完整後端測試 | 561 項全部通過，無略過 |
| Django 與部署設定 | 系統、遷移一致性及 Gunicorn 設定檢查通過；無待套用遷移 |
| 實際資料與原生使用者列表 | 唯讀交易渲染回應 200，台灣時間與儲存的 UTC 時刻一致，帳號與時間資料未改寫 |
| 個人時區與預設時區 | 先驗證既有管理員的個人設定，再僅於記憶體將同一個 profile 設為空值驗證網站預設；未儲存此調整 |
| 公開頁面及查詢 | 60 組通過 |
| 前台資源 | 22 個檔案 HTTP／MIME 與雜湊通過 |
| 後台靜態資源 | 1,025 個檔案、57 個目錄可讀，266 個版本化資源及登入頁 14 個引用資源通過 |
| 資料、媒體、設定 | 70 張受核對資料表、93 個媒體檔及 17 個設定檔保留 |
| 服務 | nginx、後台、前台與電子簽章模擬服務均 active |
| GitHub CI | lint-server、lint-client、test-server 全部通過 |

資料核對排除正常瀏覽可能變動的工作階段與圖片衍生檔資料表；本次沒有執行資料庫遷移或同步本機內容。時間驗證使用原生 Django/Wagtail 渲染流程，沒有將內部渲染測試宣稱為瀏覽器登入驗證。

## 服務相依與備份回復

測試站 `semi-e187-frontend.service` 具有 `Requires=semi-e187-backend.service`。停止後台會連帶停止前台，因此即使只更改後台，也須先啟動後台並等待可用，再啟動前台。第一次切換因漏處理此關係而恢復前一版本，確認所有服務正常後，已調整本次私人部署工具並成功重試；既有 systemd 設定未變更。

備份目錄：`/srv/semi-e187/backups/20261224-070229-timezone-ee66a14`，僅 root 可存取，包含切換前 PostgreSQL、媒體與設定備份、首次嘗試紀錄及完整驗證結果。

僅在測試主機 semi-test，且本次版本仍使用中時，可由維運人員執行：

```sh
sudo /srv/semi-e187/app/.venv/bin/python \
  /srv/semi-e187/backups/20261224-070229-timezone-ee66a14/operations.py rollback
```

回復只切回前一程式版本，依相依順序重啟後台與前台；不還原或覆寫資料庫、媒體、帳號個人偏好。回復後須重新確認服務、頁面與靜態資源。

## 中文 HTML 檔名 CI 錯誤

提供的失敗紀錄使用 `git ls-files '*.html' | xargs djhtml --check`。Git 會將中文檔名輸出為跳脫字串，經 xargs 解析後找不到實際檔案。此問題先前已由 `2498b3a` 修正，main 的檢查與格式化命令均已改為 NUL 分隔：

```sh
git ls-files -z '*.html' | xargs -0 djhtml --check
git ls-files -z '*.html' | xargs -0 djhtml
```

依要求在測試站更新完成後重新核對：強制 Git 啟用檔名跳脫時，舊命令重現 exit 123；目前命令 exit 0，92 份 HTML 全部通過。這次提交的 GitHub CI 也全部成功，因此未再次改寫已正確的 Makefile。

[時區修正 CI](https://github.com/ianli0623/semi-e187/actions/runs/51531988927)。完整結果見 [部署驗證紀錄](fixes/2026-12-24-lularm-admin-timezone-deployment.json)。
