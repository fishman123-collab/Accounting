# 2026 南市圖推廣組經費控管系統（GitHub Pages 前端 + GAS 後端）

本專案為**臺南市立圖書館推廣服務組**專屬之簽付資料防呆登打、經費即時預控總覽、審核鎖定與動支單列印平台。

---

## 📁 檔案結構

```text
tnml-budget-web/
├── index.html      # 前端主頁面（含 A4 動支單列印專用樣式，部署至 GitHub Pages）
├── config.js       # 前端連線設定檔（填入 GAS 部署網址與 Google OAuth Client ID）
├── app.js          # 前端核心邏輯（Google 登入、經費總覽、多受款人防呆、查詢、審核、動支單）
├── .nojekyll       # GitHub Pages 靜態託管標記檔
└── gas/
    └── Code.gs     # Google Apps Script 後端 API 暨原試算表 onEdit 自動化整合程式
```

---

## 🚀 三步驟完成部署上線

### 步驟一：設定「辦公室人員」名單與角色（已完成欄位擴充）
開啟試算表 **`2026推廣組經費控管`** ➔ 切至 **`辦公室人員`** 分頁：
- **C 欄（姓名）**：登入後會**自動帶入表單「建立者」欄位**（仍保留手動改選他人的代 KEY 彈性）。
- **D 欄（電子郵件）**：館內公務信箱（`@tnml.tn.edu.tw`）。
- **E 欄（個人Gmail(備用信箱)）**：可填入同仁常用的個人 `@gmail.com`（若有多個可用逗號 `,` 分隔），方便同仁免切換帳號直接登入！
- **F 欄（系統角色）**：
  - `一般同仁`：可檢視總經費與各專案餘額、新增簽付資料、修改／刪除**待審核**案件、列印與同步動支單。
  - `審核者` / `管理員`：除上述功能外，可於「**✅ 審核作業**」單筆或批次押上「**送出動支單日期 (C欄)**」。
  - 🔒 **唯讀鎖定機制**：一旦審核者押上「送出動支單日期」，該筆簽付單即鎖定為**唯讀（僅可搜尋檢視與列印，不可修改或刪除）**。

---

### 步驟二：部署 Google Apps Script (GAS) 後端
1. 在試算表點選上方選單 **「擴充功能」 ➔ 「Apps Script」**。
2. 將本專案 [`gas/Code.gs`](./gas/Code.gs) 的全部內容複製，**完整取代**原有的 `程式碼.gs`（此版本已 **100% 完整保留**原本在試算表內直接輸入時的 `onEdit` 自動配號、代墊與連動功能），按 `Ctrl + S` 儲存。
3. 點選右上角 **「部署」 ➔ 「新增部署作業」**：
   - 選取類型（齒輪圖示）：**「網頁應用程式」**
   - 說明：`推廣組經費控管後端 v1`
   - **執行身分**：選擇 **「我 (fishman123@tnml.tn.edu.tw)」**
   - **誰可以存取**：選擇 **「所有人」**（讓 GitHub Pages 跨網域呼叫 API 不被瀏覽器 CORS 阻擋；實際資料安全由後端強制驗證 Google ID Token 與「辦公室人員」白名單把關，非名單內帳號無法讀取任何資料！）
4. 點選 **「部署」**，首次部署請依畫面提示完成 Google 權限核准，最後複製產生的 **「網頁應用程式網址」**（結尾為 `/exec`）。

---

### 步驟三：建立 Google OAuth Client ID 並發布至 GitHub Pages
1. 將本資料夾（`index.html`、`config.js`、`app.js`、`.nojekyll`）上傳至您的 GitHub Repository 並開啟 **Settings ➔ Pages**（取得網址如 `https://您的帳號.github.io/您的專案名/`）。
2. 前往 [Google Cloud Console - 憑證 (Credentials)](https://console.cloud.google.com/apis/credentials)：
   - 建立專案（或選用既有專案）➔ 設定「OAuth 同意畫面」（User Type 選 **外部 External**，測試階段若未發布請點選「發布應用程式 Publish App」讓外部一般 `@gmail.com` 同仁也能順利簽入；系統後端仍會以 `辦公室人員` 分頁嚴格攔截非授權人員）。
   - 點選 **「建立憑證」 ➔ 「OAuth 用戶端 ID」**：
     - 應用程式類型：**網頁應用程式 (Web application)**
     - **已授權的 JavaScript 來源 (Authorized JavaScript origins)**：加入您的 GitHub Pages 網域（注意**結尾不可加斜線 `/`，也不可含子路徑**）：
       - `https://您的帳號.github.io`
       - （若要在本機測試可一併加入 `http://localhost:5500` 或 `http://127.0.0.1:5500`）
   - 複製產生的 **用戶端 ID**（結尾為 `.apps.googleusercontent.com`）。
3. 打開 [`config.js`](./config.js)，填入剛剛取得的兩個參數並推送到 GitHub：
   ```javascript
   window.TNML_CONFIG = {
     GAS_WEB_APP_URL: "https://script.google.com/macros/s/您的部署ID/exec",
     GOOGLE_CLIENT_ID: "您的編號.apps.googleusercontent.com",
     SYSTEM_TITLE: "2026 南市圖推廣組經費控管系統"
   };
   ```
   *(小技巧：若先上傳 GitHub 還沒改 `config.js`，也可直接在登入畫面右上角點擊「⚙️ 設定」貼上網址與 Client ID 立即連線測試！)*
