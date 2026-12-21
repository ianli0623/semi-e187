# SEMI E187 儲存庫與本機目錄更名說明

## 名稱與路徑對照

| 項目 | 更名後設定 |
| --- | --- |
| GitHub 儲存庫 | `https://github.com/ianli0623/semi-e187` |
| Git origin | `https://github.com/ianli0623/semi-e187.git` |
| 本機主要工作目錄 | `D:\Ian\github\semi-e187` |
| Django 原始碼套件 | `bakerydemo/` |
| Django 設定模組 | `bakerydemo.settings.dev`、`bakerydemo.settings.test`、`bakerydemo.settings.production` |
| Gunicorn 應用程式 | `bakerydemo.wsgi:application` |
| Nuxt 前台目錄 | `semi-e187-frontend/` |
| 本機 Docker Compose 專案名稱 | `bakerydemo` |

本次更名涵蓋儲存庫名稱、外層工作目錄、前台目錄、origin、安裝與維護文件中的現行路徑，以及根目錄與前台的 npm 專案資訊。Python 套件、Django app label、歷史 migration、資料表及既有資料庫檔名沿用原名。

GitHub 更名會保留原儲存庫的歷史與識別資料。既有 clone 應更新 origin，避免長期依賴舊網址重新導向。上游 Wagtail Bakerydemo 的來源與歷史版本連結仍保留作為出處。

## 既有本機工作目錄的處理順序

1. 記錄 `git status --short`、`git rev-parse HEAD` 及 `git worktree list --porcelain`。備份未提交檔案與本機設定；不要對其他工作副本執行 reset、clean 或 prune。
2. 儲存編輯內容，停止本機開發伺服器，關閉正在開啟這個目錄的編輯器、檔案總管與終端。桌面程式的 Git 目錄監看也可能阻止 Windows 更名；若出現「存取被拒」，先釋放佔用再重試。
3. 從專案的上一層更名，且新目錄必須尚未存在：

   ```powershell
   Set-Location D:\Ian\github
   if (Test-Path -LiteralPath .\semi-e187) { throw '目標目錄已存在，請先確認內容' }
   Rename-Item -LiteralPath .\bakerydemo -NewName semi-e187 -ErrorAction Stop
   Set-Location .\semi-e187
   git remote set-url origin https://github.com/ianli0623/semi-e187.git
   if ($LASTEXITCODE -ne 0) { throw 'origin 更新失敗' }
   ```

4. 修復所有 linked worktree。外部 C 槽工作副本可保留原資料夾名稱；位於主要目錄內的 `.worktrees` 會隨外層目錄搬移。使用每個工作副本的**現行完整路徑**：

   ```powershell
   # 先以步驟 1 記錄的清單確認要修復的所有路徑。
   # 下列兩個工作副本位於主要目錄內，因此路徑也會跟著改變。
   git worktree repair `
     D:\Ian\github\semi-e187\.worktrees\lularm-strict-csp `
     D:\Ian\github\semi-e187\.worktrees\windows-hello-passwordless
   if ($LASTEXITCODE -ne 0) { throw 'worktree 修復失敗' }
   # 其他外部工作副本也要逐一執行：git worktree repair '<該副本的完整路徑>'
   git worktree list --porcelain
   ```

   逐一進入每個副本核對 HEAD、分支、`git status --short` 及未提交檔案內容，並確認 `git rev-parse --git-common-dir` 已指向新主要目錄。編輯器或 Codex 若仍記錄舊專案路徑，請重新開啟 `D:\Ian\github\semi-e187`；不可刪除尚有未提交內容的工作副本。

5. 重建 Python 虛擬環境。`.venv` 中的啟動器可能含絕對路徑，單純搬移後不可直接視為正常。更名前先記錄已安裝版本，移動後用同一 Python 版本重建並安裝記錄的相同版本。舊環境先留存，確認測試通過後再另行清理。
6. 在新根目錄及 `semi-e187-frontend` 各執行一次 `npm ci`，並重新產生 Nuxt `.nuxt` 與 `.output`。使用 `.nvmrc` 指定的 Node.js 版本；不要因更名升級套件或重新產生 dependency lockfile。

   原前台目錄 `nuxt-bakery-demo` 改為 `semi-e187-frontend`，前台 npm 套件名稱也同步修改。整個資料夾在本機更名時，私有 `.env` 會一起移動；若是其他電腦透過 `git pull` 取得新版，Git 不會搬移未追蹤的 `.env`。此時應先確認新前台目錄存在，將舊目錄的 `.env` 複製到新目錄；若新 `.env` 已存在，先人工核對，避免覆蓋既有設定。舊目錄的 `node_modules`、`.nuxt` 與 `.output` 不需複製，於新目錄重新安裝及建置即可。

## 本機驗證

```powershell
Set-Location D:\Ian\github\semi-e187
$env:PYTHONUTF8 = '1'
$env:PYTHON_DOTENV_DISABLED = '1'
$env:DJANGO_SETTINGS_MODULE = 'bakerydemo.settings.test'
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe manage.py check
.\.venv\Scripts\python.exe manage.py makemigrations --check --dry-run --noinput
.\.venv\Scripts\python.exe manage.py test --noinput
# 每個指令都必須確認結束碼為 0；不要忽略失敗繼續交付。

Set-Location .\semi-e187-frontend
npm test
npm run typecheck
npm run build
node --test --experimental-strip-types tests/integration/*.test.ts
```

後端測試使用測試設定與隔離的測試資料庫。Nuxt 整合測試在本機啟動建置結果，確認 SSR、API 及 CSS 資源。Windows 若跳過明確限定 POSIX、Nginx 或 Gunicorn 執行環境的項目，應在驗證紀錄列出跳過原因。

完成後再核對 `.env`、本機資料庫、媒體檔與既有交付壓縮檔未被改動，並確認所有工作副本的未提交內容仍在。舊交付封裝與歷史部署紀錄代表當時版本，保留其原始內容及雜湊，不因目錄更名重寫。

## Docker 與部署範圍

`docker-compose.yml` 明確指定 `name: bakerydemo`，維持原本依舊目錄名稱推導的本機專案識別。若原先使用自訂 `COMPOSE_PROJECT_NAME` 或 `docker compose -p`，繼續使用同一設定。更名過程不要執行 `down -v`、刪除資料容器或移除 volumes。

此更名作業只處理 GitHub 與本機工作目錄。正式與測試環境的 `/srv/semi-e187`、服務、設定檔及資料庫不隨本次作業部署或變更。

## 參考資料

- [GitHub：重新命名儲存庫](https://docs.github.com/en/repositories/creating-and-managing-repositories/renaming-a-repository)
- [Git：worktree repair](https://git-scm.com/docs/git-worktree)
- [Python：虛擬環境不具可攜性，應重新建立](https://docs.python.org/3.14/library/venv.html)
- [Docker：Compose 專案名稱與覆寫順序](https://docs.docker.com/compose/how-tos/project-name/)
