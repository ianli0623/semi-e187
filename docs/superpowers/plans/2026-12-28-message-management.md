# 消息與公告管理 Implementation Plan

> **For agentic workers:** Implement natively in this session using the user's authorized local-only scope. Follow the test-first steps below; do not deploy or push without a later request.

**Goal:** 將既有消息管理入口改為「消息與公告管理」，提供最新消息／公告資訊兩個頁籤，沿用現有內容並讓中英文獨立儲存與發布。

**Architecture:** 保留 BilingualNews 的既有識別與權限，新增內容類型及各語系的 MessageTranslation；每個語系使用 Wagtail 自己的草稿／發布修訂。新增後台管理列表、語系編輯與預覽，透過首頁 API 提供已發布的管理資料，沿用前台現有的查詢、分頁、more 與摘要樣式。以可重複執行的匯入命令沿用首頁卡片及舊消息，完成後才切換本機資料來源，原始首頁內容及舊修訂保留。

**Tech Stack:** Django、Wagtail、PostgreSQL（實際本機）、SQLite（隔離測試）、Nuxt、Vue、原生 CSS／JavaScript；不增加套件。

## Global Constraints

- 僅修改、遷移及驗證本機；不部署、不推送 GitHub。
- 「最新消息」與「公告資訊」分開；首頁各區最多 3 筆，既有搜尋及每頁筆數規則保留。
- 每個語系獨立發布，另一語系未填寫不構成發布錯誤；草稿不得出現在公開 API。
- 中文摘要上限 1,000 字，前後端均驗證；沿用資料不得截斷或因去重而遺失重複卡片。
- 站內頁面、外部網址、文件下載、無連結四種目標；沿用既有文件及頁面的存取限制。
- 沿用既有消息權限；唯讀使用者不能新增、儲存、發布或取消發布。

## Review Focus

- 發布英文不能將中文草稿意外公開；取消發布其中一種語系不影響另一種。
- 首頁已有未發布修訂時，匯入以已發布內容建立公開快照，原草稿仍保留。
- 空日期、重複卡片、不同語系不能唯一配對、已存在舊消息時，不以猜測配對或覆寫內容。
- 偽造跨站頁面、危險外部網址、無權限 POST、過期編輯版本，後端均拒絕。
- 只有部分語系完成、某類沒有資料、舊網站尚未切換資料來源時，前台仍正常顯示。

### Task 1: 各語系草稿、發布與摘要限制

**Files:** `bakerydemo/base/message_models.py`、`news_models.py`、`models.py`、`message_forms.py`、新增 schema migration、`tests/test_message_management.py`。

- [x] 先寫行為測試：中文單獨發布、英文保持草稿；中文新草稿不影響已發布內容；發布英文／取消發布英文不影響中文；摘要 1,000 字通過、1,001 字拒絕；連結及權限驗證。
- [x] 執行並確認失敗，再實作 MessageTranslation 的原生 Wagtail 修訂及發布驗證。
- [x] 產生 schema migration，執行上述測試確認通過。

### Task 2: 既有資料與公開 API

**Files:** `message_import.py`、`management/commands/import_message_management.py`、`message_api.py`、`news_api.py`、`models.py`、`tests/test_message_import.py`。

- [x] 先測試重複卡片保留、空日期、摘要與連結保留、再次匯入不覆寫、舊雙語修訂保留、未發布資料不外洩。
- [x] 實作匯入及啟用旗標；原始資料保持，未切換網站沿用舊讀取方式。
- [x] 首頁 API 回傳分類後且只含已發布語系的資料，測試兩類及多站隔離。

### Task 3: 後台管理與權限

**Files:** `message_views.py`、`message_forms.py`、`wagtail_hooks.py`、`templates/base/messages/`、`static/css/message-management.css`、`static/js/message-management.js`、既有群組權限表單。

- [x] 先寫 HTTP 測試：兩個頁籤、新增、編輯、預覽、草稿及單語系發布／取消發布、無權限寫入 403、過期編輯衝突。
- [x] 依離線樣板建立列表、篩選與語系狀態；編輯頁使用原生頁面／文件選擇器及摘要計數。
- [x] 顯示管理入口及權限列，唯讀頁保留資料並只提供返回／預覽。

### Task 4: 前台串接與完整本機驗證

**Files:** `semi-e187-frontend/shared/types/bakery.ts`、`app/utils/message-lists.ts`、`app/pages/index.vue`、`app/pages/news.vue`、相關單元／整合測試及操作說明。

- [x] 先測試管理資料來源優先、空清單不回退到舊資料、舊站回退及中英文分開。
- [x] 串接首頁及 more 頁，保留各區 3 筆、查詢、每頁筆數、日期與摘要呈現。
- [x] 備份本機 PostgreSQL，套用遷移並匯入本機既有內容；比對原始內容與筆數。
- [x] 執行完整後端、前台單元及整合測試、型別檢查、格式檢查；用內建瀏覽器確認後台新增／預覽／發布與前台實際呈現。
- [x] 停止隔離驗證服務並關閉測試頁，實際本機不加入驗證用內容；記錄結果與使用方式，保留本機變更，不部署。
