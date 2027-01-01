/**
 * ============================================================================
 * 2026 臺南市立圖書館推廣組經費控管系統 - 前端設定檔 (GitHub Pages 託管用)
 * ============================================================================
 * 部署步驟：
 * 1. 將 gas/Code.gs 貼入 Google 試算表「擴充功能 -> Apps Script」，部署為「網頁應用程式」
 *    （執行身分：我 / 誰可以存取：所有人），將取得的網址 (https://script.google.com/macros/s/.../exec) 貼入下方 GAS_WEB_APP_URL。
 * 2. 至 Google Cloud Console 建立「OAuth 2.0 用戶端 ID（網頁應用程式）」，
 *    在「已授權的 JavaScript 來源」加入您的 GitHub Pages 網域（例如 https://您的帳號.github.io），
 *    將取得的用戶端 ID (xxx.apps.googleusercontent.com) 貼入下方 GOOGLE_CLIENT_ID。
 *
 * ※ 若尚未填寫下方參數，開啟網頁時亦可在登入畫面點擊「⚙️ 連線設定」直接輸入測試（儲存於本機瀏覽器）。
 */
window.TNML_CONFIG = {
  // GAS 網頁應用程式部署網址 (結尾為 /exec)
  GAS_WEB_APP_URL: "https://script.google.com/macros/s/AKfycbxO-017SA83qzIZpGL3Q_e8GCJTUJEi_qMmMiUUd-51ZZiqrlwEuFG_CDMQzcIEw0FS/exec",

  // Google Cloud OAuth 2.0 Client ID (結尾為 .apps.googleusercontent.com)
  GOOGLE_CLIENT_ID: "799932119777-ts9s6b6ns0biih5dlr91lnjvbk838olg.apps.googleusercontent.com",

  // 系統標題（動態顯示目前西元年）
  SYSTEM_TITLE: new Date().getFullYear() + " 南市圖經費控管系統"
};
