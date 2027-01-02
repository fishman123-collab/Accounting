/**
 * ==================================================================================================================
 * 2026 臺南市立圖書館推廣組經費控管系統 - 前端主程式 (app.js)
 * ==================================================================================================================
 */
(function () {
  'use strict';

  const LOCAL_CFG_KEY = 'tnml_budget_cfg_v1';
  const SESSION_STORAGE_KEY = 'tnml_budget_session_v1';
  const BANK_STORAGE_KEY = 'tnml_budget_banks_v1';
  const POST_OFFICE_PAYEE = '中華郵政股份有限公司臺南郵局';
  const NOTE_OTHER_PRESETS = ['鐘點費印領清單', '交通費印領清單', '材料費印領清單', '領據', '購票證明', '繳款證明', '匯款證明'];

  function normalizeRocDate7(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    if (/^\d{7}$/.test(s)) return s;
    const mIso = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
    if (mIso) {
      const rocY = parseInt(mIso[1], 10) - 1911;
      if (rocY > 0 && rocY < 1000) {
        return String(rocY).padStart(3, '0') + mIso[2].padStart(2, '0') + mIso[3].padStart(2, '0');
      }
    }
    const mRoc = s.match(/^(\d{2,3})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
    if (mRoc) {
      return String(parseInt(mRoc[1], 10)).padStart(3, '0') + mRoc[2].padStart(2, '0') + mRoc[3].padStart(2, '0');
    }
    return '';
  }

  function roc7ToIsoDate(roc7) {
    const d = normalizeRocDate7(roc7);
    if (!d) return '';
    const y = parseInt(d.slice(0, 3), 10) + 1911;
    return y + '-' + d.slice(3, 5) + '-' + d.slice(5, 7);
  }

  function formatNoteSummary(p) {
    const t = String((p && p.noteType) || '').trim() || '統一發票';
    const d = normalizeRocDate7(p && p.noteDate);
    const inv = String((p && p.invoiceNo) || '').trim().toUpperCase();
    const oth = String((p && p.noteOther) || '').trim();
    if (t === '統一發票') {
      const parts = [d, inv].filter(Boolean);
      return parts.length > 0 ? ('統一發票（' + parts.join('／') + '）') : '統一發票';
    }
    if (t === '普通收據') {
      return d ? ('普通收據（' + d + '）') : '普通收據';
    }
    if (t === '其他') {
      return oth ? ('其他（' + oth + '）') : '其他';
    }
    return t;
  }

  // 臺灣常見銀行 3 碼簡稱對照表（供 5,349 筆分行毫秒級模糊搜尋）
  const BANK_ALIASES = {
    '000': ['央行', '中央銀行'],
    '004': ['台銀', '台灣銀行'],
    '005': ['土銀', '土地銀行', '台灣土地銀行'],
    '006': ['合庫', '合作金庫'],
    '007': ['一銀', '第一銀行'],
    '008': ['華銀', '華南', '華南銀行'],
    '009': ['彰銀', '彰化銀行'],
    '011': ['上海', '上海銀', '上海商銀'],
    '012': ['富邦', '北富銀', '台北富邦'],
    '013': ['國泰', '國泰世華'],
    '016': ['高銀', '高雄銀行'],
    '017': ['兆豐', '兆豐銀', '兆豐商銀'],
    '018': ['農金', '農業金庫'],
    '021': ['花旗'],
    '048': ['王道', '王道銀'],
    '050': ['台企', '企銀', '台企銀', '台灣企銀', '中小企銀'],
    '052': ['渣打', '渣打銀'],
    '053': ['台中銀', '台中商銀'],
    '054': ['京城', '京城銀'],
    '081': ['匯豐', '滙豐'],
    '101': ['瑞興'],
    '102': ['華泰'],
    '103': ['新光', '新光銀'],
    '104': ['台北五信'],
    '108': ['陽信', '陽信銀'],
    '114': ['基隆一信'],
    '115': ['基隆二信'],
    '118': ['板信', '板信銀'],
    '119': ['淡水一信'],
    '130': ['新竹一信'],
    '132': ['新竹三信'],
    '146': ['台中二信'],
    '147': ['三信', '三信商銀'],
    '162': ['彰化六信'],
    '204': ['高雄三信'],
    '215': ['花蓮一信'],
    '216': ['花蓮二信'],
    '700': ['郵局', '中華郵政'],
    '803': ['聯邦', '聯邦銀'],
    '805': ['遠東', '遠銀', '遠東商銀'],
    '806': ['元大', '元大銀'],
    '807': ['永豐', '永豐銀'],
    '808': ['玉山', '玉山銀'],
    '809': ['凱基', '凱基銀'],
    '810': ['星展', '星展銀'],
    '812': ['台新', '台新銀'],
    '815': ['日盛'],
    '816': ['安泰', '安泰銀'],
    '822': ['中信', '中國信託'],
    '823': ['將來', '將來銀行'],
    '824': ['連線', 'LINE', 'LINEBANK'],
    '826': ['樂天', '樂天銀行']
  };

  // 全域狀態
  const state = {
    cfg: { gasUrl: '', clientId: '', title: '2026 南市圖推廣組經費控管系統' },
    sessionId: '',
    idToken: '',
    user: null, // { email, username, role, unit, ext, picture }
    staffList: [],
    expenseSources: [],
    expenseMethods: [],
    voucherTypes: [],
    voucherTypeMap: {},
    payees: [],
    printSheets: [],
    records: [],
    vouchers: [],
    nextSerialMap: {},
    blankReuseSerialMap: {},
    addSubRecords: [],
    nextAddSub2Map: {},
    recoverUsedByCode3: {},
    internalTransfers: [],
    tempPayees: [],
    addSubMode: 'SINGLE',
    extBridge: { ready: false, version: '' },
    currentTransferProject: null,
    budgetOverview: null,
    spreadsheetId: '13MdWvpfXDd37HEJHHaVF4CuufxObimVmmk7o-BedYLI',
    activeYear: '',
    activeDept: '',
    activeContext: null,
    databases: [],
    banksIndex: [], // [{ canonical, code, name, searchNorm, searchCompact }]
    banksLoaded: false,

    // UI 狀態
    activeTab: 'dashboard',
    dashSubTab: 'projects',
    internalHideZero: false,
    expandedProjectNames: {},
    expandedSubjectCodes: {},
    expandedSubsidyGroups: {},
    formMode: 'CREATE', // 'CREATE' | 'EDIT'
    editingOriginalCode: '',
    editingFallbackRow: 0,
    payeeCardCounter: 0,
    recordsPage: 1,
    recordsPageSize: 25,
    selectedPendingSet: {},
    currentPrintVoucher: null,
    currentPrintDetails: { items: [], reason: '', evalDate: '', deliveryDate: '', deliveryPlace: '' },
    isBusy: false,
    trialBaseline: null
  };

  // =========================================================================
  // --- 工具函式 ---
  // =========================================================================

  function esc(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtMoney(n) {
    const num = Number(n || 0);
    if (isNaN(num)) return '0';
    return num.toLocaleString('zh-TW');
  }

  function normText(s) {
    return String(s || '').replace(/臺/g, '台').toUpperCase().trim();
  }

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = ('0' + (d.getMonth() + 1)).slice(-2);
    const day = ('0' + d.getDate()).slice(-2);
    return y + '-' + m + '-' + day;
  }

  function isoToRoc(iso) {
    if (!iso) return '';
    const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return iso;
    return (Number(m[1]) - 1911) + '年' + m[2] + '月' + m[3] + '日';
  }

  function todayRocSlash() {
    const d = new Date();
    const rocY = d.getFullYear() - 1911;
    const m = ('0' + (d.getMonth() + 1)).slice(-2);
    const day = ('0' + d.getDate()).slice(-2);
    return rocY + '/' + m + '/' + day;
  }

  function showToast(msg, type) {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const el = document.createElement('div');
    const styles = {
      success: 'bg-emerald-600 text-white border-emerald-700',
      error: 'bg-red-600 text-white border-red-700',
      info: 'bg-slate-800 text-white border-slate-900',
      warn: 'bg-amber-500 text-slate-950 border-amber-600'
    };
    el.className = 'pointer-events-auto px-4 py-3 rounded-xl shadow-lg border text-sm font-semibold flex items-start justify-between gap-3 transition-all ' + (styles[type] || styles.info);
    el.innerHTML = '<span>' + esc(msg) + '</span><button type="button" class="opacity-75 hover:opacity-100 font-bold leading-none">&times;</button>';
    el.querySelector('button').onclick = function () { el.remove(); };
    container.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.remove();
    }, type === 'error' ? 7000 : 4200);
  }

  function getEffectiveRole() {
    if (state.activeContext && state.activeContext.effectiveRole) {
      return state.activeContext.effectiveRole;
    }
    if (!state.user) return '體驗帳號';
    const baseRole = String(state.user.role || '體驗帳號').trim();
    if (baseRole === '管理員' || baseRole === '體驗帳號') return baseRole;
    const yrNum = parseInt(String(state.activeYear || '').replace(/\D/g, ''), 10);
    const userDept = String(state.user.defaultDept || '').trim();
    if (!isNaN(yrNum) && yrNum <= 115 && userDept && userDept !== '推廣組') {
      return '體驗帳號';
    }
    return baseRole;
  }

  function isYearTrialLocked() {
    if (!state.user) return false;
    return getEffectiveRole() === '體驗帳號' && state.user.role !== '體驗帳號';
  }

  function isReviewer() {
    const r = getEffectiveRole();
    return r === '審核者' || r === '管理員';
  }

  function isProjectController() {
    return getEffectiveRole() === '計畫預控';
  }

  function getManagedCode3Set() {
    const list = (state.activeContext && Array.isArray(state.activeContext.managedCode3List))
      ? state.activeContext.managedCode3List
      : [];
    const s = {};
    list.forEach(function (c) { if (c) s[String(c).trim()] = true; });
    return s;
  }

  function canEditVoucher(v) {
    if (!v) return false;
    if (!v.isApproved) return true;
    if (isReviewer() || isTrialUser()) return true;
    if (isProjectController()) {
      const mSet = getManagedCode3Set();
      return Boolean(v.code3 && mSet[v.code3]);
    }
    return false;
  }

  function canEditProject(p) {
    if (!p) return false;
    if (isReviewer() || isTrialUser()) return true;
    if (isProjectController()) {
      const mSet = getManagedCode3Set();
      return (p.allocations || []).some(function (a) { return a.code3 && mSet[a.code3]; });
    }
    return false;
  }

  function isTrialUser() {
    return getEffectiveRole() === '體驗帳號';
  }

  // =========================================================================
  // --- 設定載入與後端 API 通訊 ---
  // =========================================================================

  function loadConfig() {
    const base = window.TNML_CONFIG || {};
    try { localStorage.removeItem(LOCAL_CFG_KEY); } catch (e) {}

    state.cfg.gasUrl = String(base.GAS_WEB_APP_URL || '').trim();
    state.cfg.clientId = String(base.GOOGLE_CLIENT_ID || '').trim();
    state.cfg.title = String(base.SYSTEM_TITLE || (new Date().getFullYear() + ' 南市圖經費控管系統')).trim();

    document.title = state.cfg.title;
    const t1 = document.getElementById('authSystemTitle');
    const t2 = document.getElementById('appSystemTitle');
    if (t1) t1.textContent = state.cfg.title;
    if (t2) t2.textContent = state.cfg.title;
  }

  async function callGasApi(action, payload, extraOpts) {
    if (!state.cfg.gasUrl) {
      throw new Error('尚未設定 GAS 網頁應用程式網址 (GAS_WEB_APP_URL)。');
    }
    const opts = extraOpts || {};
    const rawPayload = payload || {};
    const mergedPayload = Object.assign({}, rawPayload);
    if (action !== 'googleLogin' && action !== 'logout' && action !== 'validateSession' && action !== 'getBankDirectory') {
      if (mergedPayload.year === undefined && state.activeYear) mergedPayload.year = state.activeYear;
      if (mergedPayload.dept === undefined && state.activeDept) mergedPayload.dept = state.activeDept;
    }
    const bodyObj = {
      action: action,
      sessionId: opts.sessionId !== undefined ? opts.sessionId : state.sessionId,
      idToken: opts.idToken !== undefined ? opts.idToken : state.idToken,
      payload: mergedPayload
    };

    // 使用 text/plain;charset=utf-8 避免跨網域 CORS OPTIONS 預檢失敗
    const resp = await fetch(state.cfg.gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(bodyObj),
      redirect: 'follow'
    });

    if (!resp.ok) {
      throw new Error('連線至 GAS 伺服器失敗 (HTTP ' + resp.status + ')');
    }

    const res = await resp.json();
    if (res && res.unauthorized) {
      handleUnauthorized(res.error || '登入階段已過期或未授權，請重新登入。');
      throw new Error(res.error || '未授權');
    }
    if (res && res.sessionId && res.sessionId !== state.sessionId) {
      state.sessionId = res.sessionId;
      persistSession();
    }
    return res;
  }

  function persistSession() {
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
        sessionId: state.sessionId,
        idToken: state.idToken,
        user: state.user
      }));
    } catch (e) {}
  }

  function clearPersistedSession() {
    state.sessionId = '';
    state.idToken = '';
    state.user = null;
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (e) {}
  }

  // =========================================================================
  // --- Google 登入驗證與「辦公室人員」權限入口 ---
  // =========================================================================

  function setAuthLoading(isLoading, msg) {
    const loadingBox = document.getElementById('authLoadingBox');
    const signInBox = document.getElementById('googleSignInBox');
    const textEl = document.getElementById('authLoadingText');
    if (textEl && msg) textEl.textContent = msg;
    if (loadingBox) loadingBox.classList.toggle('hidden', !isLoading);
    if (signInBox) signInBox.classList.toggle('hidden', isLoading);
  }

  function showAuthError(msg) {
    const box = document.getElementById('authErrorBox');
    if (!box) return;
    if (!msg) {
      box.classList.add('hidden');
      box.textContent = '';
    } else {
      box.textContent = msg;
      box.classList.remove('hidden');
    }
  }

  function handleUnauthorized(msg) {
    clearPersistedSession();
    document.getElementById('appView').classList.add('hidden');
    document.getElementById('authView').classList.remove('hidden');
    setAuthLoading(false);
    showAuthError(msg);
    renderGoogleButton();
  }

  async function handleGoogleCredentialResponse(response) {
    if (!response || !response.credential) {
      showAuthError('未取得 Google 登入憑證，請重試。');
      return;
    }
    showAuthError('');
    setAuthLoading(true, '正在核對「辦公室人員」授權名單...');

    try {
      const idToken = response.credential;
      const res = await callGasApi('googleLogin', { clientId: state.cfg.clientId }, { sessionId: '', idToken: idToken });
      if (!res || !res.authenticated) {
        setAuthLoading(false);
        showAuthError((res && res.error) ? res.error : '您的 Google 帳號未被授權進入此系統。');
        if (window.google && window.google.accounts && window.google.accounts.id) {
          window.google.accounts.id.disableAutoSelect();
        }
        return;
      }

      state.sessionId = res.sessionId;
      state.idToken = idToken;
      state.user = res.user;
      state.staffList = res.staffList || [];
      persistSession();

      enterMainApp();
    } catch (err) {
      setAuthLoading(false);
      showAuthError('登入驗證連線失敗：' + err.message);
    }
  }

  function renderGoogleButton() {
    const btnContainer = document.getElementById('g_id_signin');
    if (!state.cfg.gasUrl || !state.cfg.clientId) {
      if (btnContainer) btnContainer.innerHTML = '';
      showAuthError('尚未偵測到系統連線參數，請確認 config.js 設定。');
      return;
    }

    let attempts = 0;
    const tryInit = function () {
      attempts++;
      if (window.google && window.google.accounts && window.google.accounts.id) {
        btnContainer.innerHTML = '';
        window.google.accounts.id.initialize({
          client_id: state.cfg.clientId,
          callback: handleGoogleCredentialResponse,
          auto_select: false
        });
        window.google.accounts.id.renderButton(btnContainer, {
          theme: 'outline',
          size: 'large',
          text: 'signin_with',
          shape: 'rectangular',
          logo_alignment: 'left',
          width: 280,
          locale: 'zh-TW'
        });
      } else if (attempts < 40) {
        setTimeout(tryInit, 200);
      } else {
        showAuthError('無法載入 Google 登入元件，請檢查網路連線或瀏覽器廣告阻擋設定。');
      }
    };
    tryInit();
  }

  async function tryRestoreSavedSession() {
    if (!state.cfg.gasUrl || !state.cfg.clientId) {
      renderGoogleButton();
      return;
    }

    let saved = null;
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) saved = JSON.parse(raw);
    } catch (e) {}

    if (!saved || (!saved.sessionId && !saved.idToken)) {
      renderGoogleButton();
      return;
    }

    state.sessionId = saved.sessionId || '';
    state.idToken = saved.idToken || '';
    state.user = saved.user || null;

    setAuthLoading(true, '正在恢復您的登入狀態...');
    try {
      const res = await callGasApi('validateSession', {});
      if (res && res.authenticated) {
        state.sessionId = res.sessionId;
        state.user = res.user;
        state.staffList = res.staffList || [];
        persistSession();
        enterMainApp();
        return;
      }
    } catch (e) {
      // handleUnauthorized 已處理或進入下方重新登入
    }
    clearPersistedSession();
    setAuthLoading(false);
    renderGoogleButton();
  }

  async function handleLogout() {
    if (!confirm('確定要登出經費控管系統嗎？')) return;
    try {
      if (state.sessionId) {
        await callGasApi('logout', {});
      }
    } catch (e) {}
    if (window.google && window.google.accounts && window.google.accounts.id) {
      window.google.accounts.id.disableAutoSelect();
    }
    clearPersistedSession();
    document.getElementById('appView').classList.add('hidden');
    document.getElementById('authView').classList.remove('hidden');
    setAuthLoading(false);
    showAuthError('');
    renderGoogleButton();
  }

  // =========================================================================
  // --- 進入主系統與載入全表初始化資料 ---
  // =========================================================================

  async function enterMainApp() {
    document.getElementById('authView').classList.add('hidden');
    document.getElementById('appView').classList.remove('hidden');

    renderUserHeader();
    resetFormToCreate();
    await refreshAllData(true);
    loadBanksInBackground();
  }

  function renderUserHeader() {
    if (!state.user) return;
    document.getElementById('userNameBadge').textContent = state.user.username || state.user.email;
    const roleEl = document.getElementById('userRoleBadge');
    const effRole = getEffectiveRole();
    const trialMode = isTrialUser();
    const yrLocked = isYearTrialLocked();
    roleEl.textContent = yrLocked
      ? '🧪 115體驗帳號（切116正式）'
      : (trialMode ? '🧪 體驗帳號（僅模擬）' : effRole);
    if (trialMode) {
      roleEl.className = 'ml-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300';
    } else if (effRole === '管理員') {
      roleEl.className = 'ml-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-purple-100 text-purple-800';
    } else if (effRole === '審核者') {
      roleEl.className = 'ml-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800';
    } else if (effRole === '計畫預控') {
      const mg = (state.activeContext && state.activeContext.managedGroups) || (state.user && state.user.managedGroups) || [];
      roleEl.textContent = '🧭 計畫預控' + (mg.length > 0 ? '（' + mg.join('、') + '）' : '');
      roleEl.className = 'ml-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-teal-100 text-teal-800 border border-teal-300';
    } else {
      roleEl.className = 'ml-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800';
    }

    const trialBanner = document.getElementById('trialModeBanner');
    const trialBannerText = document.getElementById('trialModeBannerText');
    const switch116Btn = document.getElementById('trialSwitch116Btn');
    const restoreHint = document.getElementById('trialModeRestoreHint');
    if (trialBanner) trialBanner.classList.toggle('hidden', !trialMode);
    if (trialBannerText) {
      if (yrLocked) {
        trialBannerText.innerHTML =
          '<span class="font-bold">🧪 115 年度體驗模式</span>：115 年度僅開放「推廣組」正式寫入，其他組別於 115 年度為體驗帳號（可模擬操作、不寫入試算表）。若要以「<strong>' +
          esc(state.user.role || '一般同仁') + '</strong>」正式權限作業，請切換至 <strong>116 年度</strong>。';
      } else {
        trialBannerText.innerHTML =
          '<span class="font-bold">🧪 體驗帳號（沙盒試用模式）</span>：您可完整試用新增簽付單（含多受款人自動配號）、修改、刪除、批示審核與 A4 動支單列印；<strong class="text-red-700">所有操作皆僅於本機瀏覽器模擬，絕不會寫入 Google 試算表</strong>。';
      }
    }
    if (switch116Btn) {
      const has116 = (state.databases || []).some(function (d) { return d.year === '116'; });
      switch116Btn.classList.toggle('hidden', !(yrLocked && has116));
      switch116Btn.onclick = function () {
        const ySel = document.getElementById('contextYearSelect');
        if (ySel) {
          ySel.value = '116';
          ySel.dispatchEvent(new Event('change'));
        }
      };
    }
    if (restoreHint) restoreHint.classList.toggle('hidden', yrLocked);

    const avatar = document.getElementById('userAvatar');
    if (state.user.picture) {
      avatar.src = state.user.picture;
      avatar.classList.remove('hidden');
    } else {
      avatar.classList.add('hidden');
    }

    // 審核分頁角色控管顯示（體驗帳號亦可於沙盒內體驗完整審核流程，但不寫入試算表）
    const revBox = document.getElementById('reviewerControlsBox');
    const nonRevBox = document.getElementById('nonReviewerNoticeBox');
    const selAllCb = document.getElementById('selectAllPendingCheckbox');
    const trialAppNote = document.getElementById('trialApprovalNote');
    if (trialAppNote) trialAppNote.classList.toggle('hidden', !trialMode);
    if (isReviewer() || trialMode) {
      revBox.classList.remove('hidden');
      nonRevBox.classList.add('hidden');
      if (selAllCb) selAllCb.disabled = false;
    } else {
      revBox.classList.add('hidden');
      nonRevBox.classList.remove('hidden');
      if (selAllCb) selAllCb.disabled = true;
    }

    const manualWrap = document.getElementById('manualVoucherCodeWrap');
    if (manualWrap) {
      manualWrap.classList.toggle('hidden', !(isReviewer() || trialMode));
    }
    const navAddSub = document.getElementById('navTabAddSub');
    if (navAddSub) {
      navAddSub.classList.toggle('hidden', !(isReviewer() || isProjectController() || trialMode));
    }
    const nyBtn = document.getElementById('openNewYearModalBtn');
    if (nyBtn) {
      nyBtn.classList.toggle('hidden', !(state.user && state.user.role === '管理員'));
    }
    const subBtn = document.getElementById('openAddSubsidyBtn');
    if (subBtn) {
      subBtn.classList.toggle('hidden', !isReviewer());
    }
  }

  function renderContextSelectors() {
    const yrSel = document.getElementById('ctxYearSelect');
    const dpSel = document.getElementById('ctxDeptSelect');
    if (!yrSel || !dpSel) return;
    const dbs = Array.isArray(state.databases) ? state.databases : [];
    if (dbs.length === 0) return;

    const years = [];
    dbs.forEach(function (d) {
      if (d.year && years.indexOf(d.year) === -1) years.push(d.year);
    });
    years.sort(function (a, b) { return (parseInt(b, 10) || 0) - (parseInt(a, 10) || 0); });

    const curRocYr = String(new Date().getFullYear() - 1911);
    const curYr = state.activeYear && years.indexOf(state.activeYear) !== -1
      ? state.activeYear
      : (years.indexOf(curRocYr) !== -1 ? curRocYr : years[0]);
    yrSel.innerHTML = years.map(function (y) {
      const hasArch = dbs.filter(function (x) { return x.year === y; }).every(function (x) { return x.status === '封存'; });
      return '<option value="' + esc(y) + '">' + esc(y) + '年度' + (hasArch ? '(封存)' : '') + '</option>';
    }).join('');
    yrSel.value = curYr;

    const deptsForYr = dbs.filter(function (d) { return d.year === curYr; });
    const curDp = (state.activeDept && deptsForYr.some(function (x) { return x.dept === state.activeDept; }))
      ? state.activeDept
      : (deptsForYr[0] ? deptsForYr[0].dept : '');
    dpSel.innerHTML = deptsForYr.map(function (d) {
      return '<option value="' + esc(d.dept) + '">' + esc(d.dept) + (d.status === '封存' ? '(唯讀)' : '') + '</option>';
    }).join('');
    dpSel.value = curDp;

    const titleEl = document.getElementById('appSystemTitle');
    if (titleEl && curYr && curDp) {
      const rocNum = parseInt(curYr, 10);
      const adYr = !isNaN(rocNum) ? (rocNum + 1911) : curYr;
      titleEl.textContent = adYr + ' 南市圖' + curDp + '經費控管系統';
    }
    updateContextBanner();
  }

  function updateContextBanner() {
    const banner = document.getElementById('contextAlertBanner');
    const txt = document.getElementById('contextAlertText');
    if (!banner || !txt) return;
    const ctx = state.activeContext;
    if (!ctx) { banner.classList.add('hidden'); return; }

    const curRocYr = String(new Date().getFullYear() - 1911);
    const userDept = (state.user && state.user.defaultDept) || '推廣組';
    const notices = [];
    if (ctx.isArchived) notices.push('🔒 此年度已封存為唯讀');
    else if (ctx.year !== curRocYr) notices.push('📅 正在檢視非當年度（' + ctx.year + ' 年度；目前為 ' + curRocYr + ' 年度）');
    if (ctx.dept !== userDept) notices.push('🏢 正在檢視其他組別：' + ctx.dept + '（仍可互寫，將記錄建立者／修改者）');

    if (notices.length === 0) {
      banner.classList.add('hidden');
      return;
    }
    txt.textContent = notices.join('　｜　');
    banner.className = ctx.isArchived
      ? 'bg-red-50 border-b border-red-300 py-2 px-4 text-xs sm:text-sm text-red-900'
      : 'bg-sky-50 border-b border-sky-300 py-2 px-4 text-xs sm:text-sm text-sky-950';
    banner.classList.remove('hidden');
  }

  function openNewYearModal() {
    const dbs = state.databases || [];
    const years = [];
    const allDepts = ['推廣組', '行政組', '讀服組', '館發組', '公園總館', '鹽埕'];
    dbs.forEach(function (d) {
      if (d.year && years.indexOf(d.year) === -1) years.push(d.year);
      if (d.dept && allDepts.indexOf(d.dept) === -1) allDepts.push(d.dept);
    });
    years.sort(function (a, b) { return (parseInt(b, 10) || 0) - (parseInt(a, 10) || 0); });
    const maxY = parseInt(years[0] || '116', 10) || 116;
    const nextY = String(maxY + 1);

    document.getElementById('ny_targetYear').value = nextY;
    document.getElementById('ny_budgetCode').value = nextY + '-1-0253261100';
    document.getElementById('ny_sourceYear').innerHTML = years.map(function (y) {
      return '<option value="' + esc(y) + '">' + esc(y) + ' 年度</option>';
    }).join('');
    document.getElementById('ny_deptCheckboxes').innerHTML = allDepts.map(function (dp) {
      return '<label class="inline-flex items-center gap-2 p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-violet-50 cursor-pointer">' +
        '<input type="checkbox" class="ny-dept-chk w-4 h-4 rounded border-slate-300 text-violet-600" value="' + esc(dp) + '" checked />' +
        '<span class="font-medium text-slate-800">' + esc(dp) + '</span>' +
      '</label>';
    }).join('');
    document.getElementById('ny_resultBox').classList.add('hidden');
    openModal('newYearModal');
  }

  function setGlobalLoading(show, text) {
    const bar = document.getElementById('globalLoadingBar');
    const txt = document.getElementById('globalLoadingText');
    if (txt && text) txt.textContent = text;
    if (bar) bar.classList.toggle('hidden', !show);
  }

  async function refreshAllData(isInitial) {
    if (state.isBusy) return;
    const refreshBtn = document.getElementById('refreshAllBtn');
    const refreshIcon = document.getElementById('refreshBtnIcon');
    if (refreshBtn) refreshBtn.disabled = true;
    if (refreshIcon) refreshIcon.classList.add('animate-spin', 'inline-block');
    setGlobalLoading(true, isInitial ? '正在載入最新經費總覽、簽證號與簽付紀錄...' : '正在重新同步試算表資料...');
    setActionOverlay(
      true,
      isInitial ? '正在載入系統資料...' : '🔄 正在重新同步試算表...',
      '正在讀取最新經費總覽、簽證號與簽付紀錄，請稍候並勿操作畫面。'
    );
    try {
      const res = await callGasApi('getInitialData', {});
      if (!res || !res.success) {
        throw new Error((res && res.error) || '讀取初始化資料失敗');
      }
      state.trialBaseline = null;
      applyInitialData(res);
      if (!isInitial) showToast(isTrialUser() ? '已從試算表重新載入唯讀基準資料（模擬資料已還原）！' : '已同步最新試算表資料！', 'success');
    } catch (err) {
      showToast('資料載入失敗：' + err.message, 'error');
    } finally {
      setGlobalLoading(false);
      setActionOverlay(false);
      if (refreshBtn) refreshBtn.disabled = false;
      if (refreshIcon) refreshIcon.classList.remove('animate-spin', 'inline-block');
    }
  }

  function setActionOverlay(show, title, sub) {
    state.isBusy = Boolean(show);
    const ov = document.getElementById('actionLoadingOverlay');
    const tEl = document.getElementById('actionLoadingTitle');
    const sEl = document.getElementById('actionLoadingSub');
    if (tEl && title) tEl.textContent = title;
    if (sEl && sub) sEl.textContent = sub;
    if (ov) ov.classList.toggle('hidden', !show);
  }

  function applyInitialData(data) {
    if (data.user) {
      state.user = data.user;
      renderUserHeader();
    }
    if (Array.isArray(data.staffList)) state.staffList = data.staffList;
    if (Array.isArray(data.expenseSources)) state.expenseSources = data.expenseSources;
    if (Array.isArray(data.expenseMethods)) {
      state.expenseMethods = data.expenseMethods.slice();
      if (state.expenseMethods.indexOf('請購中') === -1) state.expenseMethods.push('請購中');
    }
    if (Array.isArray(data.voucherTypes)) {
      state.voucherTypes = data.voucherTypes;
      state.voucherTypeMap = {};
      state.voucherTypes.forEach(function (vt) {
        state.voucherTypeMap[vt.baseCode] = vt;
        state.voucherTypeMap[vt.short3] = vt;
      });
    }
    if (Array.isArray(data.payees)) state.payees = data.payees;
    if (Array.isArray(data.printSheets)) state.printSheets = data.printSheets;
    state.records = data.records || [];
    state.vouchers = data.vouchers || [];
    state.nextSerialMap = data.nextSerialMap || {};
    state.blankReuseSerialMap = data.blankReuseSerialMap || {};
    state.addSubRecords = data.addSubRecords || [];
    state.nextAddSub2Map = data.nextAddSub2Map || {};
    state.recoverUsedByCode3 = data.recoverUsedByCode3 || {};
    state.internalTransfers = data.internalTransfers || [];
    if (Array.isArray(data.tempPayees)) {
      state.tempPayees = data.tempPayees;
    }
    state.budgetOverview = data.budgetOverview || null;
    if (data.spreadsheetId) state.spreadsheetId = data.spreadsheetId;
    if (Array.isArray(data.databases)) state.databases = data.databases;
    if (data.context) {
      state.activeContext = data.context;
      state.activeYear = data.context.year;
      state.activeDept = data.context.dept;
    }
    renderContextSelectors();
    renderUserHeader();

    if (isTrialUser() && state.budgetOverview && !state.trialBaseline) {
      captureTrialBaseline();
    }

    const sheetLink = document.getElementById('openSpreadsheetLink');
    if (sheetLink) {
      sheetLink.href = 'https://docs.google.com/spreadsheets/d/' + state.spreadsheetId + '/edit';
    }
    const now = new Date();
    document.getElementById('lastSyncTimeText').textContent =
      '最後同步 ' + ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2) + ':' + ('0' + now.getSeconds()).slice(-2);

    // 更新導覽列徽章數字
    document.getElementById('recordsCountBadge').textContent = state.vouchers.length;
    const pendingCount = state.vouchers.filter(function (v) { return !v.isApproved && !v.isBlankSlot; }).length;
    document.getElementById('pendingCountBadge').textContent = pendingCount;
    const itBadge = document.getElementById('internalTransferCountBadge');
    if (itBadge) itBadge.textContent = state.internalTransfers.length;
    updateTempPayeeBadge();

    populateFormStaticOptions();
    populateFilterDropdowns();
    renderDashboard();
    renderRecordsTable();
    renderApprovalTable();
    renderAddSubTab();
    updateFormHintsAndTotals();
  }

  // =========================================================================
  // --- 體驗帳號（沙盒試用模式）：本機模擬增刪改審核，絕不寫入試算表 ---
  // =========================================================================

  function aggregateVouchersStats_(vouchers) {
    const byProj = {};
    const byProjCode = {};
    const deductedByCode = {}; // 已扣目前餘額 (E欄)：已審核 OR 請購中
    let pendingCount = 0;
    let pendingAmount = 0;
    let procuringCount = 0;
    let procuringAmount = 0;

    (vouchers || []).forEach(function (v) {
      const amt = Number(v.totalAmount) || 0;
      const rowCnt = (v.payees && v.payees.length) ? v.payees.length : 1;
      const isProc = !v.isApproved && v.method === '請購中';
      if (!v.isApproved) {
        pendingCount++;
        pendingAmount += amt;
        if (isProc) {
          procuringCount++;
          procuringAmount += amt;
        }
      }
      if ((v.isApproved || isProc) && v.code3) {
        deductedByCode[v.code3] = (deductedByCode[v.code3] || 0) + amt;
      }
      if (v.source) {
        if (!byProj[v.source]) byProj[v.source] = { total: 0, approved: 0, pending: 0, count: 0 };
        byProj[v.source].total += amt;
        byProj[v.source].count += rowCnt;
        if (v.isApproved) byProj[v.source].approved += amt;
        else byProj[v.source].pending += amt;
        if (v.code3) {
          const pk = v.source + '||' + v.code3;
          byProjCode[pk] = (byProjCode[pk] || 0) + amt;
        }
      }
    });

    return {
      byProj: byProj,
      byProjCode: byProjCode,
      deductedByCode: deductedByCode,
      pendingCount: pendingCount,
      pendingAmount: pendingAmount,
      procuringCount: procuringCount,
      procuringAmount: procuringAmount
    };
  }

  function aggregateAddSubStats_(records) {
    const byCode = {};
    (records || []).forEach(function (r) {
      const c3 = r.code3 || '';
      if (!c3) return;
      if (!byCode[c3]) byCode[c3] = { added: 0, reduced: 0, recovered: 0 };
      const amt = Number(r.amount) || 0;
      if (r.method === '加簽') byCode[c3].added += amt;
      else if (r.method === '減簽') byCode[c3].reduced += amt;
      else if (r.method === '收回' || r.method === '支出收回') byCode[c3].recovered += amt;
    });
    return byCode;
  }

  function captureTrialBaseline() {
    if (!state.budgetOverview) return;
    state.trialBaseline = {
      budgetOverview: JSON.parse(JSON.stringify(state.budgetOverview)),
      stats: aggregateVouchersStats_(state.vouchers),
      addSubStats: aggregateAddSubStats_(state.addSubRecords)
    };
  }

  function trialAllocateNextCode(baseCode15, excludeVoucherCode) {
    const used = {};
    state.vouchers.forEach(function (v) {
      if (excludeVoucherCode && v.voucherCode === excludeVoucherCode) return;
      if (/^\d+-\d+-\d{10}$/.test(v.voucherCode || '') && v.voucherCode.slice(0, 15) === baseCode15) {
        const tail3 = parseInt(v.voucherCode.slice(15), 10);
        if (tail3 >= 1) used[tail3] = true;
      }
    });
    const recUsed = state.recoverUsedByCode3[baseCode15.slice(-3)] || {};
    let n = 1;
    while (used[n] || recUsed[n]) n++;
    return baseCode15 + ('000' + n).slice(-3);
  }

  function trialRecomputeClientState() {
    // 0. 重算 recoverUsedByCode3 與 nextAddSub2Map
    const recMap = {};
    const used2Map = {};
    (state.addSubRecords || []).forEach(function (r) {
      const code = String(r.code || '').trim();
      if (r.method === '收回' || r.method === '支出收回') {
        const m6 = code.match(/^(\d{3})(\d{3})$/);
        const m18 = code.match(/^\d+-\d+-0*(\d{3})(\d{3})$/);
        const c3 = m6 ? m6[1] : (m18 ? m18[1] : '');
        const t3 = m6 ? parseInt(m6[2], 10) : (m18 ? parseInt(m18[2], 10) : 0);
        if (c3 && t3 >= 1) {
          if (!recMap[c3]) recMap[c3] = {};
          recMap[c3][t3] = code;
        }
      } else if (/^\d{5}$/.test(code)) {
        const c3 = code.slice(0, 3);
        const t2 = parseInt(code.slice(3, 5), 10);
        if (t2 >= 1) {
          if (!used2Map[c3]) used2Map[c3] = {};
          used2Map[c3][t2] = true;
        }
      }
    });
    state.recoverUsedByCode3 = recMap;
    const next2 = {};
    Object.keys(state.voucherTypeMap || {}).forEach(function (k) {
      if (/^\d{3}$/.test(k)) {
        const u = used2Map[k] || {};
        let n = 1;
        while (u[n]) n++;
        next2[k] = n < 100 ? ('00' + n).slice(-2) : String(n);
      }
    });
    state.nextAddSub2Map = next2;

    // 1. 重算每個 15 碼科目的下一個自動補缺流水號（含支出收回佔號保護）
    const newNextMap = {};
    Object.keys(state.voucherTypeMap || {}).forEach(function (k) {
      if (k.length === 15) {
        newNextMap[k] = trialAllocateNextCode(k, null).slice(15);
      }
    });
    state.nextSerialMap = newNextMap;

    // 2. 依初始基準與目前模擬簽付單／加減簽重算經費總覽
    if (state.trialBaseline && state.trialBaseline.budgetOverview) {
      const baseBo = state.trialBaseline.budgetOverview;
      const baseSt = state.trialBaseline.stats;
      const baseAs = state.trialBaseline.addSubStats || {};
      const curSt = aggregateVouchersStats_(state.vouchers);
      const curAs = aggregateAddSubStats_(state.addSubRecords);
      const bo = JSON.parse(JSON.stringify(baseBo));

      bo.pendingSummary = {
        voucherCount: curSt.pendingCount,
        totalAmount: curSt.pendingAmount,
        procuringCount: curSt.procuringCount,
        procuringAmount: curSt.procuringAmount
      };

      const newProjMap = {};
      (bo.projects || []).forEach(function (p) {
        const bP = baseSt.byProj[p.name] || { total: 0, approved: 0, pending: 0, count: 0 };
        const cP = curSt.byProj[p.name] || { total: 0, approved: 0, pending: 0, count: 0 };
        p.usedTotal = Math.max(0, p.usedTotal + (cP.total - bP.total));
        p.approvedUsed = Math.max(0, p.approvedUsed + (cP.approved - bP.approved));
        p.pendingUsed = Math.max(0, p.pendingUsed + (cP.pending - bP.pending));
        p.recordCount = Math.max(0, p.recordCount + (cP.count - bP.count));
        p.remaining = p.totalBudget - p.usedTotal;
        (p.allocations || []).forEach(function (a) {
          const pk = p.name + '||' + a.code3;
          const deltaPC = (curSt.byProjCode[pk] || 0) - (baseSt.byProjCode[pk] || 0);
          a.used = Math.max(0, a.used + deltaPC);
          a.remaining = a.allocated - a.used;
        });
        newProjMap[p.name] = p;
      });
      bo.projectMap = newProjMap;

      let totalIntSpentDelta = 0, totalIntAddDelta = 0, totalIntRedDelta = 0, totalIntRecDelta = 0;
      const newSubMap = {};
      const applySubDelta = function (sub, isInternal) {
        const spendDelta = (curSt.deductedByCode[sub.code3] || 0) - (baseSt.deductedByCode[sub.code3] || 0);
        const bA = baseAs[sub.code3] || { added: 0, reduced: 0, recovered: 0 };
        const cA = curAs[sub.code3] || { added: 0, reduced: 0, recovered: 0 };
        const addDelta = cA.added - bA.added;
        const redDelta = cA.reduced - bA.reduced;
        const recDelta = cA.recovered - bA.recovered;
        const balDelta = -spendDelta + addDelta - redDelta + recDelta;
        if (spendDelta !== 0 || addDelta !== 0 || redDelta !== 0 || recDelta !== 0) {
          sub.totalSpent += spendDelta;
          sub.added += addDelta;
          sub.reduced += redDelta;
          sub.recovered += recDelta;
          sub.netAdjusted = sub.added - sub.reduced;
          sub.balance += balDelta;
          sub.allocatable += balDelta;
          if (isInternal) {
            totalIntSpentDelta += spendDelta;
            totalIntAddDelta += addDelta;
            totalIntRedDelta += redDelta;
            totalIntRecDelta += recDelta;
          }
        }
        if (sub.voucherBaseCode) newSubMap[sub.voucherBaseCode] = sub;
        if (sub.code3) newSubMap[sub.code3] = sub;
      };
      (bo.internalSubjects || []).forEach(function (s) { applySubDelta(s, true); });
      if (bo.internalTotals) {
        const intBalDelta = -totalIntSpentDelta + totalIntAddDelta - totalIntRedDelta + totalIntRecDelta;
        bo.internalTotals.totalSpent += totalIntSpentDelta;
        bo.internalTotals.added += totalIntAddDelta;
        bo.internalTotals.reduced += totalIntRedDelta;
        bo.internalTotals.recovered += totalIntRecDelta;
        bo.internalTotals.netAdjusted = bo.internalTotals.added - bo.internalTotals.reduced;
        bo.internalTotals.balance += intBalDelta;
        bo.internalTotals.allocatable += intBalDelta;
      }
      // 同步重算經常門／資本門獨立合計
      bo.internalTotalsByDoor = computeDoorTotalsFromList(bo.internalSubjects || []);
      let newSubBalTotal = 0;
      (bo.subsidyGroups || []).forEach(function (g) {
        let gBalDelta = 0, gSpendDelta = 0;
        (g.items || []).forEach(function (s) {
          const prevBal = s.balance;
          const prevSp = s.totalSpent;
          applySubDelta(s, false);
          gBalDelta += (s.balance - prevBal);
          gSpendDelta += (s.totalSpent - prevSp);
        });
        if (g.totals && (gBalDelta !== 0 || gSpendDelta !== 0)) {
          g.totals.totalSpent += gSpendDelta;
          g.totals.balance += gBalDelta;
          g.totals.allocatable += gBalDelta;
        }
        if (g.totals) newSubBalTotal += g.totals.balance;
      });
      if ((bo.subsidyGroups || []).length > 0) {
        bo.subsidyBalanceTotal = newSubBalTotal;
      }
      bo.subjectBalanceMap = newSubMap;
      state.budgetOverview = bo;
    }

    // 3. 更新畫面徽章、篩選器、儀表板與列表
    document.getElementById('recordsCountBadge').textContent = state.vouchers.length;
    const pendingCount = state.vouchers.filter(function (v) { return !v.isApproved && !v.isBlankSlot; }).length;
    document.getElementById('pendingCountBadge').textContent = pendingCount;
    const itBadge = document.getElementById('internalTransferCountBadge');
    if (itBadge) itBadge.textContent = state.internalTransfers.length;
    populateFilterDropdowns();
    renderDashboard();
    renderRecordsTable();
    renderApprovalTable();
    renderAddSubTab();
    updateFormHintsAndTotals();
  }

  // =========================================================================
  // --- 銀行代碼 5,349 筆快取與智慧簡稱索引建立 ---
  // =========================================================================

  function buildBanksSearchIndex(rawBanks) {
    const idx = [];
    (rawBanks || []).forEach(function (pair) {
      const code = String(pair[0] || '').trim();
      const name = String(pair[1] || '').trim();
      if (!code || !name) return;
      const canonical = code + ' ' + name;
      const bank3 = code.slice(0, 3);
      const aliases = BANK_ALIASES[bank3] || [];
      const normName = normText(name);

      // 擷取分行短名（例如「臺灣銀行基隆分行」->「基隆分行」）以支援「台銀基隆」、「806府東」無空白連打搜尋
      let branchPart = normName;
      const bankIdx = normName.indexOf('銀行');
      if (bankIdx !== -1 && bankIdx + 2 < normName.length) {
        branchPart = normName.slice(bankIdx + 2);
      }

      const extraTokens = [bank3 + branchPart];
      aliases.forEach(function (al) {
        const alNorm = normText(al);
        extraTokens.push(alNorm);
        extraTokens.push(alNorm + branchPart);
      });

      const fullCorpus = normText(canonical) + ' ' + extraTokens.join(' ');
      idx.push({
        canonical: canonical,
        code: code,
        name: name,
        searchNorm: fullCorpus,
        searchCompact: fullCorpus.replace(/\s+/g, '')
      });
    });
    state.banksIndex = idx;
    state.banksLoaded = true;
  }

  async function loadBanksInBackground() {
    // 優先從 localStorage 快取載入，達到 0ms 秒開搜尋
    try {
      const cached = localStorage.getItem(BANK_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed && Array.isArray(parsed.banks) && parsed.banks.length > 100) {
          buildBanksSearchIndex(parsed.banks);
          return;
        }
      }
    } catch (e) {}

    try {
      const res = await callGasApi('getBankDirectory', {});
      if (res && res.success && Array.isArray(res.banks)) {
        buildBanksSearchIndex(res.banks);
        try {
          localStorage.setItem(BANK_STORAGE_KEY, JSON.stringify({ ts: Date.now(), banks: res.banks }));
        } catch (e) {}
      }
    } catch (err) {
      console.warn('背景載入銀行代碼失敗:', err);
    }
  }

  function searchBanks(query, limit) {
    const maxItems = limit || 30;
    const q = normText(query);
    if (!q) {
      return state.banksIndex.slice(0, maxItems);
    }
    const qCompact = q.replace(/\s+/g, '');
    const parts = q.split(/\s+/).filter(Boolean);
    const matches = [];

    for (let i = 0; i < state.banksIndex.length; i++) {
      const item = state.banksIndex[i];
      let ok = false;
      if (item.searchNorm.indexOf(q) !== -1 || item.searchCompact.indexOf(qCompact) !== -1) {
        ok = true;
      } else if (parts.length > 1) {
        ok = true;
        for (let p = 0; p < parts.length; p++) {
          if (item.searchNorm.indexOf(parts[p]) === -1) {
            ok = false;
            break;
          }
        }
      }
      if (ok) {
        matches.push(item);
        if (matches.length >= maxItems) break;
      }
    }
    return matches;
  }

  // =========================================================================
  // --- 分頁 1：📊 總經費與各專案經費總覽渲染 ---
  // =========================================================================

  function computeDoorTotalsFromList(subjects) {
    const empty = function () {
      return { count: 0, reserved: 0, balance: 0, allocatable: 0, annualBudget: 0, totalSpent: 0, added: 0, reduced: 0, recovered: 0, netAdjusted: 0 };
    };
    const out = { current: empty(), capital: empty() };
    (subjects || []).forEach(function (s) {
      const b = s.budgetDoor === '資本門' ? out.capital : out.current;
      b.count += 1;
      b.reserved += Number(s.reserved) || 0;
      b.balance += Number(s.balance) || 0;
      b.allocatable += Number(s.allocatable) || 0;
      b.annualBudget += Number(s.annualBudget) || 0;
      b.totalSpent += Number(s.totalSpent) || 0;
      b.added += Number(s.added) || 0;
      b.reduced += Number(s.reduced) || 0;
      b.recovered += Number(s.recovered) || 0;
      b.netAdjusted += Number(s.netAdjusted) || 0;
    });
    return out;
  }

  function renderDashboard() {
    const bo = state.budgetOverview;
    if (!bo) return;

    const it = bo.internalTotals || {};
    document.getElementById('kpiMainBalance').textContent = 'NT$ ' + fmtMoney(it.balance || bo.mainPoolBalance);
    document.getElementById('kpiMainReserved').textContent = '$' + fmtMoney(it.reserved);
    const allocEl = document.getElementById('kpiMainAllocatable');
    allocEl.textContent = '$' + fmtMoney(it.allocatable);
    allocEl.className = (it.allocatable < 0) ? 'text-red-600 font-bold' : 'text-blue-700 font-bold';

    document.getElementById('kpiMainSpent').textContent = 'NT$ ' + fmtMoney(it.totalSpent);
    document.getElementById('kpiMainAnnualBudget').textContent = '$' + fmtMoney(it.annualBudget);
    document.getElementById('kpiMainNetAdj').textContent = '$' + fmtMoney(it.netAdjusted);

    // 經常門 vs 資本門獨立總計卡片
    const byDoor = bo.internalTotalsByDoor || computeDoorTotalsFromList(bo.internalSubjects || []);
    const cur = byDoor.current || { count: 0, reserved: 0, balance: 0, allocatable: 0, annualBudget: 0, totalSpent: 0 };
    const cap = byDoor.capital || { count: 0, reserved: 0, balance: 0, allocatable: 0, annualBudget: 0, totalSpent: 0 };
    const setTxt = function (id, txt) { const el = document.getElementById(id); if (el) el.textContent = txt; };
    setTxt('kpiCurrentCount', cur.count);
    setTxt('kpiCurrentBalance', 'NT$ ' + fmtMoney(cur.balance));
    setTxt('kpiCurrentReserved', '$' + fmtMoney(cur.reserved));
    setTxt('kpiCurrentAllocatable', '$' + fmtMoney(cur.allocatable));
    setTxt('kpiCurrentSpent', '$' + fmtMoney(cur.totalSpent));
    setTxt('kpiCurrentBudget', '$' + fmtMoney(cur.annualBudget));

    setTxt('kpiCapitalCount', cap.count);
    setTxt('kpiCapitalBalance', 'NT$ ' + fmtMoney(cap.balance));
    setTxt('kpiCapitalReserved', '$' + fmtMoney(cap.reserved));
    setTxt('kpiCapitalAllocatable', '$' + fmtMoney(cap.allocatable));
    setTxt('kpiCapitalSpent', '$' + fmtMoney(cap.totalSpent));
    setTxt('kpiCapitalBudget', '$' + fmtMoney(cap.annualBudget));
    const capCard = document.getElementById('kpiCapitalDoorCard');
    if (capCard) capCard.classList.toggle('hidden', (cap.count || 0) === 0);

    setTxt('doorBtnAllCount', (cur.count || 0) + (cap.count || 0));
    setTxt('doorBtnCurCount', cur.count || 0);
    setTxt('doorBtnCapCount', cap.count || 0);

    // 更新組內總經費子分頁標籤項目數
    const intTabBtn = document.querySelector('.dash-subtab[data-subtab="internal"]');
    if (intTabBtn) {
      intTabBtn.textContent = '🏛️ 組內總經費科目 (' + ((bo.internalSubjects || []).length) + '項)';
    }

    const subGroups = bo.subsidyGroups || [];
    const activeSubGroups = subGroups
      .filter(function (g) { return Math.round((g.totals && g.totals.balance) || 0) !== 0; })
      .sort(function (a, b) { return Math.abs((b.totals && b.totals.balance) || 0) - Math.abs((a.totals && a.totals.balance) || 0); });
    const subStatusEl = document.getElementById('kpiSubsidyStatus');
    const subPreviewEl = document.getElementById('kpiSubsidyPreview');
    const subCardEl = document.getElementById('kpiSubsidyCard');
    if (subStatusEl) {
      if (subGroups.length === 0) {
        subStatusEl.textContent = '尚無補助案';
      } else if (activeSubGroups.length === 0) {
        subStatusEl.textContent = subGroups.length + ' 案全數執行完畢';
      } else {
        subStatusEl.textContent = activeSubGroups.length + ' / ' + subGroups.length + ' 案尚有餘額';
      }
    }
    if (subPreviewEl) {
      if (subGroups.length === 0) {
        subPreviewEl.textContent = '專款專用・各自控管';
      } else if (activeSubGroups.length === 0) {
        subPreviewEl.textContent = '所有補助案皆已執行歸零';
      } else {
        const previewParts = activeSubGroups.slice(0, 2).map(function (g) {
          const shortName = String(g.groupName || '').replace(/^\d{3}年/, '').slice(0, 8);
          return shortName + ' $' + fmtMoney((g.totals && g.totals.balance) || 0);
        });
        subPreviewEl.textContent = previewParts.join('・') + (activeSubGroups.length > 2 ? ' 等' + activeSubGroups.length + '案' : '');
      }
    }
    const subPopEl = document.getElementById('kpiSubsidyPopover');
    if (subCardEl) subCardEl.title = '';
    if (subPopEl) {
      if (subGroups.length === 0) {
        subPopEl.innerHTML = '<div class="px-2.5 py-2 text-xs text-slate-400 text-center">尚無補助案／代辦資料</div>';
      } else {
        const popRows = subGroups.map(function (g) {
          const bal = Math.round((g.totals && g.totals.balance) || 0);
          const balCls = bal < 0 ? 'text-red-600 font-bold' : (bal === 0 ? 'text-slate-400' : 'text-indigo-700 font-bold');
          return '<button type="button" class="kpi-sub-jump-item w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-indigo-50 text-xs transition" data-group="' + esc(g.groupName) + '">' +
            '<span class="text-slate-700 truncate font-medium">' + esc(g.groupName) + '</span>' +
            '<span class="font-mono whitespace-nowrap ' + balCls + '">$' + fmtMoney(bal) + '</span>' +
          '</button>';
        }).join('');
        subPopEl.innerHTML =
          '<div class="flex items-center justify-between px-2 py-1 border-b border-slate-100 mb-1">' +
            '<span class="text-[11px] font-bold text-slate-500">各案獨立餘額（點選跳轉展開）</span>' +
            '<button type="button" id="kpiSubsidyViewAllBtn" class="text-[11px] font-semibold text-indigo-600 hover:underline whitespace-nowrap">檢視總覽 ➔</button>' +
          '</div>' + popRows;
        subPopEl.querySelectorAll('.kpi-sub-jump-item').forEach(function (btn) {
          btn.addEventListener('click', function (ev) {
            ev.stopPropagation();
            const gName = btn.getAttribute('data-group');
            jumpToSubsidyGroup(gName);
          });
        });
        const viewAllBtn = document.getElementById('kpiSubsidyViewAllBtn');
        if (viewAllBtn) {
          viewAllBtn.addEventListener('click', function (ev) {
            ev.stopPropagation();
            subPopEl.classList.add('hidden');
            const subTabBtn = document.querySelector('.dash-subtab[data-subtab="subsidy"]');
            if (subTabBtn) subTabBtn.click();
            const subPanel = document.getElementById('dash-subsidy');
            if (subPanel) subPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        }
      }
    }

    const ps = bo.pendingSummary || {};
    document.getElementById('kpiPendingCount').textContent = ps.voucherCount || 0;
    document.getElementById('kpiPendingAmount').textContent = 'NT$ ' + fmtMoney(ps.totalAmount || 0);

    // 承辦人篩選選單
    const ownerSel = document.getElementById('projFilterOwner');
    const prevOwner = ownerSel.value;
    const owners = {};
    (bo.projects || []).forEach(function (p) {
      if (p.owner) owners[p.owner] = true;
    });
    ownerSel.innerHTML = '<option value="">全部承辦</option>' +
      Object.keys(owners).sort().map(function (o) {
        return '<option value="' + esc(o) + '">' + esc(o) + '</option>';
      }).join('');
    ownerSel.value = prevOwner;

    renderProjectsOverview();
    renderInternalSubjectsTable();
    renderSubsidyGroups();
  }

  function renderProjectsOverview() {
    const bo = state.budgetOverview;
    const container = document.getElementById('projectsGridContainer');
    if (!bo || !container) return;

    const statusFilter = document.getElementById('projFilterStatus').value;
    const ownerFilter = document.getElementById('projFilterOwner').value;
    const kw = normText(document.getElementById('projFilterKeyword').value);

    const filtered = (bo.projects || []).filter(function (p) {
      if (statusFilter !== 'ALL') {
        if (statusFilter === '辦理中' && p.status === '結案') return false;
        if (statusFilter === '簽辦中' && p.status !== '簽辦中') return false;
        if (statusFilter === '結案' && p.status !== '結案') return false;
      }
      if (ownerFilter && p.owner !== ownerFilter) return false;
      if (kw) {
        const allocCodes = (p.allocations || []).map(function (a) { return a.code3 + ' ' + a.subjectName; }).join(' ');
        const hay = normText(p.name + ' ' + p.owner + ' ' + p.period + ' ' + allocCodes);
        if (hay.indexOf(kw) === -1) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      container.innerHTML = '<div class="text-center py-12 text-slate-400"><div class="text-2xl mb-1.5">📂</div><div class="text-sm font-medium">沒有符合篩選條件的專案計畫</div></div>';
      return;
    }

    container.innerHTML = filtered.map(function (p) {
      const isExpanded = Boolean(state.expandedProjectNames[p.name]);
      const pct = p.totalBudget > 0 ? Math.min(100, Math.round((p.usedTotal / p.totalBudget) * 100)) : 0;
      const remClass = p.remaining < 0 ? 'text-red-600' : (p.remaining === 0 ? 'text-slate-500' : 'text-emerald-700');
      const barColor = p.remaining < 0 ? 'bg-red-500' : (pct >= 85 ? 'bg-amber-500' : 'bg-blue-600');
      const statusBadge = p.status === '結案'
        ? '<span class="px-2 py-0.5 text-xs rounded-full bg-slate-200 text-slate-600 font-semibold">結案</span>'
        : (p.status === '簽辦中'
          ? '<span class="px-2 py-0.5 text-xs rounded-full bg-amber-100 text-amber-800 font-semibold">簽辦中</span>'
          : '<span class="px-2 py-0.5 text-xs rounded-full bg-emerald-100 text-emerald-800 font-semibold">' + esc(p.status || '辦理中') + '</span>');

      let detailHtml = '';
      if (isExpanded) {
        // 該專案匡列簽證號明細表
        const allocRows = (p.allocations || []).map(function (a) {
          const aRemClass = a.remaining < 0 ? 'text-red-600 font-bold' : 'text-emerald-700 font-semibold';
          return '<tr class="border-b border-slate-100 last:border-none">' +
            '<td class="py-1.5 px-2 font-mono font-semibold text-blue-800">' + esc(a.code3) + '</td>' +
            '<td class="py-1.5 px-2">' + esc(a.subjectName) + '</td>' +
            '<td class="py-1.5 px-2 text-right font-mono">$' + fmtMoney(a.allocated) + '</td>' +
            '<td class="py-1.5 px-2 text-right font-mono">$' + fmtMoney(a.used) + '</td>' +
            '<td class="py-1.5 px-2 text-right font-mono ' + aRemClass + '">$' + fmtMoney(a.remaining) + '</td>' +
            '<td class="py-1.5 px-2 text-right">' +
              '<button type="button" class="quick-new-from-proj px-2 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold" data-proj="' + esc(p.name) + '" data-code="' + esc(a.baseCode || a.code3) + '">＋登打</button>' +
            '</td>' +
          '</tr>';
        }).join('');

        // 該專案近期簽付明細
        const projVouchers = state.vouchers.filter(function (v) { return v.source === p.name; });
        const vRows = projVouchers.slice(0, 15).map(function (v) {
          const stBadge = v.isApproved
            ? '<span class="text-emerald-700">🔒 ' + esc(v.sendDateDisplay) + '</span>'
            : '<span class="text-amber-600 font-semibold">⏳ 待審核</span>';
          const payeeText = v.payees.map(function (py) { return py.payeeName; }).filter(Boolean).join('、') || '-';
          return '<tr class="border-b border-slate-100 last:border-none hover:bg-white">' +
            '<td class="py-1.5 px-2 whitespace-nowrap text-xs">' + stBadge + '</td>' +
            '<td class="py-1.5 px-2 font-mono text-xs">' + esc(v.voucherCode) + '</td>' +
            '<td class="py-1.5 px-2 text-xs">' + esc(v.summary) + '</td>' +
            '<td class="py-1.5 px-2 text-xs text-slate-600">' + esc(payeeText) + '</td>' +
            '<td class="py-1.5 px-2 text-right font-mono text-xs font-semibold">$' + fmtMoney(v.totalAmount) + '</td>' +
          '</tr>';
        }).join('');

        detailHtml =
          '<div class="mt-3 pt-3 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-4 bg-slate-50/70 -mx-4 -mb-4 p-4 rounded-b-xl">' +
            '<div class="lg:col-span-5">' +
              '<div class="text-xs font-bold text-slate-700 mb-2">📌 匡列簽證號科目明細</div>' +
              (allocRows
                ? '<table class="w-full text-xs bg-white rounded-lg border border-slate-200 overflow-hidden"><thead><tr class="bg-slate-100 text-slate-600"><th class="py-1.5 px-2 text-left">代碼</th><th class="py-1.5 px-2 text-left">科目</th><th class="py-1.5 px-2 text-right">匡列</th><th class="py-1.5 px-2 text-right">已用</th><th class="py-1.5 px-2 text-right">餘額</th><th></th></tr></thead><tbody>' + allocRows + '</tbody></table>'
                : '<div class="text-xs text-slate-400 py-3">無個別簽證號匡列明細</div>') +
            '</div>' +
            '<div class="lg:col-span-7">' +
              '<div class="text-xs font-bold text-slate-700 mb-2 flex justify-between">' +
                '<span>🧾 動支紀錄明細（共 ' + projVouchers.length + ' 筆）</span>' +
                (projVouchers.length > 0 ? '<button type="button" class="jump-records-by-proj text-blue-600 hover:underline" data-proj="' + esc(p.name) + '">於查詢頁檢視全部 ➔</button>' : '') +
              '</div>' +
              (vRows
                ? '<div class="overflow-x-auto bg-white rounded-lg border border-slate-200"><table class="w-full text-xs"><thead><tr class="bg-slate-100 text-slate-600"><th class="py-1.5 px-2 text-left">狀態/送出日</th><th class="py-1.5 px-2 text-left">簽證號</th><th class="py-1.5 px-2 text-left">摘要</th><th class="py-1.5 px-2 text-left">受款人</th><th class="py-1.5 px-2 text-right">金額</th></tr></thead><tbody>' + vRows + '</tbody></table></div>'
                : '<div class="text-xs text-slate-400 py-3">目前尚無簽付動支紀錄</div>') +
            '</div>' +
          '</div>';
      }

      return (
        '<div class="border border-slate-200 rounded-xl p-4 hover:border-blue-300 transition bg-white">' +
          '<div class="flex flex-wrap items-center justify-between gap-3 cursor-pointer toggle-proj-card" data-proj="' + esc(p.name) + '">' +
            '<div class="space-y-1 min-w-[220px] flex-1">' +
              '<div class="flex flex-wrap items-center gap-2">' +
                statusBadge +
                '<span class="font-bold text-slate-800 text-sm sm:text-base">' + esc(p.name) + '</span>' +
                (p.owner ? '<span class="px-2 py-0.5 text-xs rounded bg-blue-50 text-blue-700 font-medium">承辦：' + esc(p.owner) + '</span>' : '') +
                (p.period ? '<span class="text-xs text-slate-500">期間：' + esc(p.period) + '</span>' : '') +
              '</div>' +
              '<div class="w-full max-w-md bg-slate-100 h-2 rounded-full overflow-hidden">' +
                '<div class="' + barColor + ' h-full transition-all" style="width:' + pct + '%"></div>' +
              '</div>' +
            '</div>' +

            '<div class="flex flex-wrap items-center gap-4 sm:gap-6 text-right">' +
              '<div><div class="text-[11px] text-slate-400">總預算</div><div class="font-mono font-semibold text-sm text-slate-700">$' + fmtMoney(p.totalBudget) + '</div></div>' +
              '<div><div class="text-[11px] text-slate-400">已使用' + (p.pendingUsed > 0 ? ' (含待審 $' + fmtMoney(p.pendingUsed) + ')' : '') + '</div><div class="font-mono font-semibold text-sm text-slate-800">$' + fmtMoney(p.usedTotal) + '</div></div>' +
              '<div><div class="text-[11px] text-slate-400">目前剩餘</div><div class="font-mono font-bold text-base ' + remClass + '">$' + fmtMoney(p.remaining) + '</div></div>' +
              '<div class="flex flex-wrap items-center gap-1.5">' +
                (canEditProject(p)
                  ? '<button type="button" class="open-edit-project-btn px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-semibold" data-proj="' + esc(p.name) + '">' + (isReviewer() || isTrialUser() ? '⚙️ 調額/狀態' : '🧭 調控管額度') + '</button>'
                  : '') +
                (isReviewer() && p.status !== '結案' && p.remaining > 0
                  ? '<button type="button" class="release-project-btn px-2 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-semibold" data-proj="' + esc(p.name) + '">🔓 結案釋出</button>'
                  : '') +
                (p.status !== '結案'
                  ? '<button type="button" class="open-internal-transfer-btn px-2.5 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-800 border border-violet-200 text-xs font-semibold" data-proj="' + esc(p.name) + '">🔄 計畫內勻用</button>'
                  : '') +
                '<button type="button" class="quick-new-from-proj px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold" data-proj="' + esc(p.name) + '" data-code="">＋新增簽付</button>' +
                '<span class="text-slate-400 text-sm font-bold px-1">' + (isExpanded ? '▲' : '▼') + '</span>' +
              '</div>' +
            '</div>' +
          '</div>' +
          detailHtml +
        '</div>'
      );
    }).join('');
  }

  function getProjectsUsingCode3(code3) {
    const bo = state.budgetOverview;
    if (!bo || !code3) return [];
    const c3 = String(code3).trim();
    const usedByProj = {};
    (state.vouchers || []).forEach(function (v) {
      if (v.source && v.code3 === c3) {
        usedByProj[v.source] = (usedByProj[v.source] || 0) + (Number(v.totalAmount) || 0);
      }
    });
    const list = [];
    (bo.projects || []).forEach(function (p) {
      const alloc = (p.allocations || []).find(function (a) { return a.code3 === c3; });
      const vUsed = usedByProj[p.name] || 0;
      if (alloc || vUsed > 0) {
        list.push({
          project: p,
          allocated: alloc ? alloc.allocated : 0,
          used: alloc ? alloc.used : vUsed,
          remaining: alloc ? alloc.remaining : -vUsed
        });
      }
    });
    return list;
  }

  function renderSubjectProjectsBlockHtml(code3) {
    const users = getProjectsUsingCode3(code3);
    if (users.length === 0) {
      return '<div class="mt-3 pt-2.5 border-t border-slate-200 text-xs text-slate-400">📁 目前尚無預控計畫使用簽證號 ' + esc(code3) + '</div>';
    }
    const cards = users.map(function (u) {
      const p = u.project;
      const stBadge = p.status === '結案'
        ? '<span class="px-1.5 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-semibold">結案</span>'
        : (p.status === '簽辦中'
          ? '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">簽辦中</span>'
          : '<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">辦理中</span>');
      const remCls = u.remaining < 0 ? 'text-red-600 font-bold' : 'text-emerald-700 font-semibold';
      return '<button type="button" class="open-proj-detail-btn text-left p-2.5 rounded-lg bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 transition shadow-sm" data-proj="' + esc(p.name) + '">' +
        '<div class="flex items-center gap-1.5 mb-1">' + stBadge + '<span class="font-bold text-slate-800 text-xs truncate">' + esc(p.name) + '</span></div>' +
        '<div class="text-[11px] text-slate-600 font-mono flex flex-wrap gap-x-2">' +
          '<span>匡 $' + fmtMoney(u.allocated) + '</span>' +
          '<span>用 $' + fmtMoney(u.used) + '</span>' +
          '<span class="' + remCls + '">餘 $' + fmtMoney(u.remaining) + '</span>' +
        '</div>' +
      '</button>';
    }).join('');
    return '<div class="mt-3 pt-2.5 border-t border-slate-200">' +
      '<div class="text-xs font-bold text-slate-700 mb-2">📁 使用簽證號 <span class="font-mono text-blue-800">' + esc(code3) + '</span> 的計畫清單（' + users.length + ' 個計畫，點擊可檢視詳情）</div>' +
      '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">' + cards + '</div>' +
    '</div>';
  }

  function openProjectDetailModal(projectName) {
    const bo = state.budgetOverview;
    const p = bo && bo.projectMap ? bo.projectMap[projectName] : null;
    if (!p) return;
    document.getElementById('pdm_title').textContent = p.name;
    document.getElementById('pdm_subtitle').textContent =
      '狀態：' + (p.status || '辦理中') + (p.period ? '｜期間：' + p.period : '') + (p.owner ? '｜承辦：' + p.owner : '') +
      '｜總預算 $' + fmtMoney(p.totalBudget) + '｜已使用 $' + fmtMoney(p.usedTotal) + '｜剩餘 $' + fmtMoney(p.remaining);

    const allocRows = (p.allocations || []).map(function (a) {
      const aRemClass = a.remaining < 0 ? 'text-red-600 font-bold' : 'text-emerald-700 font-semibold';
      return '<tr class="border-b border-slate-100 last:border-none">' +
        '<td class="py-1.5 px-2 font-mono font-semibold text-blue-800">' + esc(a.code3) + '</td>' +
        '<td class="py-1.5 px-2">' + esc(a.subjectName) + '</td>' +
        '<td class="py-1.5 px-2 text-right font-mono">$' + fmtMoney(a.allocated) + '</td>' +
        '<td class="py-1.5 px-2 text-right font-mono">$' + fmtMoney(a.used) + '</td>' +
        '<td class="py-1.5 px-2 text-right font-mono ' + aRemClass + '">$' + fmtMoney(a.remaining) + '</td>' +
        '<td class="py-1.5 px-2 text-right"><button type="button" class="pdm-new-btn px-2 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold" data-proj="' + esc(p.name) + '" data-code="' + esc(a.baseCode || a.code3) + '">＋登打</button></td>' +
      '</tr>';
    }).join('');
    const projVouchers = state.vouchers.filter(function (v) { return v.source === p.name; });
    const vRows = projVouchers.map(function (v) {
      const stBadge = v.isApproved ? '<span class="text-emerald-700">🔒 ' + esc(v.sendDateDisplay) + '</span>' : '<span class="text-amber-600 font-semibold">⏳ 待審核</span>';
      const payeeText = v.payees.map(function (py) { return py.payeeName; }).filter(Boolean).join('、') || '-';
      return '<tr class="border-b border-slate-100 last:border-none hover:bg-slate-50">' +
        '<td class="py-1.5 px-2 whitespace-nowrap text-xs">' + stBadge + '</td>' +
        '<td class="py-1.5 px-2 font-mono text-xs">' + esc(v.voucherCode) + '</td>' +
        '<td class="py-1.5 px-2 text-xs">' + esc(v.summary) + '</td>' +
        '<td class="py-1.5 px-2 text-xs text-slate-600">' + esc(payeeText) + '</td>' +
        '<td class="py-1.5 px-2 text-right font-mono text-xs font-semibold">$' + fmtMoney(v.totalAmount) + '</td>' +
      '</tr>';
    }).join('');

    document.getElementById('pdm_body').innerHTML =
      '<div class="flex flex-wrap gap-2 justify-end">' +
        (isReviewer() ? '<button type="button" id="pdm_editBtn" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 text-xs font-semibold">⚙️ 調整額度／狀態</button>' : '') +
        (isReviewer() && p.status !== '結案' && p.remaining > 0 ? '<button type="button" id="pdm_releaseBtn" class="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-semibold">🔓 結案並釋出餘額</button>' : '') +
        (p.status !== '結案' ? '<button type="button" id="pdm_transferBtn" class="px-3 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-800 border border-violet-200 text-xs font-semibold">🔄 計畫內勻用</button>' : '') +
        '<button type="button" id="pdm_newBtn" class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold">＋新增簽付</button>' +
      '</div>' +
      '<div class="grid grid-cols-1 lg:grid-cols-12 gap-4">' +
        '<div class="lg:col-span-5"><div class="text-xs font-bold text-slate-700 mb-2">📌 匡列簽證號科目明細</div>' +
          (allocRows ? '<table class="w-full text-xs bg-white rounded-lg border border-slate-200 overflow-hidden"><thead><tr class="bg-slate-100 text-slate-600"><th class="py-1.5 px-2 text-left">代碼</th><th class="py-1.5 px-2 text-left">科目</th><th class="py-1.5 px-2 text-right">匡列</th><th class="py-1.5 px-2 text-right">已用</th><th class="py-1.5 px-2 text-right">餘額</th><th></th></tr></thead><tbody>' + allocRows + '</tbody></table>' : '<div class="text-xs text-slate-400 py-3">無個別簽證號匡列明細</div>') +
        '</div>' +
        '<div class="lg:col-span-7"><div class="text-xs font-bold text-slate-700 mb-2">🧾 動支紀錄明細（共 ' + projVouchers.length + ' 筆）</div>' +
          (vRows ? '<div class="overflow-x-auto bg-white rounded-lg border border-slate-200 max-h-96 overflow-y-auto"><table class="w-full text-xs"><thead><tr class="bg-slate-100 text-slate-600"><th class="py-1.5 px-2 text-left">狀態/送出日</th><th class="py-1.5 px-2 text-left">簽證號</th><th class="py-1.5 px-2 text-left">摘要</th><th class="py-1.5 px-2 text-left">受款人</th><th class="py-1.5 px-2 text-right">金額</th></tr></thead><tbody>' + vRows + '</tbody></table></div>' : '<div class="text-xs text-slate-400 py-3">目前尚無簽付動支紀錄</div>') +
        '</div>' +
      '</div>';

    const editBtn = document.getElementById('pdm_editBtn');
    if (editBtn) editBtn.onclick = function () { closeModal('projectDetailModal'); openProjectManageModal('EDIT', p.name); };
    const relBtn = document.getElementById('pdm_releaseBtn');
    if (relBtn) relBtn.onclick = function () { closeModal('projectDetailModal'); handleReleaseProject(p.name); };
    const trBtn = document.getElementById('pdm_transferBtn');
    if (trBtn) trBtn.onclick = function () { closeModal('projectDetailModal'); openInternalTransferModal(p.name); };
    const nwBtn = document.getElementById('pdm_newBtn');
    if (nwBtn) nwBtn.onclick = function () {
      closeModal('projectDetailModal');
      resetFormToCreate({ creator: state.user ? state.user.username : '', source: p.name, baseCode: '' });
      switchTab('form');
    };
    document.querySelectorAll('#pdm_body .pdm-new-btn').forEach(function (b) {
      b.onclick = function () {
        closeModal('projectDetailModal');
        resetFormToCreate({ creator: state.user ? state.user.username : '', source: b.getAttribute('data-proj') || '', baseCode: b.getAttribute('data-code') || '' });
        switchTab('form');
      };
    });
    openModal('projectDetailModal');
  }

  let currentPmMode = 'CREATE';
  let currentPmProjectName = '';

  function getPmSubjectList() {
    const bo = state.budgetOverview;
    if (bo && Array.isArray(bo.controlSubjectCodes) && bo.controlSubjectCodes.length > 0) {
      return bo.controlSubjectCodes;
    }
    const seen = {};
    const fallback = [];
    const addSubj = function (s) {
      const c3 = String((s && s.code3) || '').trim();
      if (!c3 || !/^\d{3}$/.test(c3) || seen[c3]) return;
      seen[c3] = true;
      fallback.push({
        code3: c3,
        baseCode: (s && s.voucherBaseCode) || '',
        subjectName: (s && s.subjectName) || '',
        budgetDoor: (s && s.budgetDoor) || '經常門',
        fundType: (s && s.fundType) || '市預算'
      });
    };
    if (bo) {
      (bo.internalSubjects || []).forEach(addSubj);
      (bo.subsidyGroups || []).forEach(function (g) {
        (g.items || []).forEach(addSubj);
      });
    }
    return fallback;
  }

  function getCtrlSubjectOptionsHtml(selectedCode3) {
    const list = getPmSubjectList();
    return '<option value="">-- 選擇簽證號科目 --</option>' + list.map(function (c) {
      return '<option value="' + esc(c.code3) + '"' + (c.code3 === selectedCode3 ? ' selected' : '') + '>' + esc(c.code3 + ' ' + c.subjectName) + '</option>';
    }).join('');
  }

  function updatePmAllocSummary() {
    const bar = document.getElementById('pm_allocSummaryBar');
    if (!bar) return;
    const rows = Array.from(document.querySelectorAll('#pm_allocRows .pm-alloc-row'));
    let sum = 0;
    let filledCount = 0;
    const codeCounts = {};
    rows.forEach(function (row) {
      const code = ((row.querySelector('.pm-code') && row.querySelector('.pm-code').value) || '').trim();
      const rawAmt = ((row.querySelector('.pm-amt') && row.querySelector('.pm-amt').value) || '').trim();
      const amt = rawAmt !== '' ? (Number(rawAmt) || 0) : 0;
      if (code) {
        codeCounts[code] = (codeCounts[code] || 0) + 1;
      }
      if (code || rawAmt !== '') {
        if (rawAmt !== '') sum += amt;
        if (code && rawAmt !== '') filledCount++;
      }
    });
    const dupCodes = Object.keys(codeCounts).filter(function (c) { return codeCounts[c] > 1; });
    const dupHtml = dupCodes.length > 0
      ? '<span class="px-2 py-0.5 rounded bg-red-100 text-red-700 font-bold">⚠️ 重複科目：' + esc(dupCodes.join('、')) + '</span>'
      : '';

    const isEdit = currentPmMode === 'EDIT';
    if (isEdit) {
      const bo = state.budgetOverview;
      const p = (bo && bo.projectMap) ? bo.projectMap[currentPmProjectName] : null;
      const baseTotal = p ? (Number(p.totalBudget) || 0) : 0;
      const nextTotal = baseTotal + sum;
      const sign = sum > 0 ? '+' : '';
      const deltaCls = sum > 0 ? 'text-emerald-700' : (sum < 0 ? 'text-red-600' : 'text-slate-600');
      bar.innerHTML =
        '<div class="flex flex-wrap items-center gap-2">' +
          '<span class="font-semibold text-slate-700">已填 ' + filledCount + ' 項調整</span>' +
          dupHtml +
        '</div>' +
        '<div class="flex flex-wrap items-center gap-3">' +
          '<span>本次增減：<strong class="font-mono ' + deltaCls + '">' + sign + '$' + fmtMoney(sum) + '</strong></span>' +
          '<span>調整後總額：<strong class="font-mono text-sm text-emerald-800">NT$ ' + fmtMoney(nextTotal) + '</strong></span>' +
        '</div>';
    } else {
      bar.innerHTML =
        '<div class="flex flex-wrap items-center gap-2">' +
          '<span class="font-semibold text-slate-700">已填 ' + filledCount + ' 項科目（共 ' + rows.length + ' 列）</span>' +
          dupHtml +
        '</div>' +
        '<div>初始匡列總計：<strong class="font-mono text-sm text-emerald-800">NT$ ' + fmtMoney(sum) + '</strong></div>';
    }
  }

  function addPmAllocRow(code3, amount) {
    const wrap = document.getElementById('pm_allocRows');
    if (!wrap) return;
    const list = getPmSubjectList();
    const initObj = code3 ? list.find(function (c) { return c.code3 === String(code3).trim(); }) : null;
    const initDisplay = initObj ? (initObj.code3 + ' ' + initObj.subjectName) : (code3 || '');

    const row = document.createElement('div');
    row.className = 'pm-alloc-row flex flex-wrap sm:flex-nowrap gap-2 items-center';
    row.innerHTML =
      '<div class="combo-wrap flex-1 min-w-[200px] relative">' +
        '<input type="hidden" class="pm-code" value="' + esc(code3 || '') + '" />' +
        '<div class="flex">' +
          '<input type="text" class="form-input pm-code-input text-xs rounded-r-none border-r-0" autocomplete="off" placeholder="輸入 3 碼簽證號（如 135）或科目名稱..." value="' + esc(initDisplay) + '" />' +
          '<button type="button" class="pm-code-toggle px-2.5 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-r-lg text-slate-600 text-xs" title="展開全部科目">▾</button>' +
        '</div>' +
        '<div class="combo-dropdown pm-code-dd hidden"></div>' +
      '</div>' +
      '<input type="number" class="form-input pm-amt w-36 text-xs font-mono" placeholder="' + (currentPmMode === 'EDIT' ? '增(+)或減(-)金額' : '匡列金額') + '" value="' + esc(amount !== undefined && amount !== null && amount !== '' ? amount : '') + '" />' +
      '<button type="button" class="pm-del-row px-2.5 py-2 rounded bg-slate-100 hover:bg-red-50 text-slate-500 hover:text-red-700 text-xs font-bold">✕</button>';

    const hiddenInp = row.querySelector('.pm-code');
    const textInp = row.querySelector('.pm-code-input');
    const dd = row.querySelector('.pm-code-dd');
    const toggleBtn = row.querySelector('.pm-code-toggle');
    let hiIdx = -1;

    const getMatches = function (q) {
      const nq = normText(q);
      const filtered = list.filter(function (c) {
        if (!nq) return true;
        return normText(c.code3 + ' ' + c.subjectName + ' ' + (c.baseCode || '')).indexOf(nq) !== -1;
      });
      return filtered.slice(0, 60);
    };

    const pickItem = function (c) {
      hiddenInp.value = c.code3;
      textInp.value = c.code3 + ' ' + c.subjectName;
      dd.classList.add('hidden');
      hiIdx = -1;
      updatePmAllocSummary();
    };

    const renderDd = function (q) {
      const matches = getMatches(q);
      if (matches.length === 0) {
        dd.innerHTML = '<div class="px-3 py-2 text-xs text-slate-400">找不到相符的簽證號科目</div>';
        dd.classList.remove('hidden');
        hiIdx = -1;
        return;
      }
      dd.innerHTML = matches.map(function (c, i) {
        return '<div class="combo-item px-3 py-2 text-xs cursor-pointer hover:bg-blue-50 ' + (i === hiIdx ? 'bg-blue-100' : '') + '" data-code3="' + esc(c.code3) + '">' +
          '<span class="font-mono font-bold text-blue-800 mr-1.5">' + esc(c.code3) + '</span>' +
          '<span class="text-slate-800">' + esc(c.subjectName) + '</span>' +
        '</div>';
      }).join('');
      dd.querySelectorAll('.combo-item').forEach(function (el) {
        el.onmousedown = function (ev) {
          ev.preventDefault();
          const c3 = el.getAttribute('data-code3');
          const found = list.find(function (x) { return x.code3 === c3; });
          if (found) pickItem(found);
        };
      });
      dd.classList.remove('hidden');
    };

    textInp.addEventListener('focus', function () {
      renderDd(textInp.value === initDisplay ? '' : textInp.value);
    });
    textInp.addEventListener('input', function () {
      hiddenInp.value = '';
      hiIdx = -1;
      renderDd(textInp.value);
      updatePmAllocSummary();
    });
    textInp.addEventListener('keydown', function (ev) {
      const items = dd.querySelectorAll('.combo-item');
      if (ev.key === 'ArrowDown' && !dd.classList.contains('hidden') && items.length > 0) {
        ev.preventDefault();
        hiIdx = (hiIdx + 1) % items.length;
        items.forEach(function (el, i) { el.classList.toggle('bg-blue-100', i === hiIdx); });
        items[hiIdx].scrollIntoView({ block: 'nearest' });
      } else if (ev.key === 'ArrowUp' && !dd.classList.contains('hidden') && items.length > 0) {
        ev.preventDefault();
        hiIdx = (hiIdx - 1 + items.length) % items.length;
        items.forEach(function (el, i) { el.classList.toggle('bg-blue-100', i === hiIdx); });
        items[hiIdx].scrollIntoView({ block: 'nearest' });
      } else if (ev.key === 'Enter' && !dd.classList.contains('hidden')) {
        ev.preventDefault();
        const targetEl = (hiIdx >= 0 && items[hiIdx]) ? items[hiIdx] : items[0];
        if (targetEl) {
          const c3 = targetEl.getAttribute('data-code3');
          const found = list.find(function (x) { return x.code3 === c3; });
          if (found) pickItem(found);
        }
      } else if (ev.key === 'Escape') {
        dd.classList.add('hidden');
      }
    });
    textInp.addEventListener('blur', function () {
      setTimeout(function () {
        dd.classList.add('hidden');
        if (!hiddenInp.value) {
          const raw = textInp.value.trim();
          const m = raw.match(/^(\d{3})\b/);
          if (m) {
            const exact = list.find(function (x) { return x.code3 === m[1]; });
            if (exact) pickItem(exact);
          } else if (raw) {
            const ms = getMatches(raw);
            if (ms.length === 1) pickItem(ms[0]);
          }
        }
      }, 150);
    });
    toggleBtn.onmousedown = function (ev) { ev.preventDefault(); };
    toggleBtn.onclick = function () {
      if (dd.classList.contains('hidden')) {
        renderDd('');
        textInp.focus();
      } else {
        dd.classList.add('hidden');
      }
    };

    row.querySelector('.pm-amt').addEventListener('input', updatePmAllocSummary);
    row.querySelector('.pm-del-row').onclick = function () { row.remove(); updatePmAllocSummary(); };
    wrap.appendChild(row);
    updatePmAllocSummary();
  }

  function openProjectManageModal(mode, projectName) {
    currentPmMode = mode === 'EDIT' ? 'EDIT' : 'CREATE';
    currentPmProjectName = projectName || '';
    const isEdit = currentPmMode === 'EDIT';
    const isCtrlOnly = isProjectController() && !isReviewer() && !isTrialUser();
    const managedSet = isCtrlOnly ? getManagedCode3Set() : null;
    const bo = state.budgetOverview;
    const p = (isEdit && bo && bo.projectMap) ? bo.projectMap[projectName] : null;

    document.getElementById('pm_modalTitle').textContent = isEdit
      ? ((isCtrlOnly ? '🧭 調整控管計畫額度：' : '⚙️ 調整計畫額度與狀態：') + projectName)
      : '➕ 新增預控計畫';
    document.getElementById('pm_modalSub').textContent = isEdit
      ? (isCtrlOnly ? '您為「計畫預控」角色，僅可增減您所控管計畫項下之簽證號額度（市預算／非控管科目已鎖定唯讀）。' : '可增列新簽證號經費或加減現有科目（不受原總預算限制），保留公式軌跡。')
      : '新增後將寫入「組內經費及補助款預控」並同步加入經費來源選單。';
    document.getElementById('pm_name').value = isEdit ? projectName : '';
    document.getElementById('pm_name').readOnly = isEdit;
    document.getElementById('pm_status').value = p ? (p.status || '辦理中') : (isReviewer() ? '辦理中' : '簽辦中');
    document.getElementById('pm_status').disabled = isCtrlOnly;
    document.getElementById('pm_period').value = p ? (p.period || '') : '';
    document.getElementById('pm_period').readOnly = isCtrlOnly;

    const ownerSel = document.getElementById('pm_owner');
    if (ownerSel) {
      const targetOwner = isEdit ? ((p && p.owner) || '') : ((state.user && state.user.username) || '');
      const myGroup = normalizeStaffGroup((state.activeContext && state.activeContext.dept) || (state.user && state.user.unit) || '');
      const sameGrp = [];
      const otherGrp = [];
      const seenNames = {};
      (state.staffList || []).forEach(function (st) {
        const nm = String((st && st.name) || '').trim();
        if (!nm || seenNames[nm]) return;
        seenNames[nm] = true;
        if (normalizeStaffGroup(st.unit) === myGroup) sameGrp.push(nm);
        else otherGrp.push(nm);
      });
      let optHtml = '<option value="">-- 請選擇承辦人 --</option>';
      if (sameGrp.length > 0) {
        optHtml += '<optgroup label="本組同仁">' + sameGrp.map(function (nm) {
          return '<option value="' + esc(nm) + '">' + esc(nm) + '</option>';
        }).join('') + '</optgroup>';
      }
      if (otherGrp.length > 0) {
        optHtml += '<optgroup label="其他組別同仁">' + otherGrp.map(function (nm) {
          return '<option value="' + esc(nm) + '">' + esc(nm) + '</option>';
        }).join('') + '</optgroup>';
      }
      if (targetOwner && !seenNames[targetOwner]) {
        optHtml += '<option value="' + esc(targetOwner) + '">' + esc(targetOwner) + '</option>';
      }
      ownerSel.innerHTML = optHtml;
      ownerSel.value = targetOwner;
      ownerSel.disabled = isCtrlOnly;
    }
    document.getElementById('pm_allocLabel').textContent = isEdit ? '增減簽證號額度（輸入正數增列、負數減列）' : '初始匡列簽證號額度';
    document.getElementById('pm_reason').value = '';
    document.getElementById('pm_reasonWrap').classList.toggle('hidden', !isEdit);

    const curBox = document.getElementById('pm_currentAllocBox');
    if (isEdit && p) {
      const chips = (p.allocations || []).map(function (a) {
        const locked = isCtrlOnly && !managedSet[a.code3];
        return '<span class="px-2 py-0.5 rounded border font-mono ' + (locked ? 'bg-slate-100 border-slate-300 text-slate-500' : 'bg-white border-teal-300 text-slate-800') + '">' +
          (locked ? '🔒 ' : '') + esc(a.code3) + ' 匡 $' + fmtMoney(a.allocated) + ' / 餘 $' + fmtMoney(a.remaining) +
          (locked ? ' (非控管)' : '') +
        '</span>';
      }).join('');
      curBox.innerHTML = '<div class="font-bold text-slate-700 mb-1">目前匡列總額：$' + fmtMoney(p.totalBudget) + '｜已使用：$' + fmtMoney(p.usedTotal) + '｜剩餘：$' + fmtMoney(p.remaining) + '</div>' +
        '<div class="flex flex-wrap gap-1.5">' + (chips || '<span class="text-slate-400">尚無匡列科目</span>') + '</div>';
      curBox.classList.remove('hidden');
    } else {
      curBox.classList.add('hidden');
    }

    const wrap = document.getElementById('pm_allocRows');
    wrap.innerHTML = '';
    addPmAllocRow('', '');
    updatePmAllocSummary();
    openModal('projectManageModal');
  }

  async function handleReleaseProject(projectName) {
    if (!projectName) return;
    if (!confirm('確定要將計畫「' + projectName + '」標記為【結案】並自動釋出所有未使用的剩餘預控經費回大水池嗎？\n（系統會保留 =原額-釋出額 公式軌跡並寫入稽核紀錄）')) return;
    setActionOverlay(true, '🔓 正在結案並釋出剩餘經費...', '正在更新「組內經費及補助款預控」並留存紀錄...');
    try {
      const res = await callGasApi('releaseProjectRemainder', { projectName: projectName, reason: '網頁端結案釋出' });
      if (!res || !res.success) {
        showToast((res && res.error) || '結案釋出失敗', 'error');
        return;
      }
      if (res.data) applyInitialData(res.data);
      showToast(res.message, 'success');
    } catch (err) {
      showToast('操作失敗：' + err.message, 'error');
    } finally {
      setActionOverlay(false);
    }
  }

  function addSubItemRow() {
    const wrap = document.getElementById('sub_itemRows');
    if (!wrap) return;
    const yr = state.activeYear || String(new Date().getFullYear() - 1911);
    const row = document.createElement('div');
    row.className = 'sub-item-row p-3 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end';
    row.innerHTML =
      '<div class="sm:col-span-2"><label class="form-label text-[11px]">門別</label><input type="text" class="form-input sub-door text-xs" placeholder="經常門/資本門" value="經常門" /></div>' +
      '<div class="sm:col-span-3"><label class="form-label text-[11px]">15碼簽證號 *</label><input type="text" class="form-input sub-base text-xs font-mono" placeholder="553-' + esc(yr) + '-0000261" /></div>' +
      '<div class="sm:col-span-3"><label class="form-label text-[11px]">科目名稱 *</label><input type="text" class="form-input sub-name text-xs" placeholder="講座鐘點費" /></div>' +
      '<div class="sm:col-span-2"><label class="form-label text-[11px]">核定金額</label><input type="number" class="form-input sub-budget text-xs font-mono" placeholder="0" /></div>' +
      '<div class="sm:col-span-2 text-right"><button type="button" class="sub-del-row px-2.5 py-2 rounded bg-white border border-slate-300 hover:bg-red-50 text-slate-500 hover:text-red-700 text-xs font-bold">✕ 刪列</button></div>' +
      '<div class="sm:col-span-6"><label class="form-label text-[11px]">用途別（選填）</label><input type="text" class="form-input sub-cat text-xs" placeholder="業務費-按日按件計資酬金-講座鐘點費" /></div>' +
      '<div class="sm:col-span-6"><label class="form-label text-[11px]">用途說明前綴（選填）</label><input type="text" class="form-input sub-pfx text-xs" placeholder="留空則自動由 群組名稱-科目名稱- 組合" /></div>';
    row.querySelector('.sub-del-row').onclick = function () { row.remove(); };
    wrap.appendChild(row);
  }

  function openAddSubsidyModal() {
    document.getElementById('sub_groupName').value = '';
    const autoSignChk = document.getElementById('sub_autoAddInitialSign');
    if (autoSignChk) autoSignChk.checked = false;
    const wrap = document.getElementById('sub_itemRows');
    wrap.innerHTML = '';
    addSubItemRow();
    openModal('addSubsidyModal');
  }

  function doorBadgeHtml(budgetDoor) {
    return budgetDoor === '資本門'
      ? '<span class="inline-block px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200 text-[10px] font-bold mr-1">資本門</span>'
      : '<span class="inline-block px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 border border-sky-200 text-[10px] font-bold mr-1">經常門</span>';
  }

  function renderInternalMonthlySummary(allInternalSubjects, doorFilter) {
    const box = document.getElementById('internalMonthlySummaryBox');
    if (!box) return;
    const all = Array.isArray(allInternalSubjects) ? allInternalSubjects : [];
    if (all.length === 0) {
      box.innerHTML = '';
      box.classList.add('hidden');
      return;
    }

    const curList = all.filter(function (s) { return s.budgetDoor !== '資本門'; });
    const capList = all.filter(function (s) { return s.budgetDoor === '資本門'; });
    const curRocYear = String(new Date().getFullYear() - 1911);
    const activeYr = String((state.context && state.context.year) || state.activeYear || '');
    const highlightMonth = activeYr === curRocYear ? (new Date().getMonth() + 1) : 0;

    const buildDoorMonthlyTableHtml = function (list, title, theme) {
      const alloc = new Array(12).fill(0);
      const spent = new Array(12).fill(0);
      list.forEach(function (s) {
        (s.monthly || []).forEach(function (m) {
          const idx = (Number(m.month) || 0) - 1;
          if (idx >= 0 && idx < 12) {
            alloc[idx] += Number(m.allocated) || 0;
            spent[idx] += Number(m.spent) || 0;
          }
        });
      });

      let cumAlloc = 0;
      let cumSpent = 0;
      const cumDiff = new Array(12).fill(0);
      for (let i = 0; i < 12; i++) {
        cumAlloc += alloc[i];
        cumSpent += spent[i];
        cumDiff[i] = cumAlloc - cumSpent;
      }
      const totAlloc = cumAlloc;
      const totSpent = cumSpent;
      const totDiff = totAlloc - totSpent;

      const thMonths = alloc.map(function (_v, i) {
        const mNum = i + 1;
        const isCur = mNum === highlightMonth;
        return '<th class="py-1.5 px-2 text-right whitespace-nowrap ' + (isCur ? theme.curTh : '') + '">' +
          mNum + '月' + (isCur ? '<span class="block text-[9px] font-bold">本月</span>' : '') +
        '</th>';
      }).join('');

      const tdAlloc = alloc.map(function (v, i) {
        const isCur = (i + 1) === highlightMonth;
        return '<td class="py-1.5 px-2 text-right font-mono whitespace-nowrap ' + (isCur ? theme.curTd : '') + '">$' + fmtMoney(v) + '</td>';
      }).join('');

      const tdSpent = spent.map(function (v, i) {
        const isCur = (i + 1) === highlightMonth;
        return '<td class="py-1.5 px-2 text-right font-mono whitespace-nowrap text-slate-700 ' + (isCur ? theme.curTd : '') + '">$' + fmtMoney(v) + '</td>';
      }).join('');

      const tdCumDiff = cumDiff.map(function (v, i) {
        const isCur = (i + 1) === highlightMonth;
        const cls = v < 0 ? 'text-red-600 font-bold' : (v > 0 ? 'text-emerald-700 font-semibold' : 'text-slate-500');
        return '<td class="py-1.5 px-2 text-right font-mono whitespace-nowrap ' + cls + ' ' + (isCur ? theme.curTd : '') + '">$' + fmtMoney(v) + '</td>';
      }).join('');

      const totDiffCls = totDiff < 0 ? 'text-red-600' : 'text-emerald-700';

      return (
        '<div class="rounded-lg border ' + theme.border + ' overflow-hidden bg-white">' +
          '<div class="px-3 py-2 ' + theme.headerBg + ' flex flex-wrap items-center justify-between gap-2 text-xs">' +
            '<span class="font-bold ' + theme.headerText + '">' + title + '（' + list.length + ' 項簽證號加總）</span>' +
            '<span class="font-mono ' + theme.headerText + '">全年分配 <strong>$' + fmtMoney(totAlloc) + '</strong> ｜ 實支 <strong>$' + fmtMoney(totSpent) + '</strong> ｜ 結餘 <strong class="' + totDiffCls + '">$' + fmtMoney(totDiff) + '</strong></span>' +
          '</div>' +
          '<div class="overflow-x-auto">' +
            '<table class="min-w-full text-[11px] border-collapse">' +
              '<thead>' +
                '<tr class="bg-slate-50 text-slate-600 border-b border-slate-200">' +
                  '<th class="py-1.5 px-2.5 text-left whitespace-nowrap sticky left-0 bg-slate-50 z-10 border-r border-slate-200">項目</th>' +
                  thMonths +
                  '<th class="py-1.5 px-2.5 text-right whitespace-nowrap bg-slate-100 border-l border-slate-200 font-bold">全年合計</th>' +
                '</tr>' +
              '</thead>' +
              '<tbody class="divide-y divide-slate-100">' +
                '<tr>' +
                  '<td class="py-1.5 px-2.5 font-semibold text-slate-700 whitespace-nowrap sticky left-0 bg-white z-10 border-r border-slate-200">當月分配數</td>' +
                  tdAlloc +
                  '<td class="py-1.5 px-2.5 text-right font-mono font-bold whitespace-nowrap bg-slate-50 border-l border-slate-200">$' + fmtMoney(totAlloc) + '</td>' +
                '</tr>' +
                '<tr>' +
                  '<td class="py-1.5 px-2.5 font-semibold text-slate-700 whitespace-nowrap sticky left-0 bg-white z-10 border-r border-slate-200">當月實支</td>' +
                  tdSpent +
                  '<td class="py-1.5 px-2.5 text-right font-mono font-bold text-blue-800 whitespace-nowrap bg-slate-50 border-l border-slate-200">$' + fmtMoney(totSpent) + '</td>' +
                '</tr>' +
                '<tr class="bg-slate-50/50">' +
                  '<td class="py-1.5 px-2.5 font-semibold text-slate-700 whitespace-nowrap sticky left-0 bg-slate-50 z-10 border-r border-slate-200">累計剩餘分配</td>' +
                  tdCumDiff +
                  '<td class="py-1.5 px-2.5 text-right font-mono font-bold ' + totDiffCls + ' whitespace-nowrap bg-slate-100 border-l border-slate-200">$' + fmtMoney(totDiff) + '</td>' +
                '</tr>' +
              '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>'
      );
    };

    const blocks = [];
    const showCur = (doorFilter === 'ALL' || doorFilter === '經常門') && curList.length > 0;
    const showCap = (doorFilter === 'ALL' || doorFilter === '資本門') && capList.length > 0;

    if (showCur) {
      blocks.push(buildDoorMonthlyTableHtml(curList, '📘 經常門（全部經常門簽證號加總）', {
        border: 'border-sky-200',
        headerBg: 'bg-sky-50 border-b border-sky-200',
        headerText: 'text-sky-900',
        curTh: 'bg-sky-200/80 text-sky-950 font-bold',
        curTd: 'bg-sky-50/70'
      }));
    }
    if (showCap) {
      blocks.push(buildDoorMonthlyTableHtml(capList, '📙 資本門（全部資本門簽證號加總）', {
        border: 'border-purple-200',
        headerBg: 'bg-purple-50 border-b border-purple-200',
        headerText: 'text-purple-900',
        curTh: 'bg-purple-200/80 text-purple-950 font-bold',
        curTd: 'bg-purple-50/70'
      }));
    }

    if (blocks.length === 0) {
      box.innerHTML = '';
      box.classList.add('hidden');
      return;
    }

    box.classList.remove('hidden');
    box.innerHTML =
      '<details open class="rounded-xl border border-slate-200 bg-slate-50/70 p-3">' +
        '<summary class="cursor-pointer select-none text-xs sm:text-sm font-bold text-slate-800 flex flex-wrap items-center justify-between gap-2">' +
          '<span>📅 組內每月分配數與實支加總（經常門／資本門分計，不受關鍵字搜尋影響）</span>' +
          '<span class="text-[11px] font-normal text-slate-500">點擊標題可收合／展開；累計剩餘分配＝累計分配 − 累計實支</span>' +
        '</summary>' +
        '<div class="mt-2.5 space-y-2.5">' + blocks.join('') + '</div>' +
      '</details>';
  }

  function renderInternalSubjectsTable() {
    const bo = state.budgetOverview;
    const tbody = document.getElementById('internalSubjectsTbody');
    if (!bo || !tbody) return;
    const kw = normText(document.getElementById('internalFilterKeyword').value);
    const doorFilter = state.internalDoorFilter || 'ALL';
    renderInternalMonthlySummary(bo.internalSubjects || [], doorFilter);

    const baseItems = (bo.internalSubjects || []).filter(function (s) {
      if (doorFilter !== 'ALL' && (s.budgetDoor || '經常門') !== doorFilter) return false;
      if (!kw) return true;
      return normText((s.budgetDoor || '') + ' ' + s.doorCategory + ' ' + s.voucherBaseCode + ' ' + s.code3 + ' ' + s.subjectName).indexOf(kw) !== -1;
    });

    const isAllZero = function (s) {
      return (Number(s.reserved) || 0) === 0
        && (Number(s.balance) || 0) === 0
        && (Number(s.allocatable) || 0) === 0;
    };
    const zeroCount = baseItems.filter(isAllZero).length;
    const zeroBadge = document.getElementById('internalZeroCountBadge');
    if (zeroBadge) zeroBadge.textContent = zeroCount;

    const items = state.internalHideZero ? baseItems.filter(function (s) { return !isAllZero(s); }) : baseItems;

    if (items.length === 0) {
      const emptyMsg = (state.internalHideZero && baseItems.length > 0)
        ? '目前篩選條件下所有科目皆已歸零（取消勾選「只看尚有餘額」可檢視全部）'
        : '無相符的組內經費科目';
      tbody.innerHTML = '<tr><td colspan="8" class="py-8 text-center text-slate-400">' + emptyMsg + '</td></tr>';
      return;
    }

    const currentItems = items.filter(function (s) { return s.budgetDoor !== '資本門'; });
    const capitalItems = items.filter(function (s) { return s.budgetDoor === '資本門'; });
    const rowsHtml = [];

    const appendSection = function (sectionItems, doorLabel, headerCls, subtotalCls, subtotalText) {
      if (sectionItems.length === 0) return;
      rowsHtml.push(
        '<tr class="' + headerCls + '">' +
          '<td colspan="8" class="py-2 px-3 text-xs font-bold">' + doorLabel + '（' + sectionItems.length + ' 項）</td>' +
        '</tr>'
      );
      let sRes = 0, sBal = 0, sAlloc = 0, sSpent = 0;
      sectionItems.forEach(function (s) {
        sRes += Number(s.reserved) || 0;
        sBal += Number(s.balance) || 0;
        sAlloc += Number(s.allocatable) || 0;
        sSpent += Number(s.totalSpent) || 0;

        const isExp = Boolean(state.expandedSubjectCodes[s.voucherBaseCode]);
        const balClass = s.balance < 0 ? 'text-red-600 font-bold' : 'text-emerald-700 font-bold';
        const allocClass = s.allocatable < 0 ? 'text-red-600 font-bold' : 'text-slate-700';

        rowsHtml.push(
          '<tr class="hover:bg-slate-50 cursor-pointer toggle-subj-row" data-code="' + esc(s.voucherBaseCode) + '">' +
            '<td class="py-2.5 px-3 text-slate-600 whitespace-nowrap">' + doorBadgeHtml(s.budgetDoor) + '<span class="text-xs">' + esc(s.doorCategory) + '</span></td>' +
            '<td class="py-2.5 px-3 font-mono font-semibold text-blue-800 whitespace-nowrap">' + esc(s.voucherBaseCode) + '</td>' +
            '<td class="py-2.5 px-3 font-semibold text-slate-800">' + esc(s.subjectName) + ' <span class="text-xs text-slate-400 ml-1">' + (isExp ? '▲' : '▼明細/計畫') + '</span></td>' +
            '<td class="py-2.5 px-3 text-right font-mono">$' + fmtMoney(s.reserved) + '</td>' +
            '<td class="py-2.5 px-3 text-right font-mono ' + balClass + '">$' + fmtMoney(s.balance) + '</td>' +
            '<td class="py-2.5 px-3 text-right font-mono ' + allocClass + '">$' + fmtMoney(s.allocatable) + '</td>' +
            '<td class="py-2.5 px-3 text-right font-mono text-slate-600">$' + fmtMoney(s.totalSpent) + '</td>' +
            '<td class="py-2.5 px-3 text-center">' +
              '<button type="button" class="quick-new-from-proj px-2.5 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold" data-proj="" data-code="' + esc(s.voucherBaseCode) + '">＋新增簽付</button>' +
            '</td>' +
          '</tr>'
        );

        if (isExp) {
          const mCells = (s.monthly || []).map(function (m) {
            return '<div class="p-2 rounded bg-white border border-slate-200 text-center">' +
              '<div class="text-[11px] font-bold text-slate-500">' + m.month + '月</div>' +
              '<div class="text-[11px] text-slate-400">分配 $' + fmtMoney(m.allocated) + '</div>' +
              '<div class="text-xs font-mono font-semibold text-blue-800">實支 $' + fmtMoney(m.spent) + '</div>' +
            '</div>';
          }).join('');

          rowsHtml.push(
            '<tr class="bg-slate-50">' +
              '<td colspan="8" class="p-3.5">' +
                '<div class="text-xs text-slate-600 mb-2 flex flex-wrap gap-4">' +
                  '<span>門別：<strong>' + esc(s.budgetDoor || '經常門') + '</strong></span>' +
                  '<span>原總預算：<strong>$' + fmtMoney(s.annualBudget) + '</strong></span>' +
                  '<span>加簽：<strong class="text-emerald-700">+$' + fmtMoney(s.added) + '</strong></span>' +
                  '<span>減簽：<strong class="text-amber-700">-$' + fmtMoney(s.reduced) + '</strong></span>' +
                  '<span>支出收回：<strong>+$' + fmtMoney(s.recovered) + '</strong></span>' +
                  '<span>加減淨額：<strong>$' + fmtMoney(s.netAdjusted) + '</strong></span>' +
                '</div>' +
                '<div class="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-2">' + mCells + '</div>' +
                renderSubjectProjectsBlockHtml(s.code3) +
              '</td>' +
            '</tr>'
          );
        }
      });

      rowsHtml.push(
        '<tr class="' + subtotalCls + '">' +
          '<td colspan="3" class="py-2 px-3 text-right text-xs font-bold">' + subtotalText + '</td>' +
          '<td class="py-2 px-3 text-right font-mono font-bold">$' + fmtMoney(sRes) + '</td>' +
          '<td class="py-2 px-3 text-right font-mono font-bold">$' + fmtMoney(sBal) + '</td>' +
          '<td class="py-2 px-3 text-right font-mono font-bold">$' + fmtMoney(sAlloc) + '</td>' +
          '<td class="py-2 px-3 text-right font-mono font-bold">$' + fmtMoney(sSpent) + '</td>' +
          '<td></td>' +
        '</tr>'
      );
    };

    appendSection(
      currentItems,
      '📘 經常門科目區（不可流用至資本門）',
      'bg-sky-100/80 text-sky-900 border-t-2 border-sky-300',
      'bg-sky-50 text-sky-900 border-b-2 border-sky-200',
      '📘 經常門小計'
    );
    appendSection(
      capitalItems,
      '📙 資本門科目區（⛔ 不可與經常門相互流用）',
      'bg-purple-100/80 text-purple-900 border-t-2 border-purple-300',
      'bg-purple-50 text-purple-900 border-b-2 border-purple-200',
      '📙 資本門小計'
    );

    tbody.innerHTML = rowsHtml.join('');
  }

  function renderSubsidyGroups() {
    const bo = state.budgetOverview;
    const container = document.getElementById('subsidyGroupsContainer');
    if (!bo || !container) return;
    const kwEl = document.getElementById('subsidyFilterKeyword');
    const kw = normText(kwEl ? kwEl.value : '');
    const hideZeroEl = document.getElementById('subsidyHideZeroChk');
    const hideZero = Boolean(hideZeroEl && hideZeroEl.checked);
    const zeroBadgeEl = document.getElementById('subsidyZeroCountBadge');

    const groups = bo.subsidyGroups || [];
    if (zeroBadgeEl) {
      let zCnt = 0;
      groups.forEach(function (g) {
        (g.items || []).forEach(function (it) {
          if (Math.round(it.reserved || 0) === 0 && Math.round(it.balance || 0) === 0 && Math.round(it.allocatable || 0) === 0) {
            zCnt++;
          }
        });
      });
      zeroBadgeEl.textContent = String(zCnt);
    }
    if (groups.length === 0) {
      container.innerHTML = '<div class="text-center py-8 text-slate-400 text-sm">尚無補助案經費資料</div>';
      return;
    }

    const htmlParts = [];
    const visibleGroupNames = [];
    groups.forEach(function (g) {
      const matchedItems = (g.items || []).filter(function (it) {
        if (hideZero && Math.round(it.reserved || 0) === 0 && Math.round(it.balance || 0) === 0 && Math.round(it.allocatable || 0) === 0) {
          return false;
        }
        if (!kw) return true;
        return normText(g.groupName + ' ' + it.voucherBaseCode + ' ' + it.code3 + ' ' + it.subjectName).indexOf(kw) !== -1;
      });
      if (matchedItems.length === 0) return;
      visibleGroupNames.push(g.groupName);

      const isGroupExpanded = Boolean(kw) || Boolean(state.expandedSubsidyGroups[g.groupName]);

      let tableHtml = '';
      if (isGroupExpanded) {
        const rows = matchedItems.map(function (it) {
          const isExp = Boolean(state.expandedSubjectCodes[it.voucherBaseCode]);
          const balCls = it.balance < 0 ? 'text-red-600 font-bold' : 'text-emerald-700 font-bold';
          const allocCls = it.allocatable < 0 ? 'text-red-600 font-semibold' : 'text-slate-700';
          const canPick = /^\d+-\d+-\d{7}$/.test(it.voucherBaseCode);
          const mainRow = '<tr class="border-b border-slate-100 hover:bg-slate-50 cursor-pointer toggle-subsidy-subj-row" data-code="' + esc(it.voucherBaseCode) + '">' +
            '<td class="py-2 px-3 font-mono text-xs font-semibold text-blue-800 whitespace-nowrap">' + doorBadgeHtml(it.budgetDoor) + esc(it.voucherBaseCode) + '</td>' +
            '<td class="py-2 px-3 text-xs sm:text-sm text-slate-800">' + esc(it.subjectName || g.groupName) + ' <span class="text-xs text-slate-400 ml-1">' + (isExp ? '▲' : '▼明細/計畫') + '</span></td>' +
            '<td class="py-2 px-3 text-right font-mono text-xs sm:text-sm">$' + fmtMoney(it.reserved) + '</td>' +
            '<td class="py-2 px-3 text-right font-mono text-xs sm:text-sm ' + balCls + '">$' + fmtMoney(it.balance) + '</td>' +
            '<td class="py-2 px-3 text-right font-mono text-xs sm:text-sm ' + allocCls + '">$' + fmtMoney(it.allocatable) + '</td>' +
            '<td class="py-2 px-3 text-center">' +
              (canPick ? '<button type="button" class="quick-new-from-proj px-2 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold" data-proj="" data-code="' + esc(it.voucherBaseCode) + '">＋登打</button>' : '-') +
            '</td>' +
          '</tr>';
          if (!isExp) return mainRow;
          const mCells = (it.monthly || []).map(function (m) {
            return '<div class="p-1.5 rounded bg-white border border-slate-200 text-center">' +
              '<div class="text-[10px] font-bold text-slate-500">' + m.month + '月</div>' +
              '<div class="text-[11px] font-mono font-semibold text-indigo-800">$' + fmtMoney(m.spent) + '</div>' +
            '</div>';
          }).join('');
          return mainRow + '<tr class="bg-slate-50 border-b border-slate-200"><td colspan="6" class="p-3">' +
            '<div class="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-1.5">' + mCells + '</div>' +
            renderSubjectProjectsBlockHtml(it.code3) +
          '</td></tr>';
        }).join('');

        tableHtml =
          '<div class="overflow-x-auto">' +
            '<table class="min-w-full text-sm"><thead><tr class="bg-slate-50 text-slate-600 text-xs border-b border-slate-200 text-left">' +
              '<th class="py-2 px-3">簽證號</th><th class="py-2 px-3">支出用途科目</th><th class="py-2 px-3 text-right">預控款項</th><th class="py-2 px-3 text-right">目前餘額</th><th class="py-2 px-3 text-right">尚可分配</th><th class="py-2 px-3 text-center">操作</th>' +
            '</tr></thead><tbody>' + rows + '</tbody></table>' +
          '</div>';
      }

      htmlParts.push(
        '<div class="border border-slate-200 rounded-xl overflow-hidden bg-white transition" data-subsidy-group="' + esc(g.groupName) + '">' +
          '<div class="subsidy-group-header px-4 py-3 ' + (isGroupExpanded ? 'bg-indigo-50/70 border-b border-slate-200' : 'bg-white hover:bg-slate-50') + ' flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none" data-group="' + esc(g.groupName) + '">' +
            '<div class="font-bold text-slate-800 flex items-center gap-1.5">' +
              '<span class="text-xs text-indigo-600 w-3.5 inline-block">' + (isGroupExpanded ? '▼' : '▶') + '</span>' +
              '<span>' + esc(g.groupName) + '</span>' +
              '<span class="text-xs font-normal text-slate-500">(' + matchedItems.length + ' 項)</span>' +
              (g.statedBudget > 0 ? '<span class="ml-1 text-xs font-normal text-slate-500">｜核定總預算：$' + fmtMoney(g.statedBudget) + '</span>' : '') +
            '</div>' +
            '<div class="flex flex-wrap gap-3 text-xs">' +
              (g.totalsByDoor && g.totalsByDoor.current.count > 0 && g.totalsByDoor.capital.count > 0
                ? '<span class="text-sky-800">經常門餘額：<strong>$' + fmtMoney(g.totalsByDoor.current.balance) + '</strong></span>' +
                  '<span class="text-purple-800">資本門餘額：<strong>$' + fmtMoney(g.totalsByDoor.capital.balance) + '</strong></span>'
                : '') +
              '<span>預控合計：<strong>$' + fmtMoney(g.totals.reserved) + '</strong></span>' +
              '<span>目前總餘額：<strong class="' + (g.totals.balance < 0 ? 'text-red-600' : 'text-indigo-700') + '">$' + fmtMoney(g.totals.balance) + '</strong></span>' +
            '</div>' +
          '</div>' +
          tableHtml +
        '</div>'
      );
    });

    container.innerHTML = htmlParts.length > 0
      ? htmlParts.join('')
      : '<div class="text-center py-8 text-slate-400 text-sm">無相符的補助案科目</div>';

    container.querySelectorAll('.subsidy-group-header').forEach(function (hdr) {
      hdr.addEventListener('click', function () {
        const gName = hdr.getAttribute('data-group');
        state.expandedSubsidyGroups[gName] = !state.expandedSubsidyGroups[gName];
        renderSubsidyGroups();
      });
    });

    const toggleAllBtn = document.getElementById('subsidyToggleAllBtn');
    if (toggleAllBtn) {
      const allExpanded = visibleGroupNames.length > 0 && visibleGroupNames.every(function (n) { return Boolean(kw) || Boolean(state.expandedSubsidyGroups[n]); });
      toggleAllBtn.textContent = allExpanded ? '📁 全部收合' : '📂 展開全部';
      toggleAllBtn.disabled = visibleGroupNames.length === 0;
    }
  }

  function jumpToSubsidyGroup(groupName) {
    const subPopEl = document.getElementById('kpiSubsidyPopover');
    if (subPopEl) subPopEl.classList.add('hidden');
    const kwEl = document.getElementById('subsidyFilterKeyword');
    if (kwEl) kwEl.value = '';
    const groups = (state.budgetOverview && state.budgetOverview.subsidyGroups) || [];
    const targetGroup = groups.find(function (g) { return g.groupName === groupName; });
    const hideZeroEl = document.getElementById('subsidyHideZeroChk');
    if (hideZeroEl && hideZeroEl.checked && targetGroup) {
      const hasNonZero = (targetGroup.items || []).some(function (it) {
        return !(Math.round(it.reserved || 0) === 0 && Math.round(it.balance || 0) === 0 && Math.round(it.allocatable || 0) === 0);
      });
      if (!hasNonZero) hideZeroEl.checked = false;
    }
    state.expandedSubsidyGroups[groupName] = true;
    const subTabBtn = document.querySelector('.dash-subtab[data-subtab="subsidy"]');
    if (subTabBtn) subTabBtn.click();
    renderSubsidyGroups();
    setTimeout(function () {
      const targetEl = Array.from(document.querySelectorAll('#subsidyGroupsContainer [data-subsidy-group]')).find(function (el) {
        return el.getAttribute('data-subsidy-group') === groupName;
      });
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        targetEl.classList.add('ring-2', 'ring-indigo-500');
        setTimeout(function () { targetEl.classList.remove('ring-2', 'ring-indigo-500'); }, 1500);
      }
    }, 60);
  }

  // =========================================================================
  // --- 分頁 2：➕ 新增／修改簽付資料（防呆表單與多受款人） ---
  // =========================================================================

  function updateMethodProcuringHint() {
    const mSel = document.getElementById('f_method');
    const hint = document.getElementById('methodProcuringHint');
    if (mSel && hint) {
      hint.classList.toggle('hidden', mSel.value !== '請購中');
    }
  }

  function populateFormStaticOptions() {
    const mSel = document.getElementById('f_method');
    const prevVal = mSel.value;
    const rawMethods = state.expenseMethods.length > 0 ? state.expenseMethods : ['簽', '請購', '2000元以下', '差旅', '請購中'];
    const methods = isReviewer() ? rawMethods : rawMethods.filter(function (m) { return m !== '請購'; });
    mSel.innerHTML = methods.map(function (m) {
      return '<option value="' + esc(m) + '">' + esc(m) + '</option>';
    }).join('');
    if (prevVal && methods.indexOf(prevVal) !== -1) {
      mSel.value = prevVal;
    } else if (!isReviewer() && prevVal === '請購' && methods.indexOf('請購中') !== -1) {
      mSel.value = '請購中';
    }

    const pills = document.getElementById('methodQuickPills');
    pills.innerHTML = methods.map(function (m) {
      const cls = m === '請購中'
        ? 'method-pill px-2.5 py-0.5 text-xs rounded-full border border-violet-300 bg-violet-50 text-violet-800 hover:bg-violet-100 font-semibold'
        : 'method-pill px-2.5 py-0.5 text-xs rounded-full border border-slate-300 text-slate-600 hover:border-blue-500 hover:text-blue-700';
      return '<button type="button" class="' + cls + '" data-method="' + esc(m) + '">' + (m === '請購中' ? '🛒 ' : '') + esc(m) + '</button>';
    }).join('');
    updateMethodProcuringHint();
  }

  function resetFormToCreate(prefill) {
    state.formMode = 'CREATE';
    state.editingOriginalCode = '';
    state.editingFallbackRow = 0;

    document.getElementById('editModeBanner').classList.add('hidden');
    document.getElementById('formTabTitleText').textContent = '新增簽付資料';
    document.getElementById('submitVoucherBtnText').textContent = isTrialUser()
      ? '🧪 模擬送出（體驗模式不寫入試算表）'
      : '💾 確認送出並寫入試算表';

    // 自動帶入登入者姓名為預設建立者（比照場館行事曆承辦人自動帶入邏輯，並保留手動修改代KEY彈性）
    const defaultCreator = (prefill && prefill.creator) || (state.user ? state.user.username : '');
    document.getElementById('f_creator').value = defaultCreator;
    document.getElementById('f_createDatePreview').value = todayIso() + '（送出時由系統自動押上今日）';

    const mSel = document.getElementById('f_method');
    if (prefill && prefill.method) {
      const targetMethod = (!isReviewer() && prefill.method === '請購') ? '請購中' : prefill.method;
      mSel.value = targetMethod;
    } else if (mSel.options.length > 0) {
      mSel.selectedIndex = 0;
    }
    updateMethodProcuringHint();

    document.getElementById('f_source').value = (prefill && prefill.source) || '';

    const bCode = (prefill && prefill.baseCode) || '';
    setSelectedVoucherBase(bCode);

    const mChk = document.getElementById('f_manualVoucherEnable');
    const mBox = document.getElementById('manualVoucherCodeInputBox');
    const mInp = document.getElementById('f_customVoucherCode');
    if (mChk) mChk.checked = false;
    if (mBox) mBox.classList.add('hidden');
    if (mInp) mInp.value = '';
    updateManualVoucherPreview();

    document.getElementById('f_summary').value = (prefill && prefill.summary) || '';

    const splitWrap = document.getElementById('splitVoucherToggleWrap');
    const splitChk = document.getElementById('f_splitModeChk');
    const splitBox = document.getElementById('splitVoucherBox');
    if (splitWrap) splitWrap.classList.remove('hidden');
    if (splitChk) splitChk.checked = false;
    if (splitBox) splitBox.classList.add('hidden');

    // 重建受款人卡片
    const container = document.getElementById('payeesContainer');
    container.innerHTML = '';
    state.payeeCardCounter = 0;

    if (prefill && Array.isArray(prefill.payees) && prefill.payees.length > 0) {
      prefill.payees.forEach(function (py) { addPayeeCard(py); });
    } else {
      addPayeeCard(null);
    }

    updateFormHintsAndTotals();
  }

  function loadVoucherIntoEditForm(voucher) {
    if (!voucher) return;
    if (voucher.isApproved && !canEditVoucher(voucher)) {
      showToast('此筆簽付單已完成審核（已押送出動支單日期），僅「管理員／審核者」或該科目之「計畫預控」可更正！', 'error');
      return;
    }

    state.formMode = 'EDIT';
    state.editingOriginalCode = voucher.voucherCode || '';
    state.editingFallbackRow = (voucher.sheetRows && voucher.sheetRows[0]) || 0;

    document.getElementById('editModeBanner').classList.remove('hidden');
    document.getElementById('editingVoucherCodeText').textContent = voucher.voucherCode || ('第 ' + state.editingFallbackRow + ' 列');
    document.getElementById('formTabTitleText').textContent = '修改簽付單';
    document.getElementById('submitVoucherBtnText').textContent = isTrialUser()
      ? '🧪 模擬儲存修改（不寫入試算表）'
      : '💾 儲存修改內容';

    document.getElementById('f_creator').value = voucher.creator || (state.user ? state.user.username : '');
    document.getElementById('f_createDatePreview').value = (voucher.createDateDisplay || voucher.createDate || '') + '（保留原建檔日期）';

    const mSel = document.getElementById('f_method');
    if (voucher.method) {
      const targetMethod = (!isReviewer() && voucher.method === '請購') ? '請購中' : voucher.method;
      if (Array.from(mSel.options).every(function (o) { return o.value !== targetMethod; })) {
        const opt = document.createElement('option');
        opt.value = targetMethod;
        opt.textContent = targetMethod;
        mSel.appendChild(opt);
      }
      mSel.value = targetMethod;
    }
    updateMethodProcuringHint();

    document.getElementById('f_source').value = voucher.source || '';
    setSelectedVoucherBase(voucher.baseCode || voucher.code3 || '');
    const mChk = document.getElementById('f_manualVoucherEnable');
    const mBox = document.getElementById('manualVoucherCodeInputBox');
    const mInp = document.getElementById('f_customVoucherCode');
    if (mChk) mChk.checked = false;
    if (mBox) mBox.classList.add('hidden');
    if (mInp) mInp.value = voucher.voucherCode || '';
    updateManualVoucherPreview();
    document.getElementById('f_summary').value = voucher.summary || '';
    const splitWrapEdit = document.getElementById('splitVoucherToggleWrap');
    const splitChkEdit = document.getElementById('f_splitModeChk');
    const splitBoxEdit = document.getElementById('splitVoucherBox');
    if (splitWrapEdit) splitWrapEdit.classList.add('hidden');
    if (splitChkEdit) splitChkEdit.checked = false;
    if (splitBoxEdit) splitBoxEdit.classList.add('hidden');
    state.lastAutoSummaryPrefix = voucher.source ? (voucher.source + '-') : '';
    const editBannerTitle = document.getElementById('editingVoucherCodeText');
    if (editBannerTitle) {
      editBannerTitle.textContent = (voucher.voucherCode || '') + (voucher.isApproved ? '（已審核單更正・保留原送出日）' : '');
    }
    const submitTxt = document.getElementById('submitVoucherBtnText');
    if (submitTxt && voucher.isApproved) {
      submitTxt.textContent = isTrialUser() ? '🧪 模擬更正已審核簽付單' : '🔧 確認更正已審核簽付單';
    }

    const container = document.getElementById('payeesContainer');
    container.innerHTML = '';
    state.payeeCardCounter = 0;
    (voucher.payees || []).forEach(function (py) { addPayeeCard(py); });
    if (state.payeeCardCounter === 0) addPayeeCard(null);

    updateFormHintsAndTotals();
    switchTab('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setSelectedVoucherBase(codeOrShort) {
    const dispInput = document.getElementById('f_voucherBaseDisplay');
    const hiddenInput = document.getElementById('f_voucherBaseCode');
    const raw = String(codeOrShort || '').trim();
    if (!raw) {
      dispInput.value = '';
      hiddenInput.value = '';
      return;
    }
    const vt = state.voucherTypeMap[raw] || (raw.length >= 15 ? state.voucherTypeMap[raw.slice(0, 15)] : null);
    if (vt) {
      hiddenInput.value = vt.baseCode;
      dispInput.value = vt.short3 + ' - ' + vt.baseCode + '｜' + (vt.prefix || vt.category);
    } else {
      hiddenInput.value = raw;
      dispInput.value = raw;
    }
  }

  function getFormTotalAmount() {
    let sum = 0;
    document.querySelectorAll('#payeesContainer .payee-card').forEach(function (card) {
      const v = Number(String(card.querySelector('.py-amount').value || '').replace(/,/g, '').trim());
      if (!isNaN(v) && v > 0) sum += v;
    });
    return sum;
  }

  function evaluateFormBudgetCheck(sourceVal, baseCode, totalAmt) {
    const bo = state.budgetOverview;
    const vt = (baseCode && state.voucherTypeMap[baseCode]) || null;
    const code3 = vt ? vt.short3 : (baseCode && baseCode.length >= 3 ? baseCode.slice(-3) : '');
    const sb = (bo && bo.subjectBalanceMap && vt) ? (bo.subjectBalanceMap[vt.baseCode] || bo.subjectBalanceMap[vt.short3]) : null;
    const subjectPoolOver = Boolean(sb && totalAmt > 0 && (sb.balance - totalAmt) < 0);

    const p = (sourceVal && bo && bo.projectMap) ? bo.projectMap[sourceVal] : null;
    if (!p) {
      return {
        project: null,
        vt: vt,
        code3: code3,
        sb: sb,
        subjectPoolOver: subjectPoolOver,
        projectTotalBlocked: false,
        projectSubjBlocked: false,
        isBlocked: false,
        canInternalTransfer: false
      };
    }

    let origSameProjAmt = 0;
    let origSameProjSubjAmt = 0;
    if (state.formMode === 'EDIT' && state.editingOriginalCode) {
      const origV = state.vouchers.find(function (v) { return v.voucherCode === state.editingOriginalCode; });
      if (origV && origV.source === sourceVal) {
        origSameProjAmt = Number(origV.totalAmount) || 0;
        if (code3 && origV.code3 === code3) {
          origSameProjSubjAmt = origSameProjAmt;
        }
      }
    }

    const availProjTotal = p.remaining + origSameProjAmt;
    const afterProjRem = availProjTotal - totalAmt;
    const projectTotalBlocked = totalAmt > 0 && afterProjRem < 0;

    const controlCodes = (bo && bo.controlSubjectCodes) || [];
    const alloc = code3 ? (p.allocations || []).find(function (a) { return a.code3 === code3; }) : null;
    const isCodeInControlSheet = Boolean(code3 && (alloc || controlCodes.some(function (cs) { return cs.code3 === code3; })));
    const availProjSubj = isCodeInControlSheet ? ((alloc ? alloc.remaining : 0) + origSameProjSubjAmt) : null;
    const projectSubjBlocked = Boolean(!projectTotalBlocked && isCodeInControlSheet && totalAmt > 0 && totalAmt > availProjSubj);
    const deficitProjSubj = projectSubjBlocked ? Math.max(0, totalAmt - availProjSubj) : 0;
    const canInternalTransfer = p.status !== '結案' && (p.allocations || []).some(function (a) {
      return a.code3 !== code3 && a.remaining > 0;
    });

    return {
      project: p,
      vt: vt,
      code3: code3,
      sb: sb,
      subjectPoolOver: subjectPoolOver,
      availProjTotal: availProjTotal,
      afterProjRem: afterProjRem,
      projectTotalBlocked: projectTotalBlocked,
      alloc: alloc,
      isCodeInControlSheet: isCodeInControlSheet,
      availProjSubj: availProjSubj,
      projectSubjBlocked: projectSubjBlocked,
      deficitProjSubj: deficitProjSubj,
      canInternalTransfer: canInternalTransfer,
      isBlocked: projectTotalBlocked || projectSubjBlocked
    };
  }

  function updateFormHintsAndTotals() {
    const totalAmt = getFormTotalAmount();
    const cards = document.querySelectorAll('#payeesContainer .payee-card');
    document.getElementById('payeeCountPill').textContent = cards.length + ' 位受款人';
    document.getElementById('formTotalAmountDisplay').textContent = 'NT$ ' + fmtMoney(totalAmt);

    // 重新編號受款人卡片標題與移除按鈕狀態
    cards.forEach(function (card, idx) {
      const badge = card.querySelector('.payee-idx-title');
      if (badge) badge.textContent = '受款人 #' + (idx + 1);
      const rmBtn = card.querySelector('.remove-payee-btn');
      if (rmBtn) rmBtn.classList.toggle('hidden', cards.length <= 1);
    });

    const srcVal = document.getElementById('f_source').value.trim();
    const bCode = document.getElementById('f_voucherBaseCode').value.trim();
    const check = evaluateFormBudgetCheck(srcVal, bCode, totalAmt);
    const p = check.project;
    const vt = check.vt;
    const sb = check.sb;

    // 1. 經費來源（專案）即時餘額提示卡
    const projBox = document.getElementById('projectBalanceHint');
    if (p) {
      const chips = (p.allocations || []).map(function (a) {
        return '<button type="button" class="pick-proj-alloc-chip px-2 py-0.5 rounded border border-blue-300 bg-white hover:bg-blue-100 text-blue-800 font-medium transition" data-code="' + esc(a.baseCode || a.code3) + '">' +
          esc(a.code3 + ' ' + a.subjectName) + ' (餘 $' + fmtMoney(a.remaining) + ')' +
        '</button>';
      }).join('');

      const quickTransferLink = (p.status !== '結案' && (p.allocations || []).length > 0)
        ? '<button type="button" class="form-quick-transfer-btn px-2 py-0.5 rounded bg-violet-100 hover:bg-violet-200 text-violet-900 border border-violet-300 font-semibold whitespace-nowrap" data-proj="' + esc(p.name) + '" data-to="' + esc(check.projectSubjBlocked ? check.code3 : '') + '" data-amt="' + esc(check.projectSubjBlocked ? check.deficitProjSubj : '') + '">🔄 計畫內勻用</button>'
        : '';

      const subjAllocLine = check.isCodeInControlSheet
        ? '<div class="flex flex-wrap justify-between gap-2 pt-1 border-t border-slate-200/70">' +
            '<span>本計畫在科目 <strong class="font-mono">' + esc(check.code3) + '</strong> 匡列：<strong class="font-mono">$' + fmtMoney(check.alloc ? check.alloc.allocated : 0) + '</strong>｜可用餘額：<strong class="font-mono ' + (check.availProjSubj < 0 || check.projectSubjBlocked ? 'text-red-600' : 'text-emerald-700') + '">$' + fmtMoney(check.availProjSubj) + '</strong></span>' +
            (check.projectSubjBlocked ? '<span class="font-bold text-red-700">尚缺 $' + fmtMoney(check.deficitProjSubj) + '</span>' : '') +
          '</div>'
        : '';

      projBox.className = 'mt-2 p-3 rounded-lg border text-xs space-y-1.5 ' + (check.isBlocked ? 'bg-red-50 border-red-300 text-red-900' : 'bg-blue-50/70 border-blue-200 text-slate-700');
      projBox.innerHTML =
        '<div class="flex flex-wrap items-center justify-between gap-2">' +
          '<span>📁 專案總預算：<strong>$' + fmtMoney(p.totalBudget) + '</strong>｜已用：<strong>$' + fmtMoney(p.usedTotal) + '</strong></span>' +
          '<div class="flex flex-wrap items-center gap-2">' +
            '<span>目前剩餘：<strong class="' + (p.remaining < 0 ? 'text-red-600' : 'text-emerald-700') + '">$' + fmtMoney(p.remaining) + '</strong>' +
              (totalAmt > 0 ? ' ➔ 本單後預估：<strong class="' + (check.afterProjRem < 0 ? 'text-red-600' : 'text-blue-800') + '">$' + fmtMoney(check.afterProjRem) + '</strong>' : '') +
            '</span>' +
            quickTransferLink +
          '</div>' +
        '</div>' +
        subjAllocLine +
        (chips ? '<div class="pt-1 border-t border-blue-200/60 flex flex-wrap items-center gap-1.5"><span class="text-slate-500">點選帶入此專案匡列簽證號：</span>' + chips + '</div>' : '');
      projBox.classList.remove('hidden');
    } else {
      projBox.classList.add('hidden');
    }

    // 2. 簽證號科目即時餘額與配號預覽卡（全組科目餘額不足僅溫和提醒，不阻擋送出）
    const subjBox = document.getElementById('subjectBalanceHint');
    if (vt) {
      let previewCode18 = '';
      if (state.formMode === 'EDIT' && state.editingOriginalCode && state.editingOriginalCode.indexOf(vt.baseCode) === 0) {
        previewCode18 = state.editingOriginalCode + '（維持原號）';
      } else {
        const next3 = state.nextSerialMap[vt.baseCode] || '001';
        const isBlankReuse = state.blankReuseSerialMap && state.blankReuseSerialMap[vt.baseCode] === next3;
        previewCode18 = vt.baseCode + next3 + (isBlankReuse ? '（♻️ 優先複用空號）' : '（送出時自動鎖定配號）');
      }

      let balLine = '';
      if (sb) {
        balLine =
          '<div class="flex flex-wrap justify-between gap-2 pt-1 border-t border-slate-200/70">' +
            '<span>全組科目目前餘額：<strong class="' + (sb.balance < 0 ? 'text-amber-700' : 'text-emerald-700') + '">$' + fmtMoney(sb.balance) + '</strong>' +
              (check.subjectPoolOver
                ? (' <span class="text-amber-800 font-semibold">' + (check.isBlocked ? '（超出全組科目餘額，後續由審核者加減簽）' : '（仍可送出，後續由審核者加減簽）') + '</span>')
                : '') +
            '</span>' +
            '<span>預控款項：<strong>$' + fmtMoney(sb.reserved) + '</strong>｜尚可分配：<strong class="' + (sb.allocatable < 0 ? 'text-amber-700' : 'text-blue-700') + '">$' + fmtMoney(sb.allocatable) + '</strong></span>' +
          '</div>';
      }

      subjBox.className = 'mt-2 p-3 rounded-lg border text-xs space-y-1 ' + (check.subjectPoolOver ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-emerald-50/60 border-emerald-200 text-slate-700');
      subjBox.innerHTML =
        '<div class="flex flex-wrap justify-between gap-2">' +
          '<span>🔢 預計簽付號：<strong class="font-mono text-blue-800">' + esc(previewCode18) + '</strong></span>' +
          '<span class="text-slate-500">用途別：' + esc(vt.category || '-') + '</span>' +
        '</div>' +
        balLine;
      subjBox.classList.remove('hidden');
    } else {
      subjBox.classList.add('hidden');
    }

    // 3. 動支單完整用途說明 (N5) 預覽與重複前綴偵測
    const sumInput = document.getElementById('f_summary');
    const rawSum = sumInput.value.trim();
    const pfx = vt ? (vt.prefix || '') : '';
    const prevTextEl = document.getElementById('purposePreviewText');
    const stripBtn = document.getElementById('stripDuplicatePrefixBtn');

    if (!rawSum && !pfx) {
      prevTextEl.textContent = '（選擇簽證號並輸入摘要後自動預覽）';
      stripBtn.classList.add('hidden');
    } else if (pfx && rawSum.indexOf(pfx) === 0) {
      prevTextEl.textContent = rawSum;
      stripBtn.classList.remove('hidden');
    } else {
      prevTextEl.textContent = pfx + rawSum;
      stripBtn.classList.add('hidden');
    }

    // 4. 阻擋／提醒橫幅與送出按鈕啟停控制
    const warnBox = document.getElementById('overBudgetWarningBox');
    const warnParts = [];
    if (check.projectTotalBlocked) {
      warnParts.push(
        '<div class="font-bold">🚫 超過計畫「' + esc(p.name) + '」總經費可用餘額 ($' + fmtMoney(check.availProjTotal) + ')，超出 $' + fmtMoney(Math.abs(check.afterProjRem)) + '，無法送出！</div>' +
        '<div class="mt-0.5 text-[11px]">計畫總經費不可擅自增額，請調降本單金額後再送出。</div>'
      );
    } else if (check.projectSubjBlocked) {
      const actionBtnHtml = check.canInternalTransfer
        ? '<div class="mt-2"><button type="button" class="form-quick-transfer-btn px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold shadow-sm inline-flex items-center gap-1.5" data-proj="' + esc(p.name) + '" data-to="' + esc(check.code3) + '" data-amt="' + esc(check.deficitProjSubj) + '">🔄 立即執行「計畫內勻用」（補齊 $' + fmtMoney(check.deficitProjSubj) + ' 轉入 ' + esc(check.code3) + '）</button></div>'
        : '<div class="mt-1 text-[11px]">目前此計畫已無其他具剩餘可用額度之科目可勻出。</div>';
      warnParts.push(
        '<div class="font-bold">🚫 本單總額 ($' + fmtMoney(totalAmt) + ') 超出計畫「' + esc(p.name) + '」在科目 ' + esc(check.code3) + ' 之匡列餘額 ($' + fmtMoney(check.availProjSubj) + ')，尚缺 $' + fmtMoney(check.deficitProjSubj) + '，無法直接送出！</div>' +
        actionBtnHtml
      );
    }
    if (!check.isBlocked && check.subjectPoolOver && vt && sb) {
      warnParts.push(
        '<div>' +
          '💡 提醒：本單總額 ($' + fmtMoney(totalAmt) + ') 超出全組簽證號科目「' + esc(vt.short3 + ' ' + sb.subjectName) + '」目前餘額 ($' + fmtMoney(sb.balance) + ')，<strong>仍可順利送出</strong>，後續由審核者辦理加減簽即可。' +
        '</div>'
      );
    }

    if (warnParts.length > 0) {
      warnBox.className = 'mb-4 p-3.5 rounded-lg border text-xs ' + (check.isBlocked ? 'bg-red-50 border-red-300 text-red-900' : 'bg-amber-50 border-amber-300 text-amber-900');
      warnBox.innerHTML = warnParts.join('');
      warnBox.classList.remove('hidden');
    } else {
      warnBox.classList.add('hidden');
    }

    const submitBtn = document.getElementById('submitVoucherBtn');
    if (submitBtn && !state.isBusy) {
      submitBtn.disabled = false;
      submitBtn.classList.remove('opacity-50', 'cursor-not-allowed');
    }
  }

  function normalizeStaffGroup(unit) {
    const u = String(unit || '').trim();
    if (!u) return '其他人員';
    return u.replace(/長$/, '') || u;
  }

  function updateManualVoucherPreview() {
    const preview = document.getElementById('manualVoucherCodePreview');
    const inp = document.getElementById('f_customVoucherCode');
    const baseCode = (document.getElementById('f_voucherBaseCode') && document.getElementById('f_voucherBaseCode').value.trim()) || '';
    if (!preview || !inp) return;
    const raw = inp.value.replace(/\s+/g, '').trim();
    if (!raw) {
      preview.textContent = '勾選後送出時將改用上方指定號碼（仍會自動檢查不可重複）';
      preview.className = 'text-[11px] text-purple-700';
      return;
    }
    if (/^\d{3}$/.test(raw) && baseCode) {
      preview.textContent = '將套用簽付號：' + baseCode + raw;
      preview.className = 'text-[11px] text-emerald-700 font-semibold';
    } else if (/^\d+-\d+-\d{10}$/.test(raw)) {
      const okBase = !baseCode || raw.slice(0, 15) === baseCode;
      preview.textContent = okBase
        ? ('將套用簽付號：' + raw)
        : ('⚠️ 前 15 碼（' + raw.slice(0, 15) + '）與所選科目（' + baseCode + '）不一致');
      preview.className = 'text-[11px] font-semibold ' + (okBase ? 'text-emerald-700' : 'text-red-600');
    } else {
      preview.textContent = '⚠️ 請輸入 3 碼流水號（如 058）或完整 18 碼簽付號';
      preview.className = 'text-[11px] text-amber-700 font-semibold';
    }
  }

  // 建立單張受款人明細卡片
  function addPayeeCard(prefill) {
    state.payeeCardCounter++;
    const cid = 'pycard_' + state.payeeCardCounter;
    const container = document.getElementById('payeesContainer');

    const initHasProfile = (prefill && prefill.hasProfile) ? prefill.hasProfile : '否';
    const initPayeeName = (prefill && prefill.payeeName) ? prefill.payeeName : '';
    const initAmount = (prefill && prefill.amount) ? prefill.amount : '';
    const initTaxId = (prefill && prefill.taxOrId) ? prefill.taxOrId : '';
    const initPhone = (prefill && prefill.phone) ? prefill.phone : '';
    const initEmail = (prefill && prefill.payeeEmail) ? prefill.payeeEmail : '';
    const initAddress = (prefill && prefill.address) ? prefill.address : '';
    const initBank = (prefill && prefill.bankBranch) ? prefill.bankBranch : '';
    const initAccName = (prefill && prefill.accountName) ? prefill.accountName : '';
    const initAccNo = (prefill && prefill.accountNo) ? prefill.accountNo : '';
    const initNoteType = (prefill && prefill.noteType) ? prefill.noteType : '統一發票';
    const initNoteDate = (prefill && prefill.noteDate) ? normalizeRocDate7(prefill.noteDate) : '';
    const initNoteDateIso = roc7ToIsoDate(initNoteDate);
    const initInvoiceNo = (prefill && prefill.invoiceNo) ? String(prefill.invoiceNo).toUpperCase() : '';
    const initNoteOther = (prefill && prefill.noteOther) ? prefill.noteOther : '';
    const noteOtherChips = NOTE_OTHER_PRESETS.map(function (label) {
      return '<button type="button" class="py-noteother-chip px-2 py-0.5 text-[11px] rounded-full border border-indigo-200 bg-white hover:bg-indigo-100 text-indigo-800 font-medium transition" data-val="' + esc(label) + '">' + esc(label) + '</button>';
    }).join('');

    const card = document.createElement('div');
    card.id = cid;
    card.className = 'payee-card rounded-xl border border-slate-300 bg-slate-50/60 p-4 sm:p-5 space-y-4 relative';

    // 同仁代墊快捷按鈕列：預設僅顯示同組人員，其他組別收納至可展開區塊
    const myGroup = normalizeStaffGroup(state.user && state.user.unit);
    const sameGroupStaff = [];
    const otherGroupsMap = {};
    (state.staffList || []).forEach(function (st) {
      const g = normalizeStaffGroup(st.unit);
      if (g === myGroup) {
        sameGroupStaff.push(st);
      } else {
        if (!otherGroupsMap[g]) otherGroupsMap[g] = [];
        otherGroupsMap[g].push(st);
      }
    });
    const renderStaffChip = function (st) {
      const isMe = state.user && st.name === state.user.username;
      return '<button type="button" class="staff-advance-chip px-2.5 py-1 rounded-full text-xs font-semibold border transition ' +
        (isMe ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300 hover:border-blue-500') +
        '" data-name="' + esc(st.name + '代墊') + '">' +
        (isMe ? '🙋 本人：' : '') + esc(st.name + '代墊') +
      '</button>';
    };
    const sameChipsHtml = (sameGroupStaff.length > 0 ? sameGroupStaff : (state.staffList || [])).map(renderStaffChip).join('');
    const otherGroupNames = sameGroupStaff.length > 0 ? Object.keys(otherGroupsMap) : [];
    const otherGroupsHtml = otherGroupNames.length > 0
      ? '<details class="pt-1.5 border-t border-emerald-200/70">' +
          '<summary class="cursor-pointer text-[11px] font-semibold text-emerald-800 hover:underline select-none">▸ 展開其他組別人員（' + esc(otherGroupNames.join('、')) + '）</summary>' +
          '<div class="mt-2 space-y-2">' +
            otherGroupNames.map(function (gName) {
              return '<div class="flex flex-wrap items-center gap-1.5">' +
                '<span class="text-[11px] font-semibold text-emerald-900 bg-emerald-100/80 px-2 py-0.5 rounded">' + esc(gName) + '</span>' +
                otherGroupsMap[gName].map(renderStaffChip).join('') +
              '</div>';
            }).join('') +
          '</div>' +
        '</details>'
      : '';
    const staffChips = '<div class="flex flex-wrap gap-1.5">' + sameChipsHtml + '</div>' + otherGroupsHtml;

    card.innerHTML =
      '<div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">' +
        '<div class="flex items-center gap-2">' +
          '<span class="payee-idx-title font-bold text-slate-800 text-sm">受款人 #1</span>' +
          '<span class="py-mode-badge px-2 py-0.5 text-xs rounded-full font-semibold"></span>' +
        '</div>' +
        '<div class="flex flex-wrap items-center gap-1.5">' +
          '<button type="button" class="py-pick-temp-btn text-xs font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded border border-indigo-200">🛒 帶入暫存</button>' +
          '<button type="button" class="py-save-temp-btn text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 px-2.5 py-1 rounded border border-amber-200">⭐ 存至暫存</button>' +
          '<button type="button" class="remove-payee-btn text-xs font-semibold text-red-600 hover:bg-red-50 px-2.5 py-1 rounded border border-red-200">✕ 移除此受款人</button>' +
        '</div>' +
      '</div>' +

      '<div class="grid grid-cols-1 md:grid-cols-12 gap-3.5">' +
        '<!-- 是否有建檔? (K欄) -->' +
        '<div class="md:col-span-5 relative py-profile-wrap">' +
          '<label class="form-label">是否有建檔? (K欄) <span class="text-red-500">*</span></label>' +
          '<div class="relative">' +
            '<input type="text" class="form-input py-has-profile pr-8" value="' + esc(initHasProfile) + '" placeholder="輸入「否」、「郵局」或搜尋受款人代碼廠商..." autocomplete="off" />' +
            '<button type="button" class="py-toggle-profile-btn absolute inset-y-0 right-0 px-2.5 text-slate-400 hover:text-slate-600">▼</button>' +
            '<div class="combo-dropdown py-profile-dropdown hidden"></div>' +
          '</div>' +
          '<div class="flex flex-wrap gap-1.5 mt-1.5">' +
            '<button type="button" class="py-quick-profile px-2 py-0.5 text-[11px] rounded bg-slate-200 hover:bg-slate-300 text-slate-800 font-semibold" data-val="否">未建檔 (外部講師/新廠商)</button>' +
            '<button type="button" class="py-quick-profile px-2 py-0.5 text-[11px] rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-900 font-semibold" data-val="' + POST_OFFICE_PAYEE + '">📮 郵局 (同仁代墊)</button>' +
          '</div>' +
        '</div>' +

        '<!-- 受款人名稱 / OOO代墊 (J欄) -->' +
        '<div class="md:col-span-4">' +
          '<label class="form-label">受款人名稱 / OOO代墊 (J欄) <span class="text-red-500">*</span></label>' +
          '<input type="text" class="form-input py-name" value="' + esc(initPayeeName) + '" placeholder="姓名、公司全銜或 OOO代墊" />' +
        '</div>' +

        '<!-- 金額 (I欄) -->' +
        '<div class="md:col-span-3">' +
          '<label class="form-label">金額 (I欄，新臺幣) <span class="text-red-500">*</span></label>' +
          '<input type="number" min="1" step="1" class="form-input py-amount font-mono font-bold text-blue-800" value="' + esc(initAmount) + '" placeholder="請輸入正整數金額" />' +
        '</div>' +
      '</div>' +

      '<!-- 附記事項與詳細欄位區（緊鄰並排，連動統一發票／普通收據／其他） -->' +
      '<div class="py-note-detail-box p-3 rounded-lg bg-indigo-50/60 border border-indigo-200/80">' +
        '<div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">' +
          '<div class="md:col-span-3">' +
            '<label class="form-label text-indigo-900">附記事項 (AH欄)</label>' +
            '<select class="form-select py-notetype">' +
              '<option value="統一發票"' + (initNoteType === '統一發票' ? ' selected' : '') + '>統一發票</option>' +
              '<option value="普通收據"' + (initNoteType === '普通收據' ? ' selected' : '') + '>普通收據</option>' +
              '<option value="其他"' + (initNoteType === '其他' ? ' selected' : '') + '>其他</option>' +
            '</select>' +
          '</div>' +
          '<div class="md:col-span-4 py-note-date-wrap">' +
            '<label class="form-label text-indigo-900">開立日期（民國7碼，如 1151224）</label>' +
            '<div class="flex items-center gap-1.5">' +
              '<input type="text" class="form-input py-notedate font-mono" value="' + esc(initNoteDate) + '" placeholder="例如：1151224" maxlength="10" />' +
              '<input type="date" class="py-notedate-picker border border-slate-300 rounded-lg px-2 py-2 text-xs bg-white text-slate-700 cursor-pointer" value="' + esc(initNoteDateIso) + '" title="從日曆選取日期（自動轉民國7碼）" />' +
            '</div>' +
          '</div>' +
          '<div class="md:col-span-5 py-note-inv-wrap">' +
            '<label class="form-label text-indigo-900">發票號碼</label>' +
            '<input type="text" class="form-input py-invoiceno font-mono uppercase" value="' + esc(initInvoiceNo) + '" placeholder="例如：AB12345678（自動大寫去空白）" />' +
          '</div>' +
          '<div class="md:col-span-9 py-note-other-wrap space-y-1.5">' +
            '<label class="form-label text-indigo-900">其它說明（可點選預設項目或自行填寫）</label>' +
            '<input type="text" class="form-input py-noteother" value="' + esc(initNoteOther) + '" placeholder="請點選下方預設項目，或自行輸入說明..." />' +
            '<div class="flex flex-wrap gap-1.5">' + noteOtherChips + '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<!-- 郵局代墊專屬同仁快選列 -->' +
      '<div class="py-advance-chips-box hidden p-3 rounded-lg bg-emerald-50 border border-emerald-200 space-y-1.5">' +
        '<div class="text-xs font-semibold text-emerald-900">📮 已選臺南郵局代墊：點選下方同組同仁自動帶入「OOO代墊」（其他組別可展開選擇）：</div>' +
        staffChips +
      '</div>' +

      '<!-- 已建檔廠商免填提示列 -->' +
      '<div class="py-built-vendor-box hidden p-2.5 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-between text-xs text-blue-900">' +
        '<span>✓ 會計系統已建檔受款人，無須重複填寫銀行帳號與統編。</span>' +
        '<button type="button" class="py-toggle-extra-fields text-blue-700 underline font-semibold">展開選填聯絡/匯款欄</button>' +
      '</div>' +

      '<!-- 未建檔匯款與扣繳詳細欄位區 (L~R欄) -->' +
      '<div class="py-detail-fields grid grid-cols-1 md:grid-cols-12 gap-3.5 pt-2 border-t border-slate-200/80">' +
        '<div class="md:col-span-4">' +
          '<label class="form-label">身分證字號 / 統一編號 (L欄)</label>' +
          '<input type="text" class="form-input py-taxid font-mono uppercase" value="' + esc(initTaxId) + '" placeholder="8碼統編 或 10碼身分證/居留證" />' +
          '<div class="py-taxid-hint text-[11px] text-slate-500 mt-0.5">保留前導 0（如 00178733）</div>' +
        '</div>' +
        '<div class="md:col-span-4">' +
          '<label class="form-label">聯絡電話 (M欄)</label>' +
          '<input type="text" class="form-input py-phone font-mono" value="' + esc(initPhone) + '" placeholder="例如：0912345678 或 06-3035855" />' +
        '</div>' +
        '<div class="md:col-span-4">' +
          '<label class="form-label">E-mail (R欄，匯款通知用)</label>' +
          '<input type="email" class="form-input py-email" value="' + esc(initEmail) + '" placeholder="選填" />' +
        '</div>' +

        '<div class="md:col-span-12">' +
          '<label class="form-label">戶籍或公司地址 (N欄)</label>' +
          '<input type="text" class="form-input py-address" value="' + esc(initAddress) + '" placeholder="講師扣繳或未建檔廠商地址" />' +
        '</div>' +

        '<div class="md:col-span-5 relative py-bank-wrap">' +
          '<label class="form-label">銀行(分行) (O欄) <span class="py-req-star text-red-500">*</span></label>' +
          '<div class="relative">' +
            '<input type="text" class="form-input py-bank pr-8" value="' + esc(initBank) + '" placeholder="支援簡稱搜尋：806府東、台銀基隆、郵局、中信..." autocomplete="off" />' +
            '<button type="button" class="py-toggle-bank-btn absolute inset-y-0 right-0 px-2.5 text-slate-400 hover:text-slate-600">▼</button>' +
            '<div class="combo-dropdown py-bank-dropdown hidden"></div>' +
          '</div>' +
        '</div>' +

        '<div class="md:col-span-3">' +
          '<label class="form-label flex items-center justify-between">' +
            '<span>帳號戶名 (P欄)</span>' +
            '<span class="text-[11px] font-medium text-emerald-700">🔒 同受款人（自動帶入）</span>' +
          '</label>' +
          '<input type="text" class="form-input py-accname bg-slate-100 text-slate-600 cursor-not-allowed" value="' + esc(initPayeeName) + '" readonly tabindex="-1" placeholder="自動帶入受款人名稱" />' +
        '</div>' +

        '<div class="md:col-span-4">' +
          '<label class="form-label">銀行帳號 (Q欄，純數字免破折號) <span class="py-req-star text-red-500">*</span></label>' +
          '<input type="text" class="form-input py-accno font-mono" value="' + esc(initAccNo) + '" placeholder="自動過濾空白與 - 符號，保留前導0" />' +
        '</div>' +
      '</div>' +

      '<div class="pt-2 border-t border-slate-200/70 flex items-center justify-between">' +
        '<label class="inline-flex items-center gap-1.5 text-xs text-indigo-800 cursor-pointer select-none">' +
          '<input type="checkbox" class="py-autosave-temp w-3.5 h-3.5 rounded border-indigo-300 text-indigo-600" />' +
          '<span>⭐ 送出本單時，一併存入「我的雲端暫存受款人」（方便同活動跨單重複帶入）</span>' +
        '</label>' +
      '</div>';

    container.appendChild(card);
    bindPayeeCardEvents(card, Boolean(initBank || initAccNo || initTaxId));
    refreshPayeeCardModeUI(card, Boolean(initBank || initAccNo || initTaxId));
    refreshPayeeNoteUI(card);
    updateFormHintsAndTotals();
  }

  function refreshPayeeNoteUI(card) {
    const noteSel = card.querySelector('.py-notetype');
    if (!noteSel) return;
    const t = noteSel.value || '統一發票';
    const dateWrap = card.querySelector('.py-note-date-wrap');
    const invWrap = card.querySelector('.py-note-inv-wrap');
    const otherWrap = card.querySelector('.py-note-other-wrap');
    if (dateWrap) dateWrap.classList.toggle('hidden', t === '其他');
    if (invWrap) invWrap.classList.toggle('hidden', t !== '統一發票');
    if (otherWrap) otherWrap.classList.toggle('hidden', t !== '其他');

    const othVal = (card.querySelector('.py-noteother') && card.querySelector('.py-noteother').value.trim()) || '';
    card.querySelectorAll('.py-noteother-chip').forEach(function (chip) {
      const active = othVal && chip.getAttribute('data-val') === othVal;
      chip.classList.toggle('bg-indigo-600', Boolean(active));
      chip.classList.toggle('text-white', Boolean(active));
      chip.classList.toggle('border-indigo-600', Boolean(active));
      chip.classList.toggle('bg-white', !active);
      chip.classList.toggle('text-indigo-800', !active);
      chip.classList.toggle('border-indigo-200', !active);
    });
  }

  function refreshPayeeCardModeUI(card, forceShowDetails) {
    const profileVal = card.querySelector('.py-has-profile').value.trim() || '否';
    const nameInput = card.querySelector('.py-name');
    const badge = card.querySelector('.py-mode-badge');
    const advBox = card.querySelector('.py-advance-chips-box');
    const vendorBox = card.querySelector('.py-built-vendor-box');
    const detailBox = card.querySelector('.py-detail-fields');
    const reqStars = card.querySelectorAll('.py-req-star');

    const accNameInput = card.querySelector('.py-accname');
    if (profileVal === POST_OFFICE_PAYEE) {
      badge.textContent = '📮 同仁郵局代墊';
      badge.className = 'py-mode-badge px-2 py-0.5 text-xs rounded-full font-semibold bg-emerald-100 text-emerald-800';
      advBox.classList.remove('hidden');
      vendorBox.classList.remove('hidden');
      if (nameInput.value.trim() && nameInput.value.trim().slice(-2) !== '代墊') {
        nameInput.value = nameInput.value.trim() + '代墊';
      }
      detailBox.classList.toggle('hidden', !forceShowDetails);
      reqStars.forEach(function (s) { s.classList.add('hidden'); });
    } else if (profileVal !== '否') {
      badge.textContent = '🏢 已建檔廠商';
      badge.className = 'py-mode-badge px-2 py-0.5 text-xs rounded-full font-semibold bg-blue-100 text-blue-800';
      advBox.classList.add('hidden');
      vendorBox.classList.remove('hidden');
      if (!nameInput.value.trim()) {
        nameInput.value = profileVal;
      }
      detailBox.classList.toggle('hidden', !forceShowDetails);
      reqStars.forEach(function (s) { s.classList.add('hidden'); });
    } else {
      badge.textContent = '👤 未建檔受款人（需填匯款帳號）';
      badge.className = 'py-mode-badge px-2 py-0.5 text-xs rounded-full font-semibold bg-amber-100 text-amber-900';
      advBox.classList.add('hidden');
      vendorBox.classList.add('hidden');
      detailBox.classList.remove('hidden');
      reqStars.forEach(function (s) { s.classList.remove('hidden'); });
    }
    if (accNameInput) accNameInput.value = nameInput.value.trim();
  }

  function bindPayeeCardEvents(card) {
    const profileInput = card.querySelector('.py-has-profile');
    const profileDd = card.querySelector('.py-profile-dropdown');
    const nameInput = card.querySelector('.py-name');
    const amtInput = card.querySelector('.py-amount');
    const accNameInput = card.querySelector('.py-accname');
    const accNoInput = card.querySelector('.py-accno');
    const taxIdInput = card.querySelector('.py-taxid');
    const taxHint = card.querySelector('.py-taxid-hint');
    const bankInput = card.querySelector('.py-bank');
    const bankDd = card.querySelector('.py-bank-dropdown');

    // 移除受款人卡片
    card.querySelector('.remove-payee-btn').onclick = function () {
      card.remove();
      updateFormHintsAndTotals();
    };

    // 帶入暫存 / 存至暫存（雲端暫存受款人口袋）
    const pickTempBtn = card.querySelector('.py-pick-temp-btn');
    if (pickTempBtn) {
      pickTempBtn.onclick = function () {
        state.activeTempTargetCardId = card.id;
        renderTempPayeesModal();
        openModal('tempPayeesModal');
        refreshTempPayeesFromCloud();
      };
    }
    const saveTempBtn = card.querySelector('.py-save-temp-btn');
    if (saveTempBtn) {
      saveTempBtn.onclick = function () {
        saveCardToTempPayees(card);
      };
    }

    // 附記事項明細聯動（統一發票／普通收據／其他）
    const noteTypeSel = card.querySelector('.py-notetype');
    const noteDateInput = card.querySelector('.py-notedate');
    const noteDatePicker = card.querySelector('.py-notedate-picker');
    const invoiceNoInput = card.querySelector('.py-invoiceno');
    const noteOtherInput = card.querySelector('.py-noteother');
    if (noteTypeSel) {
      noteTypeSel.addEventListener('change', function () {
        refreshPayeeNoteUI(card);
      });
    }
    if (noteDatePicker && noteDateInput) {
      noteDatePicker.addEventListener('change', function () {
        if (noteDatePicker.value) {
          noteDateInput.value = normalizeRocDate7(noteDatePicker.value);
        }
      });
    }
    if (noteDateInput) {
      noteDateInput.addEventListener('blur', function () {
        const norm = normalizeRocDate7(noteDateInput.value);
        if (norm) {
          noteDateInput.value = norm;
          if (noteDatePicker) noteDatePicker.value = roc7ToIsoDate(norm);
        }
      });
    }
    if (invoiceNoInput) {
      invoiceNoInput.addEventListener('input', function () {
        const cleaned = invoiceNoInput.value.replace(/\s+/g, '').toUpperCase();
        if (invoiceNoInput.value !== cleaned) invoiceNoInput.value = cleaned;
      });
    }
    if (noteOtherInput) {
      noteOtherInput.addEventListener('input', function () {
        refreshPayeeNoteUI(card);
      });
    }
    card.querySelectorAll('.py-noteother-chip').forEach(function (chip) {
      chip.onclick = function () {
        if (noteOtherInput) noteOtherInput.value = chip.getAttribute('data-val') || '';
        refreshPayeeNoteUI(card);
      };
    });

    // 金額即時加總
    amtInput.addEventListener('input', updateFormHintsAndTotals);

    // 受款人名稱必定同步帳號戶名 & 郵局自動加代墊
    nameInput.addEventListener('input', function () {
      accNameInput.value = nameInput.value.trim();
    });
    nameInput.addEventListener('blur', function () {
      const pVal = profileInput.value.trim();
      const nVal = nameInput.value.trim();
      if (pVal === POST_OFFICE_PAYEE && nVal && nVal.slice(-2) !== '代墊') {
        nameInput.value = nVal + '代墊';
      }
      accNameInput.value = nameInput.value.trim();
    });

    // 銀行帳號自動去除破折號與空白
    accNoInput.addEventListener('input', function () {
      const cleaned = accNoInput.value.replace(/[^\d]/g, '');
      if (accNoInput.value !== cleaned) accNoInput.value = cleaned;
    });

    // 統編 / 身分證格式即時提示
    taxIdInput.addEventListener('input', function () {
      const v = taxIdInput.value.trim().toUpperCase();
      if (!v) {
        taxHint.textContent = '保留前導 0（如 00178733）';
        taxHint.className = 'py-taxid-hint text-[11px] text-slate-500 mt-0.5';
      } else if (/^\d{8}$/.test(v)) {
        taxHint.textContent = '✓ 8 碼統一編號格式';
        taxHint.className = 'py-taxid-hint text-[11px] text-emerald-700 font-medium mt-0.5';
      } else if (/^[A-Z][1289A-D]\d{8}$/.test(v)) {
        taxHint.textContent = '✓ 10 碼身分證／居留證字號格式';
        taxHint.className = 'py-taxid-hint text-[11px] text-emerald-700 font-medium mt-0.5';
      } else {
        taxHint.textContent = '提示：一般統編為 8 碼數字，身分證/新式居留證為 10 碼';
        taxHint.className = 'py-taxid-hint text-[11px] text-amber-700 mt-0.5';
      }
    });

    // 快捷切換「否」或「郵局代墊」
    card.querySelectorAll('.py-quick-profile').forEach(function (btn) {
      btn.onclick = function () {
        const targetVal = btn.getAttribute('data-val');
        const prevProfile = profileInput.value.trim();
        profileInput.value = targetVal;
        if (targetVal === '否' && prevProfile === POST_OFFICE_PAYEE) {
          if (nameInput.value.endsWith('代墊')) {
            nameInput.value = nameInput.value.slice(0, -2);
          }
        }
        refreshPayeeCardModeUI(card, false);
      };
    });

    // 同仁代墊姓名快選
    card.querySelectorAll('.staff-advance-chip').forEach(function (chip) {
      chip.onclick = function () {
        nameInput.value = chip.getAttribute('data-name');
        accNameInput.value = nameInput.value.trim();
      };
    });

    // 展開已建檔選填欄位
    card.querySelector('.py-toggle-extra-fields').onclick = function () {
      const box = card.querySelector('.py-detail-fields');
      box.classList.toggle('hidden');
    };

    // 「是否有建檔?」下拉智慧搜尋
    const renderProfileDropdown = function (filterKw) {
      const kw = normText(filterKw);
      const items = [{ code: '', name: '否', label: '否（未建檔外部受款人／講師／新廠商）' }];
      state.payees.forEach(function (p) {
        items.push({
          code: p.code,
          name: p.name,
          label: (p.code ? p.code + ' - ' : '') + p.name
        });
      });

      const matched = items.filter(function (it) {
        if (!kw) return true;
        return normText(it.label).indexOf(kw) !== -1;
      }).slice(0, 60);

      if (matched.length === 0) {
        profileDd.innerHTML = '<div class="p-3 text-xs text-slate-400">無相符的建檔受款人，若未建檔請選「否」</div>';
      } else {
        profileDd.innerHTML = matched.map(function (it) {
          return '<div class="combo-item" data-val="' + esc(it.name) + '">' + esc(it.label) + '</div>';
        }).join('');
      }
      profileDd.classList.remove('hidden');

      profileDd.querySelectorAll('.combo-item').forEach(function (el) {
        el.onmousedown = function (ev) {
          ev.preventDefault();
          const chosen = el.getAttribute('data-val');
          const oldVal = profileInput.value.trim();
          profileInput.value = chosen;
          profileDd.classList.add('hidden');

          if (chosen !== POST_OFFICE_PAYEE && chosen !== '否') {
            nameInput.value = chosen;
            accNameInput.value = chosen;
          } else if (chosen === '否' && oldVal === POST_OFFICE_PAYEE && nameInput.value.endsWith('代墊')) {
            nameInput.value = nameInput.value.slice(0, -2);
          }
          refreshPayeeCardModeUI(card, false);
        };
      });
    };

    profileInput.addEventListener('focus', function () {
      const v = profileInput.value.trim();
      renderProfileDropdown(v === '否' ? '' : v);
    });
    profileInput.addEventListener('input', function () {
      renderProfileDropdown(profileInput.value);
    });
    profileInput.addEventListener('blur', function () {
      setTimeout(function () {
        profileDd.classList.add('hidden');
        // 若使用者輸入代碼或關鍵字未點選，自動嘗試唯一匹配或歸為「否」
        const raw = profileInput.value.trim();
        if (!raw) {
          profileInput.value = '否';
        } else if (raw !== '否') {
          const exact = state.payees.find(function (p) { return p.name === raw || p.code === raw; });
          if (exact) {
            profileInput.value = exact.name;
            if (exact.name !== POST_OFFICE_PAYEE && !nameInput.value.trim()) {
              nameInput.value = exact.name;
            }
          }
        }
        refreshPayeeCardModeUI(card, false);
      }, 160);
    });
    card.querySelector('.py-toggle-profile-btn').onclick = function () {
      if (profileDd.classList.contains('hidden')) {
        renderProfileDropdown('');
        profileInput.focus();
      } else {
        profileDd.classList.add('hidden');
      }
    };

    // 「銀行(分行)」5,349 筆智慧簡稱搜尋器
    const renderBankDropdown = function (query) {
      if (!state.banksLoaded) {
        bankDd.innerHTML = '<div class="p-3 text-xs text-blue-600">正在載入 5,349 筆銀行分行資料庫，請稍候 1 秒...</div>';
        bankDd.classList.remove('hidden');
        return;
      }
      const matches = searchBanks(query, 35);
      if (matches.length === 0) {
        bankDd.innerHTML = '<div class="p-3 text-xs text-slate-400">找不到相符銀行分行（可試試「806府東」、「台銀基隆」、「郵局」）</div>';
      } else {
        bankDd.innerHTML = matches.map(function (b) {
          return '<div class="combo-item flex justify-between" data-val="' + esc(b.canonical) + '">' +
            '<span><strong class="font-mono text-blue-700 mr-1.5">' + esc(b.code) + '</strong>' + esc(b.name) + '</span>' +
          '</div>';
        }).join('');
      }
      bankDd.classList.remove('hidden');

      bankDd.querySelectorAll('.combo-item').forEach(function (el) {
        el.onmousedown = function (ev) {
          ev.preventDefault();
          bankInput.value = el.getAttribute('data-val');
          bankDd.classList.add('hidden');
        };
      });
    };

    bankInput.addEventListener('focus', function () {
      renderBankDropdown(bankInput.value);
    });
    bankInput.addEventListener('input', function () {
      renderBankDropdown(bankInput.value);
    });
    bankInput.addEventListener('blur', function () {
      setTimeout(function () {
        bankDd.classList.add('hidden');
        const raw = bankInput.value.trim();
        if (raw && !/^\d{7}\s+\S+/.test(raw) && state.banksLoaded) {
          const m = searchBanks(raw, 2);
          if (m.length === 1) bankInput.value = m[0].canonical;
        }
      }, 160);
    });
    card.querySelector('.py-toggle-bank-btn').onclick = function () {
      if (bankDd.classList.contains('hidden')) {
        renderBankDropdown('');
        bankInput.focus();
      } else {
        bankDd.classList.add('hidden');
      }
    };
  }

  // 主表單送出（新增或修改）
  async function handleFormSubmit(ev) {
    ev.preventDefault();

    const creator = document.getElementById('f_creator').value.trim();
    const method = document.getElementById('f_method').value.trim();
    const source = document.getElementById('f_source').value.trim();
    let baseCode = document.getElementById('f_voucherBaseCode').value.trim();
    const dispBase = document.getElementById('f_voucherBaseDisplay').value.trim();
    const summary = document.getElementById('f_summary').value.trim();

    if (!baseCode && dispBase) {
      const m = dispBase.match(/(\d+-\d+-\d{7})/);
      if (m) baseCode = m[1];
      else if (/^\d{3}$/.test(dispBase) && state.voucherTypeMap[dispBase]) {
        baseCode = state.voucherTypeMap[dispBase].baseCode;
      }
    }

    if (!creator) {
      showToast('請填寫或選擇「建立者 (F欄)」。', 'error');
      document.getElementById('f_creator').focus();
      return;
    }
    if (!method) {
      showToast('請選擇「動支方式 (E欄)」。', 'error');
      return;
    }
    if (!summary) {
      showToast('請填寫「摘要（用途說明，H欄）」。', 'error');
      document.getElementById('f_summary').focus();
      return;
    }

    const splitModeChkEl = document.getElementById('f_splitModeChk');
    const isSplitCreate = (state.formMode === 'CREATE' && splitModeChkEl && splitModeChkEl.checked);
    if (!isSplitCreate && (!baseCode || !state.voucherTypeMap[baseCode])) {
      showToast('請從下拉選單選擇有效的「簽證號科目 (G欄)」。', 'error');
      document.getElementById('f_voucherBaseDisplay').focus();
      return;
    }

    const cards = document.querySelectorAll('#payeesContainer .payee-card');
    if (cards.length === 0) {
      showToast('請至少新增 1 位受款人。', 'error');
      return;
    }

    const payeesPayload = [];
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i];
      const idxLabel = '受款人 #' + (i + 1);
      const hasProfile = c.querySelector('.py-has-profile').value.trim() || '否';
      let payeeName = c.querySelector('.py-name').value.trim();
      const amount = Number(String(c.querySelector('.py-amount').value || '').replace(/,/g, '').trim());
      const taxOrId = c.querySelector('.py-taxid').value.trim().toUpperCase();
      const phone = c.querySelector('.py-phone').value.trim();
      const payeeEmail = c.querySelector('.py-email').value.trim();
      const address = c.querySelector('.py-address').value.trim();
      const bankBranch = c.querySelector('.py-bank').value.trim();
      const isProcuringMethod = method === '請購中';
      // 帳號戶名必定與受款人名稱相同
      const accountName = (hasProfile === POST_OFFICE_PAYEE && payeeName && !payeeName.endsWith('代墊'))
        ? (payeeName + '代墊')
        : payeeName;
      const accountNo = c.querySelector('.py-accno').value.replace(/[\s\-]/g, '').trim();
      const noteType = (c.querySelector('.py-notetype') && c.querySelector('.py-notetype').value) || '統一發票';
      const noteDate = (noteType === '統一發票' || noteType === '普通收據')
        ? normalizeRocDate7(c.querySelector('.py-notedate') && c.querySelector('.py-notedate').value)
        : '';
      const invoiceNo = (noteType === '統一發票')
        ? String((c.querySelector('.py-invoiceno') && c.querySelector('.py-invoiceno').value) || '').replace(/\s+/g, '').toUpperCase()
        : '';
      const noteOther = (noteType === '其他')
        ? String((c.querySelector('.py-noteother') && c.querySelector('.py-noteother').value) || '').trim()
        : '';

      if (!payeeName && !isProcuringMethod) {
        showToast(idxLabel + '：請填寫「受款人名稱 / OOO代墊」。', 'error');
        c.querySelector('.py-name').focus();
        return;
      }
      if (!amount || amount <= 0 || !Number.isFinite(amount)) {
        showToast(idxLabel + '：請輸入大於 0 的金額。', 'error');
        c.querySelector('.py-amount').focus();
        return;
      }
      if (hasProfile === POST_OFFICE_PAYEE && payeeName && !payeeName.endsWith('代墊')) {
        payeeName += '代墊';
        c.querySelector('.py-name').value = payeeName;
      }
      if (hasProfile === '否' && !isProcuringMethod) {
        if (!bankBranch) {
          showToast(idxLabel + '（未建檔受款人）：請選擇「銀行(分行)」。', 'error');
          c.querySelector('.py-bank').focus();
          return;
        }
        if (!accountNo) {
          showToast(idxLabel + '（未建檔受款人）：請填寫「銀行帳號」。', 'error');
          c.querySelector('.py-accno').focus();
          return;
        }
      }

      payeesPayload.push({
        hasProfile: hasProfile,
        payeeName: payeeName,
        amount: Math.round(amount),
        noteType: noteType,
        noteDate: noteDate,
        invoiceNo: invoiceNo,
        noteOther: noteOther,
        taxOrId: taxOrId,
        phone: phone,
        payeeEmail: payeeEmail,
        address: address,
        bankBranch: bankBranch,
        accountName: accountName,
        accountNo: accountNo
      });
    }

    // 跨科目分攤模式：一次建立 2～4 筆系列簽付單並自動開啟「支出科目分攤表」
    if (isSplitCreate) {
      await handleSplitVoucherSubmit(creator, method, summary, payeesPayload);
      return;
    }

    // 檢查管理員／審核者手動指定／修改簽付號
    let customVoucherCode = '';
    const manualChk = document.getElementById('f_manualVoucherEnable');
    const manualInp = document.getElementById('f_customVoucherCode');
    if ((isReviewer() || isTrialUser()) && manualChk && manualChk.checked) {
      let rawCustom = String((manualInp && manualInp.value) || '').replace(/\s+/g, '').trim();
      if (/^\d{3}$/.test(rawCustom)) rawCustom = baseCode + rawCustom;
      if (!/^\d+-\d+-\d{10}$/.test(rawCustom)) {
        showToast('手動簽付號格式錯誤，請輸入 3 碼流水號（如 058）或完整 18 碼簽付號。', 'error');
        if (manualInp) manualInp.focus();
        return;
      }
      if (rawCustom.slice(0, 15) !== baseCode) {
        showToast('手動簽付號前 15 碼須與所選科目（' + baseCode + '）一致。', 'error');
        if (manualInp) manualInp.focus();
        return;
      }
      customVoucherCode = rawCustom;
    }

    // 檢核計畫總經費／計畫該科目匡列餘額（全組科目餘額不足則不阻擋）
    const totalPayeesAmt = payeesPayload.reduce(function (acc, p) { return acc + (Number(p.amount) || 0); }, 0);
    const budgetCheck = evaluateFormBudgetCheck(source, baseCode, totalPayeesAmt);
    const highlightOverBudgetBox = function () {
      const warnBox = document.getElementById('overBudgetWarningBox');
      if (!warnBox) return;
      warnBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      warnBox.classList.add('ring-2', 'ring-red-500');
      setTimeout(function () {
        warnBox.classList.remove('ring-2', 'ring-red-500');
      }, 2200);
    };
    if (budgetCheck.projectTotalBlocked) {
      showToast('本單總額 ($' + fmtMoney(totalPayeesAmt) + ') 超過計畫「' + budgetCheck.project.name + '」總經費目前可用餘額 ($' + fmtMoney(budgetCheck.availProjTotal) + ')，無法送出！', 'error');
      highlightOverBudgetBox();
      return;
    }
    if (budgetCheck.projectSubjBlocked) {
      showToast('本單總額 ($' + fmtMoney(totalPayeesAmt) + ') 超出計畫「' + budgetCheck.project.name + '」在科目 ' + budgetCheck.code3 + ' 之匡列餘額 ($' + fmtMoney(budgetCheck.availProjSubj) + ')，請先使用「計畫內勻用」補齊差額後再送出！', 'error');
      highlightOverBudgetBox();
      return;
    }

    if (state.isBusy) return;
    const submitBtn = document.getElementById('submitVoucherBtn');
    const submitTxt = document.getElementById('submitVoucherBtnText');
    const origBtnLabel = submitTxt.textContent;
    submitBtn.disabled = true;
    submitTxt.textContent = '⏳ 正在安全寫入試算表...';
    setActionOverlay(
      true,
      state.formMode === 'EDIT' ? '正在儲存修改內容...' : '正在寫入簽付資料並自動配號...',
      '正在同步寫入試算表並重新計算專案餘額，請稍候（請勿重複點擊或關閉視窗）。'
    );

    try {
      const action = state.formMode === 'EDIT' ? 'updateVoucher' : 'createVoucher';
      const reqPayload = {
        creator: creator,
        source: source,
        method: method,
        baseCode: baseCode,
        customVoucherCode: customVoucherCode,
        summary: summary,
        payees: payeesPayload,
        saveTempPayeeIndices: Array.from(cards).reduce(function (acc, c, i) {
          const chk = c.querySelector('.py-autosave-temp');
          if (chk && chk.checked) acc.push(i);
          return acc;
        }, []),
        originalVoucherCode: state.editingOriginalCode,
        sheetRow: state.editingFallbackRow
      };

      // 體驗帳號：全程於瀏覽器本機模擬新增／修改，絕不寫入試算表
      if (isTrialUser()) {
        if (!state.trialBaseline) captureTrialBaseline();
        const vt = state.voucherTypeMap[baseCode] || {};
        const pfx = vt.prefix || '';
        const fullPurpose = (pfx && summary.indexOf(pfx) !== 0) ? (pfx + summary) : summary;
        const totalAmt = payeesPayload.reduce(function (acc, p) { return acc + (Number(p.amount) || 0); }, 0);
        const todayStr = todayIso();
        const todayM = todayStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        const dispDate = todayM ? (Number(todayM[2]) + '/' + Number(todayM[3])) : todayStr;

        let targetCode = '';
        if (action === 'updateVoucher') {
          const idx = state.vouchers.findIndex(function (v) { return v.voucherCode === reqPayload.originalVoucherCode; });
          if (idx === -1) {
            showToast('找不到該筆簽付資料（可能已在模擬中刪除）', 'error');
            return;
          }
          if (state.vouchers[idx].isApproved) {
            showToast('此筆簽付單已完成審核鎖定為唯讀，不可修改！', 'error');
            return;
          }
          const origCode = state.vouchers[idx].voucherCode;
          if (customVoucherCode) {
            const dup = state.vouchers.find(function (v) { return v.voucherCode === customVoucherCode && v.voucherCode !== origCode; });
            if (dup) {
              showToast('指定的簽付號 ' + customVoucherCode + ' 已被使用，請改用其他號碼。', 'error');
              return;
            }
            const recMap = state.recoverUsedByCode3[baseCode.slice(-3)] || {};
            const tail3 = parseInt(customVoucherCode.slice(15), 10);
            if (recMap[tail3]) {
              showToast('指定的簽付號 ' + customVoucherCode + ' 已被支出收回（' + recMap[tail3] + '）佔用，請改用其他號碼。', 'error');
              return;
            }
            targetCode = customVoucherCode;
          } else {
            targetCode = (origCode && origCode.indexOf(baseCode) === 0)
              ? origCode
              : trialAllocateNextCode(baseCode, origCode);
          }

          const updatedV = Object.assign({}, state.vouchers[idx], {
            groupKey: targetCode,
            voucherCode: targetCode,
            baseCode: baseCode,
            code3: vt.short3 || baseCode.slice(-3),
            category: vt.category || '',
            prefix: pfx,
            summary: summary,
            fullPurpose: fullPurpose,
            source: source,
            method: method,
            creator: creator,
            totalAmount: totalAmt,
            payees: payeesPayload.map(function (p) { return Object.assign({ sheetRow: -1, serialNo: '' }, p); })
          });
          state.vouchers[idx] = updatedV;
        } else {
          if (customVoucherCode) {
            const dupNew = state.vouchers.find(function (v) { return v.voucherCode === customVoucherCode; });
            if (dupNew) {
              showToast('指定的簽付號 ' + customVoucherCode + ' 已被使用，請改用其他號碼。', 'error');
              return;
            }
            const recMapNew = state.recoverUsedByCode3[baseCode.slice(-3)] || {};
            const tail3New = parseInt(customVoucherCode.slice(15), 10);
            if (recMapNew[tail3New]) {
              showToast('指定的簽付號 ' + customVoucherCode + ' 已被支出收回（' + recMapNew[tail3New] + '）佔用，請改用其他號碼。', 'error');
              return;
            }
            targetCode = customVoucherCode;
          } else {
            targetCode = trialAllocateNextCode(baseCode, null);
          }
          const newV = {
            groupKey: targetCode,
            voucherCode: targetCode,
            baseCode: baseCode,
            code3: vt.short3 || baseCode.slice(-3),
            category: vt.category || '',
            prefix: pfx,
            summary: summary,
            fullPurpose: fullPurpose,
            source: source,
            method: method,
            creator: creator,
            createDate: todayStr,
            createDateDisplay: dispDate,
            sendDate: '',
            sendDateDisplay: '',
            sendDateRoc: '',
            isApproved: false,
            isProcuring: method === '請購中',
            month: '',
            totalAmount: totalAmt,
            purchaseDetails: null,
            sheetRows: [-1],
            payees: payeesPayload.map(function (p) { return Object.assign({ sheetRow: -1, serialNo: '' }, p); })
          };
          state.vouchers.unshift(newV);
        }

        if (reqPayload.saveTempPayeeIndices.length > 0) {
          reqPayload.saveTempPayeeIndices.forEach(function (i) {
            const p = payeesPayload[i];
            if (!p) return;
            const localItem = Object.assign({ id: 'tp_sim_' + Date.now() + '_' + i, updatedAt: todayStr + ' (模擬)' }, p);
            state.tempPayees = state.tempPayees.filter(function (ex) {
              return !(ex.payeeName === localItem.payeeName && ex.accountNo === localItem.accountNo && ex.hasProfile === localItem.hasProfile);
            });
            state.tempPayees.unshift(localItem);
          });
          updateTempPayeeBadge();
        }

        trialRecomputeClientState();
        showToast('🧪 [體驗模式] 已模擬' + (action === 'updateVoucher' ? '修改' : '新增') + '簽付單（' + targetCode + '），僅於目前畫面試算，未寫入試算表！', 'success');
        resetFormToCreate({ creator: creator, source: source, method: method });
        const createdVoucher = state.vouchers.find(function (v) { return v.voucherCode === targetCode; });
        if (createdVoucher) openDetailModal(createdVoucher, true);
        return;
      }

      const res = await callGasApi(action, reqPayload);
      if (!res || !res.success) {
        showToast((res && res.error) || '儲存失敗', 'error');
        return;
      }

      if (res.data) applyInitialData(res.data);
      showToast(res.message || '儲存成功！', 'success');

      const savedCode = res.voucherCode;
      resetFormToCreate({ creator: creator, source: source, method: method });

      // 儲存成功後可直接開啟該筆動支單預覽／列印對話框
      if (savedCode) {
        const createdVoucher = state.vouchers.find(function (v) { return v.voucherCode === savedCode; });
        if (createdVoucher) {
          openDetailModal(createdVoucher, true);
        }
      }
    } catch (err) {
      showToast('連線錯誤：' + err.message, 'error');
    } finally {
      submitBtn.disabled = false;
      submitTxt.textContent = origBtnLabel;
      setActionOverlay(false);
    }
  }

  // =========================================================================
  // --- 分頁 3：🔍 簽付紀錄查詢、檢視、修改（僅待審核）、複製、刪除（僅待審核） ---
  // =========================================================================

  function populateFilterDropdowns() {
    const cSel = document.getElementById('recFilterCreator');
    const sSel = document.getElementById('recFilterSource');
    const mSel = document.getElementById('recFilterMethod');
    const prevC = cSel.value, prevS = sSel.value, prevM = mSel.value;

    const creators = {}, sources = {}, methods = {};
    state.staffList.forEach(function (st) { if (st.name) creators[st.name] = true; });
    state.vouchers.forEach(function (v) {
      if (v.creator) creators[v.creator] = true;
      if (v.source) sources[v.source] = true;
      if (v.method) methods[v.method] = true;
    });

    cSel.innerHTML = '<option value="">全部同仁</option>' +
      Object.keys(creators).sort().map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('');
    sSel.innerHTML = '<option value="">全部經費來源</option>' +
      Object.keys(sources).sort().map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + '</option>'; }).join('');
    mSel.innerHTML = '<option value="">全部動支方式</option>' +
      Object.keys(methods).sort().map(function (m) { return '<option value="' + esc(m) + '">' + esc(m) + '</option>'; }).join('');

    cSel.value = prevC;
    sSel.value = prevS;
    mSel.value = prevM;
  }

  function getFilteredVouchers() {
    const st = document.getElementById('recFilterStatus').value;
    const cr = document.getElementById('recFilterCreator').value;
    const sr = document.getElementById('recFilterSource').value;
    const mt = document.getElementById('recFilterMethod').value;
    const kw = normText(document.getElementById('recFilterKeyword').value);

    return state.vouchers.filter(function (v) {
      if (st === 'PENDING' && (v.isApproved || v.isBlankSlot)) return false;
      if (st === 'PROCURING' && (v.isApproved || v.isBlankSlot || v.method !== '請購中')) return false;
      if (st === 'APPROVED' && (!v.isApproved || v.isBlankSlot)) return false;
      if (st === 'BLANK' && !v.isBlankSlot) return false;
      if (cr && v.creator !== cr) return false;
      if (sr && v.source !== sr) return false;
      if (mt && v.method !== mt) return false;
      if (kw) {
        const payeesStr = (v.payees || []).map(function (p) { return p.payeeName + ' ' + p.hasProfile + ' ' + p.bankBranch; }).join(' ');
        const hay = normText(v.voucherCode + ' ' + v.summary + ' ' + v.fullPurpose + ' ' + v.source + ' ' + v.creator + ' ' + payeesStr);
        if (hay.indexOf(kw) === -1) return false;
      }
      return true;
    });
  }

  function renderRecordsTable() {
    const filtered = getFilteredVouchers();
    let totalRows = 0, totalAmt = 0;
    filtered.forEach(function (v) {
      totalRows += (v.payees ? v.payees.length : 1);
      totalAmt += (v.totalAmount || 0);
    });

    document.getElementById('recSummaryCount').textContent = fmtMoney(filtered.length);
    document.getElementById('recSummaryRowCount').textContent = fmtMoney(totalRows);
    document.getElementById('recSummaryAmount').textContent = 'NT$ ' + fmtMoney(totalAmt);

    const totalPages = Math.max(1, Math.ceil(filtered.length / state.recordsPageSize));
    if (state.recordsPage > totalPages) state.recordsPage = totalPages;
    const startIdx = (state.recordsPage - 1) * state.recordsPageSize;
    const pageItems = filtered.slice(startIdx, startIdx + state.recordsPageSize);

    const tbody = document.getElementById('recordsTbody');
    if (pageItems.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="py-12 text-center text-slate-400"><div class="text-2xl mb-1.5">🔍</div><div class="text-sm font-medium">找不到符合篩選條件的簽付紀錄</div></td></tr>';
    } else {
      tbody.innerHTML = pageItems.map(function (v) {
        const isBlank = Boolean(v.isBlankSlot);
        const isProc = !v.isApproved && !isBlank && v.method === '請購中';
        const statusHtml = isBlank
          ? '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-dashed border-slate-400">⬜ 空號待用</span>' +
            '<div class="text-[11px] text-slate-400 mt-0.5">保留列・優先複用</div>'
          : (v.isApproved
            ? '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-200 text-slate-700">🔒 已審核唯讀</span>' +
              '<div class="text-[11px] text-emerald-700 mt-0.5">送出：' + esc(v.sendDateDisplay || v.sendDate) + '</div>'
            : (isProc
              ? '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-violet-100 text-violet-800 border border-violet-200">🛒 請購中（已預扣）</span>' +
                '<div class="text-[11px] text-slate-400 mt-0.5">建檔：' + esc(v.createDateDisplay || v.createDate || '-') + '</div>'
              : '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">⏳ 待審核</span>' +
                '<div class="text-[11px] text-slate-400 mt-0.5">建檔：' + esc(v.createDateDisplay || v.createDate || '-') + '</div>'));

        const multiBadge = v.payees.length > 1
          ? '<span class="ml-1 px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[11px] font-bold">👥 ' + v.payees.length + '人</span>'
          : '';
        const payeeHtml = isBlank
          ? '<span class="text-slate-400 italic">（空號待用）</span>'
          : esc(v.payees.map(function (p) { return p.payeeName || '(未填)'; }).slice(0, 2).join('、') +
            (v.payees.length > 2 ? ' 等' + v.payees.length + '人' : ''));

        // 空號待用不開放刪除/一般修改（自動給號或反向回填將自動複用）；待審核單可修改／刪除；已審核單對「管理員／審核者」或該科目「計畫預控」開放【更正】
        let editDeleteBtns = '';
        if (isBlank) {
          editDeleteBtns = '<span class="text-[11px] text-slate-400">待自動複用</span>';
        } else if (!v.isApproved) {
          editDeleteBtns =
            '<button type="button" class="rec-edit-btn px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold" data-key="' + esc(v.groupKey) + '">✏️ 修改</button>' +
            '<button type="button" class="rec-del-btn px-2 py-1 rounded bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-semibold" data-key="' + esc(v.groupKey) + '">🗑️ 刪除</button>';
        } else if (canEditVoucher(v)) {
          editDeleteBtns =
            '<button type="button" class="rec-edit-btn px-2 py-1 rounded bg-orange-50 hover:bg-orange-100 text-orange-900 border border-orange-300 text-xs font-semibold" data-key="' + esc(v.groupKey) + '" title="更正已審核簽付單（保留原送出動支單日期）">🔧 更正</button>';
        }

        return (
          '<tr class="hover:bg-slate-50 transition">' +
            '<td class="py-3 px-3 align-top whitespace-nowrap">' + statusHtml + '</td>' +
            '<td class="py-3 px-3 align-top whitespace-nowrap">' +
              '<div class="font-mono font-bold text-blue-800 text-xs sm:text-sm">' + esc(v.voucherCode || '(無簽證號)') + '</div>' +
              '<div class="text-[11px] text-slate-500 mt-0.5">方式：' + esc(v.method || '-') + '</div>' +
            '</td>' +
            '<td class="py-3 px-3 align-top max-w-xs">' +
              (v.source ? '<div class="text-xs font-semibold text-indigo-700 mb-0.5">📁 ' + esc(v.source) + '</div>' : '') +
              '<div class="text-slate-800 text-xs sm:text-sm line-clamp-2">' + esc(v.summary || '-') + '</div>' +
            '</td>' +
            '<td class="py-3 px-3 align-top text-xs sm:text-sm text-slate-700">' + payeeHtml + multiBadge + '</td>' +
            '<td class="py-3 px-3 align-top text-right font-mono font-bold text-slate-900 whitespace-nowrap">$' + fmtMoney(v.totalAmount) + '</td>' +
            '<td class="py-3 px-3 align-top text-xs text-slate-600 whitespace-nowrap">' +
              '<div>' + esc(v.creator || '-') + '</div>' +
              (v.lastModified ? '<div class="text-[10px] text-slate-400 mt-0.5" title="最後修改紀錄">修：' + esc(v.lastModified) + '</div>' : '') +
            '</td>' +
            '<td class="py-3 px-3 align-top text-center whitespace-nowrap">' +
              '<div class="inline-flex flex-wrap justify-center gap-1">' +
                '<button type="button" class="rec-view-btn px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold" data-key="' + esc(v.groupKey) + '">👁️ 檢視</button>' +
                '<button type="button" class="rec-print-btn px-2 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-semibold" data-key="' + esc(v.groupKey) + '">🖨️ 動支單</button>' +
                '<button type="button" class="rec-clone-btn px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold" data-key="' + esc(v.groupKey) + '" title="以此筆資料為範本建立新簽付單">📋 複製</button>' +
                editDeleteBtns +
              '</div>' +
            '</td>' +
          '</tr>'
        );
      }).join('');
    }

    // 分頁器
    const pag = document.getElementById('recordsPagination');
    pag.innerHTML =
      '<span>第 ' + state.recordsPage + ' / ' + totalPages + ' 頁（每頁 ' + state.recordsPageSize + ' 張動支單）</span>' +
      '<div class="flex gap-1.5">' +
        '<button type="button" id="recPrevPageBtn" class="px-3 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40" ' + (state.recordsPage <= 1 ? 'disabled' : '') + '>上一頁</button>' +
        '<button type="button" id="recNextPageBtn" class="px-3 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40" ' + (state.recordsPage >= totalPages ? 'disabled' : '') + '>下一頁</button>' +
      '</div>';

    document.getElementById('recPrevPageBtn').onclick = function () {
      if (state.recordsPage > 1) { state.recordsPage--; renderRecordsTable(); }
    };
    document.getElementById('recNextPageBtn').onclick = function () {
      if (state.recordsPage < totalPages) { state.recordsPage++; renderRecordsTable(); }
    };
  }

  async function handleDeleteVoucher(voucher) {
    if (!voucher || state.isBusy) return;
    if (voucher.isApproved) {
      showToast('已審核鎖定之簽付單不可刪除！', 'error');
      return;
    }
    const trialPrefix = isTrialUser() ? '🧪 [體驗模式] 僅從目前瀏覽器畫面移除，不會異動真實試算表：\n\n' : '';
    const msg = trialPrefix + '確定要刪除待審核簽付單「' + (voucher.voucherCode || '') + '」（摘要：' + voucher.summary + '，總額 $' + fmtMoney(voucher.totalAmount) + '）嗎？\n此動作會' + (isTrialUser() ? '從模擬清單移除該筆資料。' : '從試算表移除該筆待審核列。');
    if (!confirm(msg)) return;

    if (isTrialUser()) {
      if (!state.trialBaseline) captureTrialBaseline();
      state.vouchers = state.vouchers.filter(function (v) { return v.groupKey !== voucher.groupKey; });
      trialRecomputeClientState();
      showToast('🧪 [體驗模式] 已模擬刪除簽付單（' + (voucher.voucherCode || '') + '），未異動真實試算表。', 'success');
      closeModal('detailModal');
      return;
    }

    const modalDelBtn = document.getElementById('modalDeleteBtn');
    if (modalDelBtn) {
      modalDelBtn.disabled = true;
      modalDelBtn.textContent = '⏳ 刪除中...';
    }
    setActionOverlay(
      true,
      '正在刪除簽付單：' + (voucher.voucherCode || ''),
      '正在從 Google 試算表移除資料並重算專案餘額（約需 3～6 秒），請勿重複點擊或關閉視窗。'
    );
    try {
      const res = await callGasApi('deleteVoucher', {
        voucherCode: voucher.voucherCode,
        sheetRow: (voucher.sheetRows && voucher.sheetRows[0]) || 0
      });
      if (!res || !res.success) {
        showToast((res && res.error) || '刪除失敗', 'error');
        return;
      }
      if (res.data) applyInitialData(res.data);
      showToast(res.message || '已刪除簽付單', 'success');
      closeModal('detailModal');
    } catch (err) {
      showToast('刪除連線失敗：' + err.message, 'error');
    } finally {
      if (modalDelBtn) {
        modalDelBtn.disabled = false;
        modalDelBtn.textContent = '🗑️ 刪除';
      }
      setActionOverlay(false);
    }
  }

  function cloneVoucherToForm(voucher) {
    if (!voucher) return;
    resetFormToCreate({
      creator: state.user ? state.user.username : voucher.creator,
      source: voucher.source,
      method: voucher.method,
      baseCode: voucher.baseCode || voucher.code3,
      summary: voucher.summary,
      payees: voucher.payees
    });
    closeModal('detailModal');
    switchTab('form');
    showToast('已將資料帶入新增表單（建立者預設為您本人，送出後將配發新流水號）', 'info');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // =========================================================================
  // --- 分頁 4：✅ 審核作業專區（僅審核者／管理員可押送出動支單日期） ---
  // =========================================================================

  function updateApproveDatePreview() {
    const inp = document.getElementById('approveSendDateInput');
    if (!inp.value) inp.value = todayIso();
    const m = inp.value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const prev = document.getElementById('approveRocPreview');
    if (m && prev) {
      prev.textContent = '動支單日期：' + isoToRoc(inp.value) + '（計入 ' + Number(m[2]) + ' 月實支）';
    }
  }

  function renderApprovalTable() {
    updateApproveDatePreview();
    const pendingList = state.vouchers.filter(function (v) { return !v.isApproved && !v.isBlankSlot; });
    const tbody = document.getElementById('approvalTbody');
    const canApprove = isReviewer() || isTrialUser();

    // 清除不存在的選取項目
    const validKeys = {};
    pendingList.forEach(function (v) { validKeys[v.groupKey] = true; });
    Object.keys(state.selectedPendingSet).forEach(function (k) {
      if (!validKeys[k]) delete state.selectedPendingSet[k];
    });

    const updateSelCount = function () {
      const cnt = Object.keys(state.selectedPendingSet).filter(function (k) { return state.selectedPendingSet[k]; }).length;
      document.getElementById('selectedApproveCount').textContent = cnt;
      document.getElementById('batchApproveBtn').disabled = !canApprove || cnt === 0;
      const selAll = document.getElementById('selectAllPendingCheckbox');
      if (selAll) {
        selAll.checked = pendingList.length > 0 && cnt === pendingList.length;
      }
    };

    if (pendingList.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="py-12 text-center text-emerald-700"><div class="text-2xl mb-1.5">🎉</div><div class="text-sm font-semibold">目前沒有任何待審核的簽付單，所有案件皆已完成審核！</div></td></tr>';
      updateSelCount();
      return;
    }

    tbody.innerHTML = pendingList.map(function (v) {
      const checked = Boolean(state.selectedPendingSet[v.groupKey]);
      const isProc = !v.isApproved && v.method === '請購中';
      const payeeLines = v.payees.map(function (p) {
        return '<div class="text-xs"><span class="font-medium text-slate-800">' + esc(p.payeeName) + '</span> <span class="font-mono text-slate-500">($' + fmtMoney(p.amount) + ')</span></div>';
      }).join('');

      return (
        '<tr class="hover:bg-emerald-50/30 transition">' +
          '<td class="py-3 px-3 text-center align-top">' +
            '<input type="checkbox" class="pending-row-cb w-4 h-4 rounded border-slate-300 text-emerald-600" data-key="' + esc(v.groupKey) + '" ' + (checked ? 'checked' : '') + ' ' + (!canApprove ? 'disabled' : '') + ' />' +
          '</td>' +
          '<td class="py-3 px-3 align-top whitespace-nowrap">' +
            '<div class="font-semibold text-slate-800">' + esc(v.creator || '-') + '</div>' +
            '<div class="text-xs text-slate-500">建檔：' + esc(v.createDateDisplay || v.createDate || '-') + '</div>' +
          '</td>' +
          '<td class="py-3 px-3 align-top whitespace-nowrap">' +
            '<div class="font-mono font-bold text-blue-800">' + esc(v.voucherCode) + '</div>' +
            (isProc
              ? '<span class="px-2 py-0.5 rounded bg-violet-100 text-violet-800 text-xs font-semibold">🛒 請購中（已預扣）</span>'
              : '<span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-xs">' + esc(v.method || '-') + '</span>') +
          '</td>' +
          '<td class="py-3 px-3 align-top max-w-sm">' +
            (v.source ? '<div class="text-xs font-semibold text-indigo-700">📁 ' + esc(v.source) + '</div>' : '') +
            '<div class="text-slate-800 text-xs sm:text-sm">' + esc(v.summary) + '</div>' +
          '</td>' +
          '<td class="py-3 px-3 align-top space-y-0.5">' + payeeLines + '</td>' +
          '<td class="py-3 px-3 align-top text-right font-mono font-bold text-base text-slate-900 whitespace-nowrap">$' + fmtMoney(v.totalAmount) + '</td>' +
          '<td class="py-3 px-3 align-top text-center whitespace-nowrap">' +
            '<div class="inline-flex flex-wrap justify-center gap-1">' +
              '<button type="button" class="rec-view-btn px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold" data-key="' + esc(v.groupKey) + '">檢視</button>' +
              (canApprove
                ? '<button type="button" class="single-approve-btn px-2.5 py-1 rounded ' + (isProc ? 'bg-violet-600 hover:bg-violet-700' : 'bg-emerald-600 hover:bg-emerald-700') + ' text-white text-xs font-bold shadow-sm" data-key="' + esc(v.groupKey) + '">' + (isProc ? '✅ 核銷轉「請購」押日' : '✅ 核准押日') + '</button>'
                : '') +
            '</div>' +
          '</td>' +
        '</tr>'
      );
    }).join('');

    tbody.querySelectorAll('.pending-row-cb').forEach(function (cb) {
      cb.onchange = function () {
        const k = cb.getAttribute('data-key');
        if (cb.checked) state.selectedPendingSet[k] = true;
        else delete state.selectedPendingSet[k];
        updateSelCount();
      };
    });

    updateSelCount();
  }

  async function executeApproveVouchers(groupKeys, overrideSendDate) {
    if (!isReviewer() && !isTrialUser()) {
      showToast('僅審核者或管理員可執行核准押日！', 'error');
      return false;
    }
    const sendDate = overrideSendDate || document.getElementById('approveSendDateInput').value;
    if (!sendDate) {
      showToast('請先選擇「送出動支單日期」。', 'error');
      return false;
    }
    if (!groupKeys || groupKeys.length === 0) return false;

    const trialMode = isTrialUser();
    const procCount = state.vouchers.filter(function (v) {
      return !v.isApproved && v.method === '請購中' && (groupKeys.indexOf(v.groupKey) !== -1 || (v.voucherCode && groupKeys.indexOf(v.voucherCode) !== -1));
    }).length;
    const confirmMsg =
      (trialMode ? '🧪 [體驗模式] 此操作僅於目前瀏覽器模擬鎖定與月實支試算，絕不會寫入試算表。\n\n' : '') +
      '確定要核准這 ' + groupKeys.length + ' 張簽付單，並押上送出動支單日期「' + sendDate + '（' + isoToRoc(sendDate) + '）」嗎？\n' +
      (procCount > 0 ? ('🛒 其中 ' + procCount + ' 張「請購中」將自動轉為正式「請購」（已預扣額度不重複扣除）。\n') : '') + '\n' +
      '⚠️ 核准後案件將正式鎖定為唯讀（僅可搜尋檢視，不可再修改或刪除），並立即計入經費統計表當月實支。';
    if (!confirm(confirmMsg)) return false;

    if (trialMode) {
      if (!state.trialBaseline) captureTrialBaseline();
      const targetSet = {};
      groupKeys.forEach(function (k) { targetSet[k] = true; });
      const dm = sendDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const sendDisp = dm ? (Number(dm[2]) + '/' + Number(dm[3])) : sendDate;
      const sendMonth = dm ? String(Number(dm[2])) : '';
      const sendRoc = isoToRoc(sendDate);
      let hit = 0, conv = 0;
      state.vouchers.forEach(function (v) {
        if (!v.isApproved && (targetSet[v.groupKey] || (v.voucherCode && targetSet[v.voucherCode]))) {
          v.isApproved = true;
          if (v.method === '請購中') {
            v.method = '請購';
            v.isProcuring = false;
            conv++;
          }
          v.sendDate = sendDate;
          v.sendDateDisplay = sendDisp;
          v.sendDateRoc = sendRoc;
          v.month = sendMonth;
          hit++;
        }
      });
      state.selectedPendingSet = {};
      trialRecomputeClientState();
      showToast('🧪 [體驗模式] 已模擬核准 ' + hit + ' 張動支單' + (conv > 0 ? '（' + conv + ' 張「請購中」已轉「請購」）' : '') + '並鎖定為唯讀！', 'success');
      return true;
    }

    if (state.isBusy) return false;
    setActionOverlay(
      true,
      '正在核准並押上送出動支單日期...',
      '正在寫入「' + sendDate + '」並鎖定 ' + groupKeys.length + ' 張案件為唯讀，請稍候。'
    );
    try {
      const res = await callGasApi('approveVouchers', {
        voucherCodes: groupKeys,
        sendDate: sendDate
      });
      if (!res || !res.success) {
        showToast((res && res.error) || '審核失敗', 'error');
        return false;
      }
      state.selectedPendingSet = {};
      if (res.data) applyInitialData(res.data);
      showToast(res.message || '核准完成！', 'success');
      return true;
    } catch (err) {
      showToast('審核連線失敗：' + err.message, 'error');
      return false;
    } finally {
      setActionOverlay(false);
    }
  }

  // =========================================================================
  // --- Modal A：簽付單完整詳情檢視 & Modal B：A4 動支單列印預覽與試算表同步 ---
  // =========================================================================

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  }

  function openDetailModal(voucher, isJustSaved) {
    if (!voucher) return;
    document.getElementById('detailModalTitle').textContent =
      (isJustSaved ? '✅ 儲存成功｜' : '') + '簽證號：' + (voucher.voucherCode || '(無)');
    const isProcModal = !voucher.isApproved && voucher.method === '請購中';
    document.getElementById('detailModalSubtitle').textContent =
      (voucher.isApproved
        ? '🔒 已審核鎖定（送出日期：' + (voucher.sendDateDisplay || voucher.sendDate) + '）'
        : (isProcModal ? '🛒 請購中（已先預扣目前餘額，待核銷轉正式「請購」）' : '⏳ 待審核（尚未押送出動支單日期）')) +
      ' · 建立者：' + (voucher.creator || '-');

    const payeeCardsHtml = (voucher.payees || []).map(function (p, i) {
      return (
        '<div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">' +
          '<div class="flex justify-between items-center border-b border-slate-200 pb-1.5">' +
            '<span class="font-bold text-slate-800">受款人 #' + (i + 1) + '：' + esc(p.payeeName) + '</span>' +
            '<span class="font-mono font-bold text-blue-700 text-base">NT$ ' + fmtMoney(p.amount) + '</span>' +
          '</div>' +
          '<div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600">' +
            '<div>是否有建檔：<strong class="text-slate-800">' + esc(p.hasProfile || '-') + '</strong></div>' +
            '<div>附記事項：<strong class="text-indigo-700">' + esc(formatNoteSummary(p)) + '</strong></div>' +
            '<div>統編／身分證：<span class="font-mono">' + esc(p.taxOrId || '-') + '</span></div>' +
            '<div>銀行(分行)：<span>' + esc(p.bankBranch || '-') + '</span></div>' +
            '<div>帳號戶名 / 帳號：<span>' + esc(p.accountName || '-') + ' / <strong class="font-mono">' + esc(p.accountNo || '-') + '</strong></span></div>' +
            '<div>聯絡電話 / Email：<span>' + esc(p.phone || '-') + (p.payeeEmail ? ' / ' + esc(p.payeeEmail) : '') + '</span></div>' +
            '<div>地址：<span>' + esc(p.address || '-') + '</span></div>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    const quickApproveBarHtml = (!voucher.isApproved && (isReviewer() || isTrialUser()))
      ? '<div class="p-3.5 rounded-xl ' + (isProcModal ? 'bg-violet-50 border-violet-300' : 'bg-emerald-50 border-emerald-300') + ' border flex flex-wrap items-center justify-between gap-3">' +
          '<div class="text-xs sm:text-sm ' + (isProcModal ? 'text-violet-950' : 'text-emerald-950') + ' font-semibold">' +
            '<span>' + (isProcModal ? '🛒 請購核銷完成' : (isTrialUser() ? '🧪 體驗模式：可測試核准押日' : '✅ 管理員／審核者快速核准')) + '</span>' +
            '<div class="text-[11px] font-normal ' + (isProcModal ? 'text-violet-800' : 'text-emerald-800') + ' mt-0.5">' + (isProcModal ? '核准後自動將「請購中」轉為正式「請購」、押送出日並鎖定唯讀' : '押上「送出動支單日期」後將計入當月實支並鎖定為唯讀') + '</div>' +
          '</div>' +
          '<div class="flex flex-wrap items-center gap-2">' +
            '<div class="flex flex-col items-end">' +
              '<input type="date" id="modalQuickApproveDate" class="form-input !py-1.5 text-xs sm:text-sm bg-white" value="' + esc(todayIso()) + '" />' +
              '<span id="modalQuickApproveRoc" class="text-[10.5px] ' + (isProcModal ? 'text-violet-700' : 'text-emerald-700') + ' font-medium mt-0.5">' + esc(isoToRoc(todayIso())) + '</span>' +
            '</div>' +
            '<button type="button" id="modalQuickApproveBtn" class="px-4 py-2 rounded-lg ' + (isProcModal ? 'bg-violet-600 hover:bg-violet-700' : 'bg-emerald-600 hover:bg-emerald-700') + ' text-white text-xs sm:text-sm font-bold shadow-sm whitespace-nowrap">' + (isProcModal ? '✅ 核銷轉「請購」押日' : '✅ 核准押日') + '</button>' +
          '</div>' +
        '</div>'
      : '';

    document.getElementById('detailModalBody').innerHTML =
      quickApproveBarHtml +
      '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-blue-50/50 p-4 rounded-xl border border-blue-100 text-xs sm:text-sm">' +
        '<div><span class="text-slate-500">經費來源：</span><strong class="text-slate-800">' + esc(voucher.source || '(未指定專案)') + '</strong></div>' +
        '<div><span class="text-slate-500">動支方式：</span><strong class="text-slate-800">' + esc(voucher.method || '-') + '</strong></div>' +
        '<div><span class="text-slate-500">建檔日期：</span><span>' + esc(voucher.createDateDisplay || voucher.createDate || '-') + '</span></div>' +
        '<div><span class="text-slate-500">送出動支單日期：</span><strong class="' + (voucher.isApproved ? 'text-emerald-700' : 'text-amber-600') + '">' + esc(voucher.isApproved ? (voucher.sendDateRoc || voucher.sendDateDisplay) : '待審核') + '</strong></div>' +
        '<div class="sm:col-span-2"><span class="text-slate-500">用途別：</span><span>' + esc(voucher.category || '-') + '</span></div>' +
        '<div class="sm:col-span-2"><span class="text-slate-500">摘要(H欄)：</span><strong class="text-slate-800">' + esc(voucher.summary || '-') + '</strong></div>' +
        '<div class="sm:col-span-2"><span class="text-slate-500">動支單完整用途說明(N5)：</span><strong class="text-blue-800">' + esc(voucher.fullPurpose || '-') + '</strong></div>' +
        (voucher.lastModified ? '<div class="sm:col-span-2"><span class="text-slate-500">最後修改／核准紀錄 (AJ欄)：</span><span class="text-slate-700">' + esc(voucher.lastModified) + '</span></div>' : '') +
        '<div class="sm:col-span-2 pt-2 border-t border-blue-200 flex justify-between items-center">' +
          '<span class="font-semibold text-slate-700">簽證號總額（共 ' + voucher.payees.length + ' 位受款人）</span>' +
          '<span class="text-xl font-mono font-bold text-blue-800">NT$ ' + fmtMoney(voucher.totalAmount) + '</span>' +
        '</div>' +
      '</div>' +
      '<div class="space-y-2.5">' +
        '<div class="font-bold text-slate-700 text-xs uppercase tracking-wider">受款人明細清單</div>' +
        payeeCardsHtml +
      '</div>';

    const footer = document.getElementById('detailModalFooter');
    const leftBtns = voucher.isApproved
      ? (canEditVoucher(voucher)
          ? '<div class="flex items-center gap-2">' +
              '<button type="button" id="modalEditBtn" class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold">🔧 更正此單</button>' +
              '<span class="text-[11px] text-slate-400 hidden sm:inline">保留原送出日</span>' +
            '</div>'
          : '<span class="text-xs text-slate-500 font-medium">🔒 已審核鎖定，僅供檢視與列印</span>')
      : '<div class="flex gap-2">' +
          '<button type="button" id="modalEditBtn" class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold">✏️ 修改此單</button>' +
          '<button type="button" id="modalDeleteBtn" class="px-3 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold">🗑️ 刪除</button>' +
        '</div>';

    footer.innerHTML =
      leftBtns +
      '<div class="flex items-center gap-2">' +
        '<div class="ui-menu-wrap">' +
          '<button type="button" id="detailMoreMenuBtn" class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold">⋯ 更多作業 ▾</button>' +
          '<div id="detailMoreMenu" class="ui-menu-panel menu-up hidden">' +
            '<button type="button" id="modalAdvanceLoanBtn" class="ui-menu-item">📄 預借款項申請單</button>' +
            '<button type="button" id="modalTaxFormBtn" class="ui-menu-item">🧾 填報列扣所得</button>' +
            '<button type="button" id="modalCloneBtn" class="ui-menu-item">📋 複製為新單</button>' +
          '</div>' +
        '</div>' +
        '<button type="button" id="modalPrintBtn" class="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm">🖨️ 動支單預覽 / 列印</button>' +
      '</div>';

    const detailMoreBtn = document.getElementById('detailMoreMenuBtn');
    const detailMorePanel = document.getElementById('detailMoreMenu');
    if (detailMoreBtn && detailMorePanel) {
      detailMoreBtn.onclick = function (ev) {
        ev.stopPropagation();
        const willOpen = detailMorePanel.classList.contains('hidden');
        document.querySelectorAll('.ui-menu-panel').forEach(function (p) { p.classList.add('hidden'); });
        if (willOpen) detailMorePanel.classList.remove('hidden');
      };
    }

    const modalAdvanceLoanBtnEl = document.getElementById('modalAdvanceLoanBtn');
    if (modalAdvanceLoanBtnEl) {
      modalAdvanceLoanBtnEl.onclick = function () {
        closeModal('detailModal');
        openAdvanceLoanModal(voucher);
      };
    }

    const modalTaxFormBtnEl = document.getElementById('modalTaxFormBtn');
    if (modalTaxFormBtnEl) {
      modalTaxFormBtnEl.onclick = function () {
        closeModal('detailModal');
        openTaxWithholdingModal(voucher);
      };
    }

    const modalEditBtnEl = document.getElementById('modalEditBtn');
    if (modalEditBtnEl) {
      modalEditBtnEl.onclick = function () {
        closeModal('detailModal');
        loadVoucherIntoEditForm(voucher);
      };
    }
    if (!voucher.isApproved) {
      document.getElementById('modalDeleteBtn').onclick = function () {
        handleDeleteVoucher(voucher);
      };
      const qaDateEl = document.getElementById('modalQuickApproveDate');
      const qaRocEl = document.getElementById('modalQuickApproveRoc');
      const qaBtnEl = document.getElementById('modalQuickApproveBtn');
      if (qaDateEl && qaRocEl) {
        qaDateEl.onchange = function () {
          qaRocEl.textContent = qaDateEl.value ? isoToRoc(qaDateEl.value) : '';
        };
      }
      if (qaBtnEl && qaDateEl) {
        qaBtnEl.onclick = async function () {
          const sendDate = qaDateEl.value;
          if (!sendDate) {
            showToast('請先選擇「送出動支單日期」。', 'error');
            return;
          }
          const key = voucher.voucherCode || voucher.groupKey;
          const approvedOk = await executeApproveVouchers([key], sendDate);
          if (approvedOk) {
            const latest = state.vouchers.find(function (v) { return v.groupKey === voucher.groupKey || (voucher.voucherCode && v.voucherCode === voucher.voucherCode); });
            if (latest) openDetailModal(latest, false);
          }
        };
      }
    }
    document.getElementById('modalCloneBtn').onclick = function () {
      cloneVoucherToForm(voucher);
    };
    document.getElementById('modalPrintBtn').onclick = function () {
      closeModal('detailModal');
      openPrintModal(voucher);
    };

    openModal('detailModal');
  }

  function switchPrintModalTab(mode) {
    const isEditor = mode === 'editor';
    const previewBtn = document.getElementById('printTabPreviewBtn');
    const editorBtn = document.getElementById('printTabEditorBtn');
    const editorPanel = document.getElementById('purchaseEditorPanel');
    const previewArea = document.getElementById('printAreaContainer');

    if (isEditor) {
      editorPanel.classList.remove('hidden');
      previewArea.classList.add('hidden');
      editorBtn.className = 'px-3 py-1.5 rounded-md text-xs font-bold bg-blue-600 text-white';
      previewBtn.className = 'px-3 py-1.5 rounded-md text-xs font-bold text-slate-700 hover:bg-slate-100';
    } else {
      editorPanel.classList.add('hidden');
      previewArea.classList.remove('hidden');
      previewBtn.className = 'px-3 py-1.5 rounded-md text-xs font-bold bg-blue-600 text-white';
      editorBtn.className = 'px-3 py-1.5 rounded-md text-xs font-bold text-slate-700 hover:bg-slate-100';
    }
  }

  function applyQuickPurchaseItem(itemName) {
    const v = state.currentPrintVoucher;
    if (!v) return;
    const items = state.currentPrintDetails.items;
    const newItem = {
      name: itemName,
      spec: '',
      qty: '1',
      unit: '式',
      unitPrice: String(v.totalAmount || ''),
      totalPrice: String(v.totalAmount || ''),
      note: ''
    };
    const quickNames = ['', v.summary || '', '詳如單據明細', '詳如附件明細'];
    if (items.length === 0 || (items.length === 1 && quickNames.indexOf(items[0].name) !== -1)) {
      state.currentPrintDetails.items = [newItem];
    } else {
      items.push(newItem);
    }
    renderPurchaseItemsEditor();
    renderPrintPaper();
  }

  function renderPurchaseItemsEditor() {
    const v = state.currentPrintVoucher;
    const pd = state.currentPrintDetails;
    const items = pd.items || [];
    const tbody = document.getElementById('purchaseItemsEditorTbody');

    if (items.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" class="py-8 text-center text-slate-400 text-sm">尚未鍵入採購品名明細，請點右上角「＋ 新增品項列」或上方快捷帶入「以摘要帶入 / 詳如單據明細 / 詳如附件明細」</td></tr>';
    } else {
      tbody.innerHTML = items.map(function (it, idx) {
        return '<tr data-idx="' + idx + '">' +
          '<td class="py-2 px-2 text-center font-mono text-slate-500 font-semibold">' + (idx + 1) + '</td>' +
          '<td class="py-2 px-1.5"><input type="text" class="pd-item-field form-input !py-2 !px-2.5 text-sm" data-field="name" value="' + esc(it.name) + '" placeholder="採購品名" /></td>' +
          '<td class="py-2 px-1.5"><input type="text" class="pd-item-field form-input !py-2 !px-2.5 text-sm" data-field="spec" value="' + esc(it.spec) + '" placeholder="規格(樣式)" /></td>' +
          '<td class="py-2 px-1.5"><input type="text" class="pd-item-field form-input !py-2 !px-2 text-sm text-right font-mono" data-field="qty" value="' + esc(it.qty) + '" placeholder="數量" /></td>' +
          '<td class="py-2 px-1.5"><input type="text" class="pd-item-field form-input !py-2 !px-2 text-sm text-center" data-field="unit" value="' + esc(it.unit) + '" placeholder="單位" /></td>' +
          '<td class="py-2 px-1.5"><input type="text" class="pd-item-field form-input !py-2 !px-2 text-sm text-right font-mono" data-field="unitPrice" value="' + esc(it.unitPrice) + '" placeholder="單價" /></td>' +
          '<td class="py-2 px-1.5"><input type="text" class="pd-item-field form-input !py-2 !px-2 text-sm text-right font-mono font-bold text-blue-800" data-field="totalPrice" value="' + esc(it.totalPrice) + '" placeholder="總額" /></td>' +
          '<td class="py-2 px-1.5"><input type="text" class="pd-item-field form-input !py-2 !px-2 text-sm" data-field="note" value="' + esc(it.note) + '" placeholder="備註" /></td>' +
          '<td class="py-2 px-1.5 text-center"><button type="button" class="pd-del-item text-red-600 hover:text-red-800 font-bold px-2 py-1.5 rounded-lg hover:bg-red-50 text-sm" data-idx="' + idx + '">✕</button></td>' +
        '</tr>';
      }).join('');
    }

    updatePurchaseEditorBadges(v);
  }

  function updatePurchaseEditorBadges(voucher) {
    const pd = state.currentPrintDetails;
    const items = pd.items || [];
    const statusBadge = document.getElementById('purchaseItemsStatusBadge');
    const sumBadge = document.getElementById('purchaseItemsSumBadge');
    const tabCountBadge = document.getElementById('purchaseTabCountBadge');
    if (tabCountBadge) tabCountBadge.textContent = items.length;

    if (items.length > 7) {
      statusBadge.textContent = items.length + ' 項（已超過 7 項上限，自動於第 2 頁建立採購明細清單）';
      statusBadge.className = 'px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-xs font-bold';
    } else {
      statusBadge.textContent = items.length + ' 項（第 1 頁上限 7 項）';
      statusBadge.className = 'px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-700 text-xs font-semibold';
    }

    let sum = 0;
    items.forEach(function (it) {
      const n = Number(String(it.totalPrice || '').replace(/,/g, '').trim());
      if (!isNaN(n)) sum += n;
    });
    const vTotal = voucher ? Number(voucher.totalAmount || 0) : 0;
    if (items.length > 0 && vTotal > 0 && Math.abs(sum - vTotal) > 0.001) {
      sumBadge.textContent = '明細合計：$' + fmtMoney(sum) + '（與動支單總額 $' + fmtMoney(vTotal) + ' 不符）';
      sumBadge.className = 'px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 text-xs font-bold';
    } else {
      sumBadge.textContent = '明細合計：$' + fmtMoney(sum);
      sumBadge.className = 'px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 text-xs font-semibold';
    }
  }

  function renderPrintPaper() {
    const voucher = state.currentPrintVoucher;
    if (!voucher) return;
    const pd = state.currentPrintDetails;
    const items = (pd.items || []).filter(function (it) {
      return it.name || it.spec || it.qty || it.unit || it.unitPrice || it.totalPrice || it.note;
    });

    const rocDate = voucher.createDate ? isoToRoc(voucher.createDate) : (voucher.createDateDisplay || '');
    const printDateSlash = todayRocSlash();
    const isSingle = voucher.payees.length === 1;
    const py0 = voucher.payees[0] || {};
    const singlePayeeDisplay = (py0.accountName && py0.accountName.trim()) ? py0.accountName.trim() : (py0.payeeName || '');
    const payMethodCell = isSingle ? '電匯(e企)' : '';
    const payeeCell = isSingle ? singlePayeeDisplay : '詳受款人清單';
    const bankCell = isSingle ? (py0.bankBranch || '') : '';
    const accCell = isSingle ? (py0.accountNo || '') : '';

    const hasOverItems = items.length > 7;
    let itemsSum = 0;
    let hasNumericTotal = false;
    items.forEach(function (it) {
      const n = Number(String(it.totalPrice || '').replace(/,/g, '').trim());
      if (String(it.totalPrice || '').trim() !== '' && !isNaN(n)) {
        itemsSum += n;
        hasNumericTotal = true;
      }
    });
    const tableTotalStr = hasNumericTotal ? fmtMoney(itemsSum) : fmtMoney(voucher.totalAmount);

    // 建立第 1 頁固定 7 列採購品名明細列（嚴格維持 ar415 PDF 的 7 列表格高度與垂直格線）
    let page1ItemRowsHtml = '';
    for (let r = 0; r < 7; r++) {
      if (hasOverItems) {
        if (r === 0) {
          page1ItemRowsHtml +=
            '<tr style="height:7mm">' +
              '<td style="font-size:9.5pt;font-weight:700">詳採購品名明細清單</td>' +
              '<td style="font-size:9pt">見第 2 頁</td>' +
              '<td style="text-align:center;font-size:9.5pt">' + items.length + '</td>' +
              '<td style="text-align:center;font-size:9.5pt">項</td>' +
              '<td></td>' +
              '<td style="text-align:right;font-size:9.5pt">' + esc(tableTotalStr) + '</td>' +
              '<td></td><td></td><td></td>' +
            '</tr>';
        } else {
          page1ItemRowsHtml += '<tr style="height:7mm"><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>';
        }
      } else {
        const it = items[r];
        if (it) {
          const qtyDisp = it.qty !== '' ? esc(it.qty) : '';
          const upNum = Number(String(it.unitPrice || '').replace(/,/g, '').trim());
          const upDisp = (String(it.unitPrice || '').trim() !== '' && !isNaN(upNum)) ? fmtMoney(upNum) : esc(it.unitPrice);
          const tpNum = Number(String(it.totalPrice || '').replace(/,/g, '').trim());
          const tpDisp = (String(it.totalPrice || '').trim() !== '' && !isNaN(tpNum)) ? fmtMoney(tpNum) : esc(it.totalPrice);
          page1ItemRowsHtml +=
            '<tr style="height:7mm">' +
              '<td style="font-size:9.5pt">' + esc(it.name) + '</td>' +
              '<td style="font-size:9pt">' + esc(it.spec) + '</td>' +
              '<td style="text-align:right;font-size:9.5pt">' + qtyDisp + '</td>' +
              '<td style="text-align:center;font-size:9.5pt">' + esc(it.unit) + '</td>' +
              '<td style="text-align:right;font-size:9.5pt">' + upDisp + '</td>' +
              '<td style="text-align:right;font-size:9.5pt">' + tpDisp + '</td>' +
              '<td></td>' +
              '<td></td>' +
              '<td style="font-size:9pt">' + esc(it.note) + '</td>' +
            '</tr>';
        } else {
          page1ItemRowsHtml += '<tr style="height:7mm"><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>';
        }
      }
    }

    const page1Html =
      '<div class="a4-print-page a4-fixed-page">' +
        '<div>' +
          '<!-- 頁首區 (臺南市立圖書館單底線 ＋ 主標題雙底線，完全對齊 ar415 PDF) -->' +
          '<div style="position:relative;padding-top:0.5mm;margin-bottom:1.5mm">' +
            '<div style="display:flex;justify-content:flex-end;font-size:10pt;line-height:1.4">' +
              '<div style="width:65mm">' +
                '<div>日　期：<span style="margin-left:2mm">' + esc(rocDate) + '</span></div>' +
                '<div>簽證號：<span style="margin-left:2mm">' + esc(voucher.voucherCode) + '</span></div>' +
              '</div>' +
            '</div>' +
            '<div style="text-align:center;margin-top:-5.5mm">' +
              '<span style="display:inline-block;font-size:15pt;letter-spacing:1.5px;border-bottom:1px solid #000;padding-bottom:0.5px;line-height:1.15">臺南市立圖書館</span>' +
            '</div>' +
            '<div style="text-align:center;margin-top:1.2mm">' +
              '<span style="display:inline-block;font-size:17.5pt;font-weight:700;letter-spacing:0.5px;border-bottom:3px double #000;padding-bottom:1.5px;line-height:1.15">採購(費用動支)_申請單暨黏貼憑證用紙</span>' +
            '</div>' +
          '</div>' +

          '<!-- 區塊 1：憑證編號 / 預算科目 / 金額 / 用途說明（四邊粗框） -->' +
          '<div class="vp-box-outer">' +
            '<table class="vp-table" style="border-style:hidden">' +
              '<colgroup>' +
                '<col style="width:15%" />' +
                '<col style="width:31.5%" />' +
                '<col style="width:22%" />' +
                '<col style="width:31.5%" />' +
              '</colgroup>' +
              '<tr style="height:7mm">' +
                '<td style="text-align:center;font-size:11pt">憑證編號</td>' +
                '<td style="text-align:center;font-size:11pt">預算科目</td>' +
                '<td style="text-align:center;font-size:11pt">金額</td>' +
                '<td style="text-align:center;font-size:11pt">用途說明</td>' +
              '</tr>' +
              '<tr style="height:26mm">' +
                '<td></td>' +
                '<td style="vertical-align:middle;padding:1mm 2mm;font-size:10pt;line-height:1.45">' +
                  '<div style="display:flex"><span style="width:20mm;flex-shrink:0">業務計畫:</span><span>文化業務</span></div>' +
                  '<div style="display:flex;margin-top:1.8mm"><span style="width:20mm;flex-shrink:0">工作計畫:</span><span>圖書館業務</span></div>' +
                  '<div style="display:flex;margin-top:1.8mm"><span style="width:20mm;flex-shrink:0">用途別:</span><span>' + esc(voucher.category) + '</span></div>' +
                '</td>' +
                '<td style="text-align:center;vertical-align:middle;font-size:11pt">' + fmtMoney(voucher.totalAmount) + '</td>' +
                '<td style="vertical-align:middle;padding:1mm 2mm;font-size:10pt;line-height:1.3">' + esc(voucher.fullPurpose) + '</td>' +
              '</tr>' +
            '</table>' +
          '</div>' +

          '<div style="font-size:9.5pt;line-height:1.25;margin:0.8mm 0">預算科目代碼:' + esc((state.activeContext && state.activeContext.budgetSubjectCode) || ((state.activeYear || '115') + '-1-0253261100')) + '</div>' +

          '<!-- 區塊 2：經(承)辦單位 / 保管(驗收證明) / 主(會)計單位 / 機關長官（四邊粗框） -->' +
          '<div class="vp-box-outer">' +
            '<table class="vp-table" style="border-style:hidden">' +
              '<colgroup>' +
                '<col style="width:25%" />' +
                '<col style="width:25%" />' +
                '<col style="width:25%" />' +
                '<col style="width:25%" />' +
              '</colgroup>' +
              '<tr style="height:7mm">' +
                '<td style="text-align:center;font-size:11pt">經(承)辦單位</td>' +
                '<td style="text-align:center;font-size:11pt">保管</td>' +
                '<td style="text-align:center;font-size:11pt">主(會)計單位</td>' +
                '<td style="text-align:center;font-size:11pt">機關長官</td>' +
              '</tr>' +
              '<tr style="height:15.5mm">' +
                '<td rowspan="3"></td>' +
                '<td></td>' +
                '<td rowspan="3"></td>' +
                '<td rowspan="3"></td>' +
              '</tr>' +
              '<tr style="height:6.5mm">' +
                '<td style="text-align:center;font-size:10.5pt">驗收(證明)</td>' +
              '</tr>' +
              '<tr style="height:13mm">' +
                (pd.slashInspect
                  ? '<td style="position:relative;padding:0;overflow:hidden"><svg viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none"><line x1="0" y1="0" x2="100" y2="100" stroke="#000" stroke-width="1.2" vector-effect="non-scaling-stroke" /></svg></td>'
                  : '<td></td>') +
              '</tr>' +
            '</table>' +
          '</div>' +

          '<!-- 粘貼線 -->' +
          '<div style="text-align:center;font-size:9.5pt;margin:1.8mm 0 0.8mm 0;letter-spacing:0.4px">' +
            '------------------------------憑-----證-----粘-----貼-----線------------------------------' +
          '</div>' +

          '<!-- 區塊 3：採購 / 估價（四邊粗框，7列品名明細＋合計） -->' +
          '<div class="vp-box-outer">' +
            '<table class="vp-table" style="border-style:hidden">' +
              '<colgroup><col style="width:10%" /><col style="width:19%" /><col style="width:11%" /><col style="width:24%" /><col style="width:12%" /><col style="width:24%" /></colgroup>' +
              '<tr style="height:6.5mm">' +
                '<td colspan="4" style="text-align:center;font-size:11pt">採購</td>' +
                '<td colspan="2" style="text-align:center;font-size:11pt">估價</td>' +
              '</tr>' +
              '<tr style="height:6.5mm">' +
                '<td style="text-align:center;font-size:9.5pt">採購單位</td>' +
                '<td style="text-align:center;font-size:9.5pt">臺南市立圖書館</td>' +
                '<td style="text-align:center;font-size:9.5pt">申請日期</td>' +
                '<td style="text-align:center;font-size:9.5pt">' + esc(rocDate) + '</td>' +
                '<td style="text-align:center;font-size:9.5pt">估辦日期</td>' +
                '<td style="text-align:center;font-size:9.5pt"></td>' +
              '</tr>' +
            '</table>' +

            '<table class="vp-table" style="border-style:hidden;border-top:1px solid #000">' +
              '<colgroup>' +
                '<col style="width:15%" />' +
                '<col style="width:11%" />' +
                '<col style="width:10%" />' +
                '<col style="width:10%" />' +
                '<col style="width:9%" />' +
                '<col style="width:9%" />' +
                '<col style="width:11%" />' +
                '<col style="width:11%" />' +
                '<col style="width:14%" />' +
              '</colgroup>' +
              '<tr style="height:5.5mm">' +
                '<td rowspan="2" style="text-align:center;font-size:9.5pt">採購品名</td>' +
                '<td rowspan="2" style="text-align:center;font-size:9.5pt">規格(樣式)</td>' +
                '<td rowspan="2" style="text-align:center;font-size:9.5pt">數量</td>' +
                '<td rowspan="2" style="text-align:center;font-size:9.5pt">單位</td>' +
                '<td colspan="2" style="text-align:center;font-size:9.5pt">預估金額</td>' +
                '<td rowspan="2" style="text-align:center;font-size:9pt;line-height:1.1">最低金額<br/>單價</td>' +
                '<td rowspan="2" style="text-align:center;font-size:9.5pt">總價</td>' +
                '<td rowspan="2" style="text-align:center;font-size:9.5pt">備註</td>' +
              '</tr>' +
              '<tr style="height:5.5mm">' +
                '<td style="text-align:center;font-size:9.5pt">單價</td>' +
                '<td style="text-align:center;font-size:9.5pt">總額</td>' +
              '</tr>' +
              page1ItemRowsHtml +
              '<tr style="height:6.5mm">' +
                '<td style="text-align:center;font-size:9.5pt">合計</td>' +
                '<td></td><td></td><td></td><td></td>' +
                '<td style="text-align:right;font-size:9.5pt">' + esc(tableTotalStr) + '</td>' +
                '<td></td><td></td><td></td>' +
              '</tr>' +
            '</table>' +
          '</div>' +

          '<!-- 區塊 4：交貨 / 受款人 / 請購核章（四邊粗框，與上方緊密相鄰重現 ar415 雙線/粗隔線） -->' +
          '<div class="vp-box-outer" style="margin-top:0.5mm">' +
            '<table class="vp-table" style="border-style:hidden">' +
              '<colgroup><col style="width:11%" /><col style="width:15%" /><col style="width:11%" /><col style="width:20%" /><col style="width:10%" /><col style="width:33%" /></colgroup>' +
              '<tr style="height:6.5mm">' +
                '<td style="text-align:center;font-size:9.5pt">交貨日期</td>' +
                '<td style="font-size:9pt"></td>' +
                '<td style="text-align:center;font-size:9.5pt">交貨地點</td>' +
                '<td style="font-size:9pt"></td>' +
                '<td style="text-align:center;font-size:9.5pt">支付方式</td>' +
                '<td style="font-size:9.5pt">' + esc(payMethodCell) + '</td>' +
              '</tr>' +
            '</table>' +

            '<table class="vp-table" style="border-style:hidden;border-top:1px solid #000">' +
              '<colgroup><col style="width:11%" /><col style="width:28%" /><col style="width:11%" /><col style="width:20%" /><col style="width:8%" /><col style="width:22%" /></colgroup>' +
              '<tr style="height:7mm">' +
                '<td style="text-align:center;font-size:9.5pt">受款人</td>' +
                '<td style="font-size:9pt">' + esc(payeeCell) + '</td>' +
                '<td style="text-align:center;font-size:9.5pt">金融機構</td>' +
                '<td style="font-size:8.5pt">' + esc(bankCell) + '</td>' +
                '<td style="text-align:center;font-size:9.5pt">帳號</td>' +
                '<td style="font-size:9pt">' + esc(accCell) + '</td>' +
              '</tr>' +
            '</table>' +

            '<table class="vp-table" style="border-style:hidden;border-top:1px solid #000">' +
              '<colgroup><col style="width:12.5%" /><col style="width:12.5%" /><col style="width:25%" /><col style="width:25%" /><col style="width:25%" /></colgroup>' +
              '<tr style="height:6.5mm">' +
                '<td colspan="2" style="text-align:center;font-size:10.5pt">請購單位</td>' +
                '<td style="text-align:center;font-size:10.5pt">採購單位</td>' +
                '<td style="text-align:center;font-size:10.5pt">主計單位預算審核</td>' +
                '<td style="text-align:center;font-size:10.5pt">機關長官</td>' +
              '</tr>' +
            '</table>' +

            '<div style="position:relative">' +
              '<table class="vp-table" style="border-style:hidden;border-top:1px solid #000">' +
                '<colgroup><col style="width:12.5%" /><col style="width:12.5%" /><col style="width:25%" /><col style="width:25%" /><col style="width:25%" /></colgroup>' +
                '<tr style="height:15.5mm">' +
                  '<td style="vertical-align:top;font-size:9.5pt">事由：' + (pd.reason ? '<div style="margin-top:0.8mm;font-size:8.5pt">' + esc(pd.reason) + '</div>' : '') + '</td>' +
                  '<td></td>' +
                  '<td rowspan="2" style="vertical-align:top;font-size:9.5pt">辦理經過：</td>' +
                  '<td rowspan="2" style="vertical-align:top;font-size:9.5pt">審核意見：</td>' +
                  '<td rowspan="3"></td>' +
                '</tr>' +
                '<tr style="height:5.5mm">' +
                  '<td colspan="2" style="text-align:center;font-size:10pt">加會有關單位</td>' +
                '</tr>' +
                '<tr style="height:18mm">' +
                  '<td style="vertical-align:top;font-size:9.5pt">意見：</td>' +
                  '<td></td>' +
                  '<td></td>' +
                  '<td></td>' +
                '</tr>' +
              '</table>' +
              (pd.slashLower
                ? '<svg viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;z-index:5"><line x1="0" y1="0" x2="100" y2="100" stroke="#000" stroke-width="1.4" vector-effect="non-scaling-stroke" /></svg>'
                : '') +
            '</div>' +
          '</div>' +
        '</div>' +

        '<!-- 頁尾 (確保穩定保持於第 1 頁 A4 底部不溢頁) -->' +
        '<div style="text-align:right;font-size:9.5pt;line-height:1.2;padding-top:1mm">報表編號：ar415　　列印日期：' + esc(printDateSlash) + '</div>' +
      '</div>';

    // 超過 7 項自動產生第 2 頁《採購品名規格明細清單》
    let page2ItemsHtml = '';
    if (hasOverItems) {
      const overflowRows = items.map(function (it, idx) {
        const upNum = Number(String(it.unitPrice || '').replace(/,/g, '').trim());
        const upDisp = (String(it.unitPrice || '').trim() !== '' && !isNaN(upNum)) ? fmtMoney(upNum) : esc(it.unitPrice);
        const tpNum = Number(String(it.totalPrice || '').replace(/,/g, '').trim());
        const tpDisp = (String(it.totalPrice || '').trim() !== '' && !isNaN(tpNum)) ? fmtMoney(tpNum) : esc(it.totalPrice);
        return '<tr style="height:7.5mm">' +
          '<td style="text-align:center">' + (idx + 1) + '</td>' +
          '<td>' + esc(it.name) + '</td>' +
          '<td>' + esc(it.spec) + '</td>' +
          '<td style="text-align:right">' + esc(it.qty) + '</td>' +
          '<td style="text-align:center">' + esc(it.unit) + '</td>' +
          '<td style="text-align:right">' + upDisp + '</td>' +
          '<td style="text-align:right">' + tpDisp + '</td>' +
          '<td>' + esc(it.note) + '</td>' +
        '</tr>';
      }).join('');

      page2ItemsHtml =
        '<div class="a4-print-page">' +
          '<div>' +
            '<div style="display:flex;justify-content:flex-end;font-size:10pt;line-height:1.4">' +
              '<div style="width:65mm">' +
                '<div>日　期：<span style="margin-left:2mm">' + esc(rocDate) + '</span></div>' +
                '<div>簽證號：<span style="margin-left:2mm">' + esc(voucher.voucherCode) + '</span></div>' +
              '</div>' +
            '</div>' +
            '<div style="text-align:center;margin-top:-5mm">' +
              '<span style="display:inline-block;font-size:15pt;letter-spacing:1.5px;border-bottom:1px solid #000;padding-bottom:0.5px;line-height:1.15">臺南市立圖書館</span>' +
            '</div>' +
            '<div style="text-align:center;margin:1.5mm 0 3mm 0">' +
              '<span style="display:inline-block;font-size:16pt;font-weight:700;border-bottom:3px double #000;padding-bottom:1.5px;line-height:1.15">採購品名規格明細清單（第 2 頁附表）</span>' +
            '</div>' +
            '<div style="font-size:10pt;margin-bottom:2.5mm">用途說明：' + esc(voucher.fullPurpose) + '</div>' +
            '<div class="vp-box-outer">' +
              '<table class="vp-table" style="border-style:hidden">' +
                '<colgroup>' +
                  '<col style="width:7%" />' +
                  '<col style="width:27%" />' +
                  '<col style="width:16%" />' +
                  '<col style="width:8%" />' +
                  '<col style="width:8%" />' +
                  '<col style="width:10%" />' +
                  '<col style="width:11%" />' +
                  '<col style="width:13%" />' +
                '</colgroup>' +
                '<tr style="height:8mm;background:#f8fafc">' +
                  '<th style="text-align:center">項次</th>' +
                  '<th style="text-align:center">採購品名</th>' +
                  '<th style="text-align:center">規格(樣式)</th>' +
                  '<th style="text-align:center">數量</th>' +
                  '<th style="text-align:center">單位</th>' +
                  '<th style="text-align:center">單價</th>' +
                  '<th style="text-align:center">總額</th>' +
                  '<th style="text-align:center">備註</th>' +
                '</tr>' +
                overflowRows +
                '<tr style="height:8mm">' +
                  '<td colspan="6" style="text-align:right;font-weight:700">合計（共 ' + items.length + ' 項）</td>' +
                  '<td style="text-align:right;font-weight:700">' + esc(tableTotalStr) + '</td>' +
                  '<td></td>' +
                '</tr>' +
              '</table>' +
            '</div>' +
          '</div>' +
          '<div style="text-align:right;font-size:9.5pt;padding-top:1.5mm">報表編號：ar415　　列印日期：' + esc(printDateSlash) + '</div>' +
        '</div>';
    }

    // 多受款人自動產生《受款人清單明細表》附頁
    let multiPayeeAttachmentHtml = '';
    if (!isSingle) {
      const listRows = voucher.payees.map(function (p, i) {
        return '<tr style="height:7.5mm">' +
          '<td style="text-align:center">' + (i + 1) + '</td>' +
          '<td>' + esc(p.payeeName) + '</td>' +
          '<td>' + esc(p.accountName || p.payeeName) + '</td>' +
          '<td>' + esc(p.taxOrId || '') + '</td>' +
          '<td>' + esc(p.bankBranch || p.hasProfile || '') + '</td>' +
          '<td>' + esc(p.accountNo || '') + '</td>' +
          '<td style="text-align:right">' + fmtMoney(p.amount) + '</td>' +
        '</tr>';
      }).join('');

      multiPayeeAttachmentHtml =
        '<div class="a4-print-page">' +
          '<div>' +
            '<div style="display:flex;justify-content:flex-end;font-size:10pt;line-height:1.4">' +
              '<div style="width:65mm">' +
                '<div>日　期：<span style="margin-left:2mm">' + esc(rocDate) + '</span></div>' +
                '<div>簽證號：<span style="margin-left:2mm">' + esc(voucher.voucherCode) + '</span></div>' +
              '</div>' +
            '</div>' +
            '<div style="text-align:center;margin-top:-5mm">' +
              '<span style="display:inline-block;font-size:15pt;letter-spacing:1.5px;border-bottom:1px solid #000;padding-bottom:0.5px;line-height:1.15">臺南市立圖書館</span>' +
            '</div>' +
            '<div style="text-align:center;margin:1.5mm 0 3mm 0">' +
              '<span style="display:inline-block;font-size:16pt;font-weight:700;border-bottom:3px double #000;padding-bottom:1.5px;line-height:1.15">受款人清單明細表</span>' +
            '</div>' +
            '<div style="font-size:10pt;margin-bottom:2.5mm">用途說明：' + esc(voucher.fullPurpose) + '</div>' +
            '<div class="vp-box-outer">' +
              '<table class="vp-table" style="border-style:hidden">' +
                '<colgroup>' +
                  '<col style="width:7%" />' +
                  '<col style="width:17%" />' +
                  '<col style="width:17%" />' +
                  '<col style="width:14%" />' +
                  '<col style="width:21%" />' +
                  '<col style="width:14%" />' +
                  '<col style="width:10%" />' +
                '</colgroup>' +
                '<tr style="height:8mm;background:#f8fafc">' +
                  '<th style="text-align:center">序號</th>' +
                  '<th style="text-align:center">受款人</th>' +
                  '<th style="text-align:center">帳號戶名</th>' +
                  '<th style="text-align:center">身分證/統編</th>' +
                  '<th style="text-align:center">金融機構(分行)/建檔</th>' +
                  '<th style="text-align:center">帳號</th>' +
                  '<th style="text-align:center">金額</th>' +
                '</tr>' +
                listRows +
                '<tr style="height:8mm">' +
                  '<td colspan="6" style="text-align:right;font-weight:700">合計總額（新臺幣）</td>' +
                  '<td style="text-align:right;font-weight:700">' + fmtMoney(voucher.totalAmount) + '</td>' +
                '</tr>' +
              '</table>' +
            '</div>' +
          '</div>' +
          '<div style="text-align:right;font-size:9.5pt;padding-top:1.5mm">報表編號：ar415　　列印日期：' + esc(printDateSlash) + '</div>' +
        '</div>';
    }

    document.getElementById('printSheetPaper').innerHTML = page1Html + page2ItemsHtml + multiPayeeAttachmentHtml;
  }

  function openPrintModal(voucher) {
    if (!voucher) return;
    state.currentPrintVoucher = voucher;

    // 依動支方式與簽證號科目自動計算預設斜線
    const defaultSlashLower = String(voucher.method || '').trim() === '簽';
    const vt = (voucher.baseCode && state.voucherTypeMap && state.voucherTypeMap[voucher.baseCode]) || null;
    const sb = (state.budgetOverview && state.budgetOverview.subjectBalanceMap)
      ? (state.budgetOverview.subjectBalanceMap[voucher.baseCode] || state.budgetOverview.subjectBalanceMap[voucher.code3])
      : null;
    const voucherTypeText = [
      voucher.category || '',
      vt ? (vt.category || '') : '',
      vt ? (vt.prefix || '') : '',
      sb ? (sb.subjectName || '') : ''
    ].join(' ');
    const defaultSlashInspect = /(講師鐘點費|講座鐘點費|鐘點費|演出費)/.test(voucherTypeText);

    // 載入此簽付單既有之採購品名明細（若無則初始化空白）
    const saved = voucher.purchaseDetails || {};
    state.currentPrintDetails = {
      items: Array.isArray(saved.items) ? saved.items.map(function (it) {
        return {
          name: it.name || '',
          spec: it.spec || '',
          qty: it.qty || '',
          unit: it.unit || '',
          unitPrice: it.unitPrice || '',
          totalPrice: it.totalPrice || '',
          note: it.note || ''
        };
      }) : [],
      reason: saved.reason || '',
      evalDate: saved.evalDate || '',
      deliveryDate: saved.deliveryDate || '',
      deliveryPlace: saved.deliveryPlace || '',
      slashLower: defaultSlashLower,
      slashInspect: defaultSlashInspect
    };

    const reasonEl = document.getElementById('pd_reason');
    if (reasonEl) reasonEl.value = state.currentPrintDetails.reason;
    const slashLowerEl = document.getElementById('pd_slashLower');
    if (slashLowerEl) slashLowerEl.checked = state.currentPrintDetails.slashLower;
    const slashInspectEl = document.getElementById('pd_slashInspect');
    if (slashInspectEl) slashInspectEl.checked = state.currentPrintDetails.slashInspect;

    switchPrintModalTab('preview');
    renderPurchaseItemsEditor();
    renderPrintPaper();
    openModal('printModal');
  }

  // =========================================================================
  // --- CSV 匯出 ---
  // =========================================================================

  function exportFilteredToCsv() {
    const list = getFilteredVouchers();
    if (list.length === 0) {
      showToast('目前無符合條件的資料可匯出。', 'warn');
      return;
    }
    const headers = ['序號', '審核狀態', '建檔日期', '送出動支單日期', '經費來源', '動支方式', '建立者', '簽證號', '摘要(用途)', '單筆金額', '簽證號總額', '受款人名稱', '是否有建檔?', '附記事項', '統編/身分證', '電話', '地址', '銀行(分行)', '帳號戶名', '帳號', 'Email'];
    const csvRows = [headers];

    list.forEach(function (v) {
      (v.payees || []).forEach(function (p) {
        csvRows.push([
          p.serialNo || '',
          v.isApproved ? '已審核鎖定' : '待審核',
          v.createDateDisplay || v.createDate || '',
          v.sendDateDisplay || v.sendDate || '',
          v.source || '',
          v.method || '',
          v.creator || '',
          v.voucherCode || '',
          v.summary || '',
          p.amount || 0,
          v.totalAmount || 0,
          p.payeeName || '',
          p.hasProfile || '',
          formatNoteSummary(p),
          p.taxOrId || '',
          p.phone || '',
          p.address || '',
          p.bankBranch || '',
          p.accountName || '',
          p.accountNo ? ('="' + p.accountNo + '"') : '',
          p.payeeEmail || ''
        ]);
      });
    });

    const csvText = '\uFEFF' + csvRows.map(function (row) {
      return row.map(function (cell) {
        const s = String(cell === null || cell === undefined ? '' : cell);
        return '"' + s.replace(/"/g, '""') + '"';
      }).join(',');
    }).join('\r\n');

    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '推廣組簽付資料查詢_' + todayIso() + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // =========================================================================
  // --- 主表單頂層智慧下拉 (建立者 / 經費來源 / 簽證號) 與事件綁定 ---
  // =========================================================================

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.nav-tab').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach(function (panel) {
      panel.classList.toggle('hidden', panel.id !== 'tab-' + tabName);
    });
  }

  function syncSmartComboDisplay(selectEl) {
    if (!selectEl || !selectEl._smartComboInput) return;
    const opt = selectEl.options && selectEl.options[selectEl.selectedIndex];
    selectEl._smartComboInput.value = (opt && opt.value) ? opt.textContent : '';
  }

  function enhanceSelectToSmartCombo(selectEl, placeholder) {
    if (!selectEl) return null;
    if (selectEl._smartComboEnhanced) {
      syncSmartComboDisplay(selectEl);
      return selectEl._smartComboWrap;
    }
    selectEl._smartComboEnhanced = true;

    const wrap = document.createElement('div');
    wrap.className = 'relative w-full';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.autocomplete = 'off';
    inp.className = 'form-input pr-8 text-xs sm:text-sm';
    inp.placeholder = placeholder || '輸入 3 碼簽證號或關鍵字搜尋...';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.tabIndex = -1;
    btn.className = 'absolute inset-y-0 right-0 px-2.5 text-slate-400 hover:text-slate-700 text-xs';
    btn.textContent = '▼';
    const dd = document.createElement('div');
    dd.className = 'combo-dropdown hidden';

    selectEl.parentNode.insertBefore(wrap, selectEl);
    wrap.appendChild(inp);
    wrap.appendChild(btn);
    wrap.appendChild(dd);
    wrap.appendChild(selectEl);
    selectEl.classList.add('hidden');

    selectEl._smartComboInput = inp;
    selectEl._smartComboWrap = wrap;
    let hiIdx = -1;
    let curOpts = [];

    const renderList = function (filterTxt) {
      const q = normText(filterTxt);
      curOpts = Array.from(selectEl.options || []).filter(function (o) {
        if (!o.value && !q) return false;
        if (!q) return Boolean(o.value);
        return normText(o.value + ' ' + o.textContent).indexOf(q) !== -1;
      });
      hiIdx = curOpts.length > 0 ? 0 : -1;
      if (curOpts.length === 0) {
        dd.innerHTML = '<div class="combo-item text-slate-400 cursor-default">查無相符科目</div>';
      } else {
        dd.innerHTML = curOpts.map(function (o, idx) {
          const isSel = o.value === selectEl.value;
          return '<div class="combo-item text-xs ' + (idx === hiIdx ? 'active ' : '') + (isSel ? 'font-bold bg-blue-50' : '') + '" data-val="' + esc(o.value) + '">' + esc(o.textContent) + '</div>';
        }).join('');
        dd.querySelectorAll('.combo-item[data-val]').forEach(function (item) {
          item.addEventListener('mousedown', function (e) {
            e.preventDefault();
            const v = item.getAttribute('data-val');
            selectEl.value = v;
            syncSmartComboDisplay(selectEl);
            dd.classList.add('hidden');
            selectEl.dispatchEvent(new Event('change', { bubbles: true }));
          });
        });
      }
      dd.classList.remove('hidden');
    };

    const updateHi = function () {
      const items = dd.querySelectorAll('.combo-item[data-val]');
      items.forEach(function (el, i) {
        el.classList.toggle('active', i === hiIdx);
        if (i === hiIdx) el.scrollIntoView({ block: 'nearest' });
      });
    };

    inp.addEventListener('focus', function () {
      inp.select();
      renderList('');
    });
    inp.addEventListener('input', function () {
      renderList(inp.value);
    });
    inp.addEventListener('keydown', function (e) {
      if (dd.classList.contains('hidden')) {
        if (e.key === 'ArrowDown') { renderList(inp.value); e.preventDefault(); }
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (curOpts.length > 0) { hiIdx = (hiIdx + 1) % curOpts.length; updateHi(); }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (curOpts.length > 0) { hiIdx = (hiIdx - 1 + curOpts.length) % curOpts.length; updateHi(); }
      } else if (e.key === 'Enter') {
        if (hiIdx >= 0 && curOpts[hiIdx]) {
          e.preventDefault();
          selectEl.value = curOpts[hiIdx].value;
          syncSmartComboDisplay(selectEl);
          dd.classList.add('hidden');
          selectEl.dispatchEvent(new Event('change', { bubbles: true }));
        }
      } else if (e.key === 'Escape') {
        syncSmartComboDisplay(selectEl);
        dd.classList.add('hidden');
      }
    });
    inp.addEventListener('blur', function () {
      setTimeout(function () {
        dd.classList.add('hidden');
        syncSmartComboDisplay(selectEl);
      }, 140);
    });
    btn.addEventListener('mousedown', function (e) {
      e.preventDefault();
      if (dd.classList.contains('hidden')) {
        inp.focus();
        renderList('');
      } else {
        dd.classList.add('hidden');
      }
    });

    syncSmartComboDisplay(selectEl);
    return wrap;
  }

  function bindGlobalEvents() {
    // 頂部主分頁切換
    document.querySelectorAll('.nav-tab').forEach(function (btn) {
      btn.onclick = function () { switchTab(btn.getAttribute('data-tab')); };
    });

    // 經費總覽子分頁切換
    document.querySelectorAll('.dash-subtab').forEach(function (btn) {
      btn.onclick = function () {
        const sub = btn.getAttribute('data-subtab');
        state.dashSubTab = sub;
        document.querySelectorAll('.dash-subtab').forEach(function (b) {
          const active = b.getAttribute('data-subtab') === sub;
          b.className = active
            ? 'dash-subtab px-3 py-1 rounded-md text-xs sm:text-sm font-semibold bg-white text-blue-700 shadow-sm'
            : 'dash-subtab px-3 py-1 rounded-md text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900';
        });
        document.querySelectorAll('.dash-subpanel').forEach(function (p) {
          p.classList.toggle('hidden', p.id !== 'dash-' + sub);
        });
      };
    });

    // 點擊 KPI 待審核卡片跳轉審核專區
    document.getElementById('kpiPendingCard').onclick = function () {
      switchTab('approval');
    };

    // 總覽篩選與展開事件委派
    document.getElementById('projFilterStatus').onchange = renderProjectsOverview;
    document.getElementById('projFilterOwner').onchange = renderProjectsOverview;
    document.getElementById('projFilterKeyword').oninput = renderProjectsOverview;
    document.getElementById('internalFilterKeyword').oninput = renderInternalSubjectsTable;
    const hideZeroChk = document.getElementById('internalHideZeroChk');
    if (hideZeroChk) {
      hideZeroChk.checked = Boolean(state.internalHideZero);
      hideZeroChk.addEventListener('change', function () {
        state.internalHideZero = Boolean(hideZeroChk.checked);
        renderInternalSubjectsTable();
      });
    }
    document.querySelectorAll('.internal-door-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.internalDoorFilter = btn.dataset.door || 'ALL';
        document.querySelectorAll('.internal-door-btn').forEach(function (b) {
          const active = (b.dataset.door || 'ALL') === state.internalDoorFilter;
          if (b.dataset.door === 'ALL') {
            b.className = 'internal-door-btn px-2.5 py-1 rounded-md text-xs font-bold ' + (active ? 'bg-slate-800 text-white' : 'text-slate-700 hover:bg-slate-200');
          } else if (b.dataset.door === '經常門') {
            b.className = 'internal-door-btn px-2.5 py-1 rounded-md text-xs font-bold ' + (active ? 'bg-sky-600 text-white' : 'text-sky-800 hover:bg-sky-100');
          } else {
            b.className = 'internal-door-btn px-2.5 py-1 rounded-md text-xs font-bold ' + (active ? 'bg-purple-700 text-white' : 'text-purple-800 hover:bg-purple-100');
          }
        });
        renderInternalSubjectsTable();
      });
    });
    const subKwEl = document.getElementById('subsidyFilterKeyword');
    if (subKwEl) subKwEl.oninput = renderSubsidyGroups;
    const subHideZeroEl = document.getElementById('subsidyHideZeroChk');
    if (subHideZeroEl) subHideZeroEl.addEventListener('change', renderSubsidyGroups);
    const subToggleAllBtn = document.getElementById('subsidyToggleAllBtn');
    if (subToggleAllBtn) {
      subToggleAllBtn.addEventListener('click', function () {
        const groups = (state.budgetOverview && state.budgetOverview.subsidyGroups) || [];
        const allOpen = groups.length > 0 && groups.every(function (g) { return Boolean(state.expandedSubsidyGroups[g.groupName]); });
        groups.forEach(function (g) {
          state.expandedSubsidyGroups[g.groupName] = !allOpen;
        });
        renderSubsidyGroups();
      });
    }
    const kpiSubCard = document.getElementById('kpiSubsidyCard');
    const kpiSubPop = document.getElementById('kpiSubsidyPopover');
    if (kpiSubCard && kpiSubPop) {
      kpiSubCard.addEventListener('click', function (ev) {
        if (ev.target.closest('#kpiSubsidyPopover')) return;
        kpiSubPop.classList.toggle('hidden');
      });
      document.addEventListener('click', function (ev) {
        if (!kpiSubCard.contains(ev.target)) {
          kpiSubPop.classList.add('hidden');
        }
      });
    }

    // 簽證號智慧下拉篩選（組內經費 & 補助案，輸入 135 即出現選項並自動展開使用計畫清單）
    const setupSubjFilterCombo = function (inputId, toggleId, ddId, getItemsFn, renderFn) {
      const inp = document.getElementById(inputId);
      const tgl = document.getElementById(toggleId);
      const dd = document.getElementById(ddId);
      if (!inp || !dd) return;
      const showDd = function (kwRaw) {
        const kw = normText(kwRaw);
        const list = getItemsFn().filter(function (s) {
          return !kw || normText(s.code3 + ' ' + s.voucherBaseCode + ' ' + s.subjectName).indexOf(kw) !== -1;
        });
        dd.innerHTML = list.map(function (s) {
          return '<div class="combo-item flex justify-between gap-2 text-xs" data-code="' + esc(s.voucherBaseCode) + '" data-label="' + esc(s.code3) + '">' +
            '<span><strong class="font-mono text-blue-800">' + esc(s.code3) + '</strong> ' + esc(s.subjectName) + '</span>' +
            '<span class="font-mono text-slate-400">餘 $' + fmtMoney(s.balance) + '</span>' +
          '</div>';
        }).join('') || '<div class="p-2.5 text-xs text-slate-400">查無相符簽證號</div>';
        dd.classList.remove('hidden');
        dd.querySelectorAll('.combo-item').forEach(function (el) {
          el.onmousedown = function (e) {
            e.preventDefault();
            const fullCode = el.getAttribute('data-code');
            inp.value = el.getAttribute('data-label');
            state.expandedSubjectCodes[fullCode] = true;
            dd.classList.add('hidden');
            renderFn();
          };
        });
      };
      inp.addEventListener('focus', function () { showDd(inp.value); });
      inp.addEventListener('input', function () { showDd(inp.value); });
      inp.addEventListener('blur', function () { setTimeout(function () { dd.classList.add('hidden'); }, 150); });
      if (tgl) tgl.onclick = function () {
        if (dd.classList.contains('hidden')) { showDd(''); inp.focus(); }
        else dd.classList.add('hidden');
      };
    };
    setupSubjFilterCombo(
      'internalFilterKeyword', 'toggleInternalSubjDdBtn', 'internalSubjectDropdown',
      function () { return (state.budgetOverview && state.budgetOverview.internalSubjects) || []; },
      renderInternalSubjectsTable
    );
    setupSubjFilterCombo(
      'subsidyFilterKeyword', 'toggleSubsidySubjDdBtn', 'subsidySubjectDropdown',
      function () {
        const arr = [];
        ((state.budgetOverview && state.budgetOverview.subsidyGroups) || []).forEach(function (g) {
          (g.items || []).forEach(function (it) { arr.push(it); });
        });
        return arr;
      },
      renderSubsidyGroups
    );

    const openCreateProjBtn = document.getElementById('openCreateProjectBtn');
    if (openCreateProjBtn) openCreateProjBtn.onclick = function () { openProjectManageModal('CREATE', ''); };
    const pmAddRowBtn = document.getElementById('pm_addRowBtn');
    if (pmAddRowBtn) pmAddRowBtn.onclick = function () { addPmAllocRow('', ''); };
    const pmForm = document.getElementById('projectManageForm');
    if (pmForm) {
      pmForm.onsubmit = async function (ev) {
        ev.preventDefault();
        const projectName = document.getElementById('pm_name').value.trim();
        const owner = (document.getElementById('pm_owner') && document.getElementById('pm_owner').value || '').trim();
        const status = document.getElementById('pm_status').value;
        const period = document.getElementById('pm_period').value.trim();
        const reason = document.getElementById('pm_reason').value.trim();
        if (!projectName) { showToast('請填寫計畫名稱。', 'error'); return; }
        const rows = Array.from(document.querySelectorAll('#pm_allocRows .pm-alloc-row')).map(function (r) {
          let code3 = r.querySelector('.pm-code').value.trim();
          if (!code3) {
            const inp = r.querySelector('.pm-code-input');
            const raw = inp ? inp.value.trim() : '';
            const m = raw.match(/^(\d{3})\b/);
            if (m) code3 = m[1];
          }
          return { code3: code3, amt: Math.round(Number(r.querySelector('.pm-amt').value || 0)) };
        }).filter(function (x) { return x.code3 && x.amt !== 0; });

        const btn = document.getElementById('pm_submitBtn');
        btn.disabled = true;
        setActionOverlay(true, currentPmMode === 'EDIT' ? '⚙️ 正在更新計畫額度與狀態...' : '➕ 正在建立預控計畫...', '正在寫入「組內經費及補助款預控」並同步表單...');
        try {
          const action = currentPmMode === 'EDIT' ? 'updateProject' : 'createProject';
          const payload = currentPmMode === 'EDIT'
            ? { projectName: projectName, owner: owner, status: status, period: period, adjustments: rows.map(function (x) { return { code3: x.code3, delta: x.amt }; }), reason: reason }
            : { projectName: projectName, owner: owner, status: status, period: period, allocations: rows.map(function (x) { return { code3: x.code3, amount: x.amt }; }) };
          const res = await callGasApi(action, payload);
          if (!res || !res.success) { showToast((res && res.error) || '儲存失敗', 'error'); return; }
          if (res.data) applyInitialData(res.data);
          closeModal('projectManageModal');
          showToast(res.message, 'success');
        } catch (err) {
          showToast('儲存失敗：' + err.message, 'error');
        } finally {
          btn.disabled = false;
          setActionOverlay(false);
        }
      };
    }

    const openAddSubBtn = document.getElementById('openAddSubsidyBtn');
    if (openAddSubBtn) openAddSubBtn.onclick = openAddSubsidyModal;
    const subAddRowBtn = document.getElementById('sub_addRowBtn');
    if (subAddRowBtn) subAddRowBtn.onclick = addSubItemRow;
    const addSubForm = document.getElementById('addSubsidyForm');
    if (addSubForm) {
      addSubForm.onsubmit = async function (ev) {
        ev.preventDefault();
        const groupName = document.getElementById('sub_groupName').value.trim();
        if (!groupName) { showToast('請填寫補助案群組名稱。', 'error'); return; }
        const items = Array.from(document.querySelectorAll('#sub_itemRows .sub-item-row')).map(function (r) {
          return {
            doorCategory: r.querySelector('.sub-door').value.trim(),
            baseCode: r.querySelector('.sub-base').value.trim(),
            subjectName: r.querySelector('.sub-name').value.trim(),
            budget: Math.round(Number(r.querySelector('.sub-budget').value || 0)),
            category: r.querySelector('.sub-cat').value.trim(),
            prefix: r.querySelector('.sub-pfx').value.trim()
          };
        }).filter(function (x) { return x.baseCode && x.subjectName; });
        if (items.length === 0) { showToast('請至少填寫 1 筆簽證號與科目名稱。', 'error'); return; }

        const autoAddInitialSign = Boolean(document.getElementById('sub_autoAddInitialSign') && document.getElementById('sub_autoAddInitialSign').checked);
        const btn = document.getElementById('sub_submitBtn');
        btn.disabled = true;
        setActionOverlay(true, '📑 正在建立中央補助／代辦計畫...', autoAddInitialSign ? '正在同步更新「經費統計表」、預控表欄位、簽證號對照表與期初加減簽...' : '正在同步更新「經費統計表」、預控表欄位與簽證號對照表...');
        try {
          const res = await callGasApi('addSubsidyGroup', { groupName: groupName, items: items, autoAddInitialSign: autoAddInitialSign });
          if (!res || !res.success) { showToast((res && res.error) || '建立失敗', 'error'); return; }
          if (res.data) applyInitialData(res.data);
          closeModal('addSubsidyModal');
          showToast(res.message, 'success');
        } catch (err) {
          showToast('建立失敗：' + err.message, 'error');
        } finally {
          btn.disabled = false;
          setActionOverlay(false);
        }
      };
    }

    document.getElementById('tab-dashboard').addEventListener('click', function (ev) {
      const pdBtn = ev.target.closest('.open-proj-detail-btn');
      if (pdBtn) {
        ev.stopPropagation();
        openProjectDetailModal(pdBtn.getAttribute('data-proj'));
        return;
      }

      const editProjBtn = ev.target.closest('.open-edit-project-btn');
      if (editProjBtn) {
        ev.stopPropagation();
        openProjectManageModal('EDIT', editProjBtn.getAttribute('data-proj'));
        return;
      }

      const relProjBtn = ev.target.closest('.release-project-btn');
      if (relProjBtn) {
        ev.stopPropagation();
        handleReleaseProject(relProjBtn.getAttribute('data-proj'));
        return;
      }

      const newBtn = ev.target.closest('.quick-new-from-proj');
      if (newBtn) {
        ev.stopPropagation();
        const proj = newBtn.getAttribute('data-proj') || '';
        const code = newBtn.getAttribute('data-code') || '';
        resetFormToCreate({
          creator: state.user ? state.user.username : '',
          source: proj,
          baseCode: code
        });
        switchTab('form');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const jumpBtn = ev.target.closest('.jump-records-by-proj');
      if (jumpBtn) {
        ev.stopPropagation();
        document.getElementById('recFilterSource').value = jumpBtn.getAttribute('data-proj') || '';
        state.recordsPage = 1;
        renderRecordsTable();
        switchTab('records');
        return;
      }

      const projCard = ev.target.closest('.toggle-proj-card');
      if (projCard) {
        const xferBtn = ev.target.closest('.open-internal-transfer-btn');
        if (xferBtn) {
          ev.stopPropagation();
          openInternalTransferModal(xferBtn.getAttribute('data-proj'));
          return;
        }
        const pName = projCard.getAttribute('data-proj');
        state.expandedProjectNames[pName] = !state.expandedProjectNames[pName];
        renderProjectsOverview();
        return;
      }

      const xferBtnOuter = ev.target.closest('.open-internal-transfer-btn');
      if (xferBtnOuter) {
        ev.stopPropagation();
        openInternalTransferModal(xferBtnOuter.getAttribute('data-proj'));
        return;
      }

      const subjRow = ev.target.closest('.toggle-subj-row');
      if (subjRow) {
        const code = subjRow.getAttribute('data-code');
        state.expandedSubjectCodes[code] = !state.expandedSubjectCodes[code];
        renderInternalSubjectsTable();
        return;
      }

      const subSubjRow = ev.target.closest('.toggle-subsidy-subj-row');
      if (subSubjRow) {
        const code = subSubjRow.getAttribute('data-code');
        state.expandedSubjectCodes[code] = !state.expandedSubjectCodes[code];
        renderSubsidyGroups();
      }
    });

    // 重新同步、年度／組別切換、開啟新年度與登出
    document.getElementById('refreshAllBtn').onclick = function () { refreshAllData(false); };
    document.getElementById('logoutBtn').onclick = handleLogout;

    const ctxYrSel = document.getElementById('ctxYearSelect');
    const ctxDpSel = document.getElementById('ctxDeptSelect');
    if (ctxYrSel) {
      ctxYrSel.addEventListener('change', function () {
        const nextYr = ctxYrSel.value;
        const userDept = (state.user && state.user.defaultDept) || '推廣組';
        const avail = (state.databases || []).filter(function (d) { return d.year === nextYr; });
        const bestDept = avail.find(function (d) { return d.dept === state.activeDept; })
          || avail.find(function (d) { return d.dept === userDept; })
          || avail[0];
        state.activeYear = nextYr;
        state.activeDept = bestDept ? bestDept.dept : '';
        resetFormToCreate();
        refreshAllData(false);
      });
    }
    if (ctxDpSel) {
      ctxDpSel.addEventListener('change', function () {
        state.activeDept = ctxDpSel.value;
        resetFormToCreate();
        refreshAllData(false);
      });
    }
    const backHomeBtn = document.getElementById('contextBackToHomeBtn');
    if (backHomeBtn) {
      backHomeBtn.onclick = function () {
        state.activeYear = '';
        state.activeDept = '';
        resetFormToCreate();
        refreshAllData(false);
      };
    }
    const openNyBtn = document.getElementById('openNewYearModalBtn');
    if (openNyBtn) openNyBtn.onclick = openNewYearModal;
    const nyTargetEl = document.getElementById('ny_targetYear');
    if (nyTargetEl) {
      nyTargetEl.addEventListener('input', function () {
        const v = nyTargetEl.value.trim();
        if (/^\d{3}$/.test(v)) {
          document.getElementById('ny_budgetCode').value = v + '-1-0253261100';
        }
      });
    }
    const nyForm = document.getElementById('newYearForm');
    if (nyForm) {
      nyForm.onsubmit = async function (ev) {
        ev.preventDefault();
        const targetYear = document.getElementById('ny_targetYear').value.trim();
        const sourceYear = document.getElementById('ny_sourceYear').value.trim();
        const budgetSubjectCode = document.getElementById('ny_budgetCode').value.trim();
        const depts = Array.from(document.querySelectorAll('.ny-dept-chk:checked')).map(function (c) { return c.value; });
        if (!/^\d{3}$/.test(targetYear)) { showToast('請輸入 3 碼民國新年度（如 117）。', 'error'); return; }
        if (depts.length === 0) { showToast('請至少勾選 1 個組別。', 'error'); return; }

        const btn = document.getElementById('submitNewYearBtn');
        btn.disabled = true;
        setActionOverlay(true, '📅 正在建立 ' + targetYear + ' 年度試算表...', '系統正在為各組建立乾淨的 7 分頁試算表並註冊 ID，請稍候...');
        try {
          const res = await callGasApi('createNewYearWorkbooks', { targetYear, sourceYear, depts, budgetSubjectCode });
          if (!res || !res.success) {
            showToast((res && res.error) || '建立新年度失敗', 'error');
            return;
          }
          if (Array.isArray(res.databases)) state.databases = res.databases;
          renderContextSelectors();
          const box = document.getElementById('ny_resultBox');
          box.innerHTML = '<div class="font-bold">✅ ' + esc(res.message) + '</div>' +
            (res.created || []).map(function (c) {
              return '<div>・' + esc(c.dept) + '（' + c.subjectCount + ' 項）：<a href="' + esc(c.url) + '" target="_blank" class="underline text-blue-700">開啟試算表 ↗</a></div>';
            }).join('');
          box.classList.remove('hidden');
          showToast(res.message, 'success');
        } catch (err) {
          showToast('建立失敗：' + err.message, 'error');
        } finally {
          btn.disabled = false;
          setActionOverlay(false);
        }
      };
    }

    // 表單控制按鈕
    document.getElementById('resetVoucherFormBtn').onclick = function () {
      if (confirm('確定要清空目前表單內容重新填寫嗎？')) resetFormToCreate();
    };
    document.getElementById('cancelEditModeBtn').onclick = function () {
      resetFormToCreate();
      showToast('已取消修改，切回新增模式。', 'info');
    };
    document.getElementById('clearSourceBtn').onclick = function () {
      document.getElementById('f_source').value = '';
      updateFormHintsAndTotals();
    };
    document.getElementById('clearVoucherBaseBtn').onclick = function () {
      setSelectedVoucherBase('');
      updateFormHintsAndTotals();
    };
    document.getElementById('f_summary').addEventListener('input', updateFormHintsAndTotals);
    document.getElementById('stripDuplicatePrefixBtn').onclick = function () {
      const bCode = document.getElementById('f_voucherBaseCode').value.trim();
      const vt = state.voucherTypeMap[bCode];
      const sumEl = document.getElementById('f_summary');
      if (vt && vt.prefix && sumEl.value.trim().indexOf(vt.prefix) === 0) {
        sumEl.value = sumEl.value.trim().slice(vt.prefix.length);
        updateFormHintsAndTotals();
      }
    };

    document.getElementById('f_method').addEventListener('change', updateMethodProcuringHint);
    document.getElementById('methodQuickPills').addEventListener('click', function (ev) {
      const pill = ev.target.closest('.method-pill');
      if (pill) {
        document.getElementById('f_method').value = pill.getAttribute('data-method');
        updateMethodProcuringHint();
      }
    });

    // 點擊專案餘額提示卡內的匡列簽證號晶片
    document.getElementById('projectBalanceHint').addEventListener('click', function (ev) {
      const chip = ev.target.closest('.pick-proj-alloc-chip');
      if (chip) {
        setSelectedVoucherBase(chip.getAttribute('data-code'));
        updateFormHintsAndTotals();
      }
    });

    // 表單區「計畫內勻用」快捷按鈕（超過計畫科目匡列額度時可原地開啟並自動帶入差額）
    document.getElementById('tab-form').addEventListener('click', function (ev) {
      const xferBtn = ev.target.closest('.form-quick-transfer-btn');
      if (!xferBtn) return;
      ev.stopPropagation();
      const proj = xferBtn.getAttribute('data-proj') || '';
      const toCode3 = xferBtn.getAttribute('data-to') || '';
      const amtStr = xferBtn.getAttribute('data-amt') || '';
      openInternalTransferModal(proj, {
        toCode3: toCode3,
        amount: amtStr ? Number(amtStr) : 0
      });
    });

    document.getElementById('addPayeeCardBtn').onclick = function () { addPayeeCard(null); };
    document.getElementById('addPayeeCardBottomBtn').onclick = function () { addPayeeCard(null); };
    document.getElementById('voucherForm').onsubmit = handleFormSubmit;

    // 建立者 (f_creator) 已鎖定唯讀，不需下拉選單

    // --- 經費來源下拉 (f_source) ---
    const srcInput = document.getElementById('f_source');
    const srcDd = document.getElementById('sourceDropdown');
    const syncSourcePrefixToSummary = function (newSrcRaw) {
      const sumEl = document.getElementById('f_summary');
      if (!sumEl) return;
      const newSrc = String(newSrcRaw || '').trim();
      const newPfx = newSrc ? (newSrc + '-') : '';
      const oldPfx = String(state.lastAutoSummaryPrefix || '');
      let curVal = sumEl.value || '';

      if (oldPfx && curVal.indexOf(oldPfx) === 0) {
        curVal = curVal.slice(oldPfx.length);
      }
      if (newPfx) {
        if (!curVal.trim()) {
          sumEl.value = newPfx;
        } else if (curVal.indexOf(newPfx) !== 0) {
          sumEl.value = newPfx + curVal;
        } else {
          sumEl.value = curVal;
        }
      } else if (oldPfx && (sumEl.value || '') === oldPfx) {
        sumEl.value = '';
      }
      state.lastAutoSummaryPrefix = newPfx;
    };
    const showSourceDd = function (kwRaw) {
      const kw = normText(kwRaw);
      const pm = (state.budgetOverview && state.budgetOverview.projectMap) || {};
      const matched = state.expenseSources.filter(function (s) {
        if (!s || s.indexOf('───') !== -1 || s.indexOf('已結案') !== -1) return false;
        const pInfo = pm[s];
        if (pInfo && pInfo.status === '結案') return false;
        return !kw || normText(s).indexOf(kw) !== -1;
      });
      srcDd.innerHTML = matched.map(function (s) {
        const pInfo = pm[s];
        const remBadge = pInfo
          ? '<span class="text-xs font-mono ' + (pInfo.remaining < 0 ? 'text-red-600' : 'text-emerald-700') + '">餘 $' + fmtMoney(pInfo.remaining) + '</span>'
          : '';
        return '<div class="combo-item flex justify-between items-center gap-2" data-val="' + esc(s) + '">' +
          '<span class="truncate">' + esc(s) + '</span>' + remBadge +
        '</div>';
      }).join('') || '<div class="p-2.5 text-xs text-slate-400">無相符的經費來源（可留空或直接輸入）</div>';
      srcDd.classList.remove('hidden');
      srcDd.querySelectorAll('.combo-item').forEach(function (el) {
        el.onmousedown = function (e) {
          e.preventDefault();
          const chosen = el.getAttribute('data-val');
          srcInput.value = chosen;
          srcDd.classList.add('hidden');
          syncSourcePrefixToSummary(chosen);
          updateFormHintsAndTotals();
        };
      });
    };
    srcInput.addEventListener('focus', function () { showSourceDd(srcInput.value); });
    srcInput.addEventListener('input', function () { showSourceDd(srcInput.value); updateFormHintsAndTotals(); });
    srcInput.addEventListener('change', function () { syncSourcePrefixToSummary(srcInput.value); updateFormHintsAndTotals(); });
    srcInput.addEventListener('blur', function () { setTimeout(function () { srcDd.classList.add('hidden'); syncSourcePrefixToSummary(srcInput.value); updateFormHintsAndTotals(); }, 150); });
    document.getElementById('toggleSourceListBtn').onclick = function () {
      if (srcDd.classList.contains('hidden')) { showSourceDd(''); srcInput.focus(); }
      else srcDd.classList.add('hidden');
    };

    // --- 簽證號科目下拉 (f_voucherBaseDisplay) ---
    const vDispInput = document.getElementById('f_voucherBaseDisplay');
    const vHidden = document.getElementById('f_voucherBaseCode');
    const vDd = document.getElementById('voucherDropdown');
    const showVoucherDd = function (kwRaw) {
      const kw = normText(kwRaw);
      const sbm = (state.budgetOverview && state.budgetOverview.subjectBalanceMap) || {};
      const matched = state.voucherTypes.filter(function (vt) {
        if (!kw) return true;
        return normText(vt.short3 + ' ' + vt.baseCode + ' ' + vt.category + ' ' + vt.prefix).indexOf(kw) !== -1;
      });
      vDd.innerHTML = matched.map(function (vt) {
        const sb = sbm[vt.baseCode] || sbm[vt.short3];
        const balBadge = sb
          ? '<span class="text-xs font-mono whitespace-nowrap ' + (sb.balance < 0 ? 'text-red-600' : 'text-emerald-700') + '">餘 $' + fmtMoney(sb.balance) + '</span>'
          : '';
        return '<div class="combo-item flex justify-between items-center gap-2" data-code="' + esc(vt.baseCode) + '">' +
          '<div><strong class="font-mono text-blue-700 mr-1.5">' + esc(vt.short3) + '</strong>' +
          '<span class="text-slate-800">' + esc(vt.prefix || vt.category) + '</span>' +
          '<div class="text-[11px] text-slate-400 font-mono">' + esc(vt.baseCode) + '｜' + esc(vt.category) + '</div></div>' +
          balBadge +
        '</div>';
      }).join('') || '<div class="p-2.5 text-xs text-slate-400">找不到相符的 3 碼簽證號或用途科目</div>';
      vDd.classList.remove('hidden');
      vDd.querySelectorAll('.combo-item').forEach(function (el) {
        el.onmousedown = function (e) {
          e.preventDefault();
          setSelectedVoucherBase(el.getAttribute('data-code'));
          vDd.classList.add('hidden');
          updateFormHintsAndTotals();
        };
      });
    };
    vDispInput.addEventListener('focus', function () {
      showVoucherDd(vHidden.value ? '' : vDispInput.value);
    });
    vDispInput.addEventListener('input', function () {
      vHidden.value = '';
      showVoucherDd(vDispInput.value);
    });
    vDispInput.addEventListener('blur', function () {
      setTimeout(function () {
        vDd.classList.add('hidden');
        if (!vHidden.value && vDispInput.value.trim()) {
          const q = normText(vDispInput.value);
          const exact3 = state.voucherTypes.find(function (vt) { return vt.short3 === q || vt.baseCode === q; });
          if (exact3) {
            setSelectedVoucherBase(exact3.baseCode);
          } else {
            const m = state.voucherTypes.filter(function (vt) {
              return normText(vt.short3 + ' ' + vt.baseCode + ' ' + vt.prefix + ' ' + vt.category).indexOf(q) !== -1;
            });
            if (m.length === 1) setSelectedVoucherBase(m[0].baseCode);
          }
          updateFormHintsAndTotals();
        }
      }, 160);
    });
    document.getElementById('toggleVoucherListBtn').onclick = function () {
      if (vDd.classList.contains('hidden')) { showVoucherDd(''); vDispInput.focus(); }
      else vDd.classList.add('hidden');
    };

    // --- 簽付紀錄查詢頁事件 ---
    ['recFilterStatus', 'recFilterCreator', 'recFilterSource', 'recFilterMethod'].forEach(function (id) {
      document.getElementById(id).onchange = function () {
        state.recordsPage = 1;
        renderRecordsTable();
      };
    });
    document.getElementById('recFilterKeyword').oninput = function () {
      state.recordsPage = 1;
      renderRecordsTable();
    };
    document.getElementById('recResetFilterBtn').onclick = function () {
      document.getElementById('recFilterStatus').value = 'ALL';
      document.getElementById('recFilterCreator').value = '';
      document.getElementById('recFilterSource').value = '';
      document.getElementById('recFilterMethod').value = '';
      document.getElementById('recFilterKeyword').value = '';
      state.recordsPage = 1;
      renderRecordsTable();
    };
    document.getElementById('filterMyRecordsQuickBtn').onclick = function () {
      if (state.user) {
        document.getElementById('recFilterCreator').value = state.user.username;
        state.recordsPage = 1;
        renderRecordsTable();
      }
    };
    document.getElementById('exportCsvBtn').onclick = exportFilteredToCsv;

    // 紀錄與審核表格按鈕委派
    const findVoucherByKey = function (k) {
      return state.vouchers.find(function (v) { return v.groupKey === k; });
    };

    document.getElementById('recordsTbody').addEventListener('click', function (ev) {
      const viewBtn = ev.target.closest('.rec-view-btn');
      if (viewBtn) return openDetailModal(findVoucherByKey(viewBtn.getAttribute('data-key')), false);
      const printBtn = ev.target.closest('.rec-print-btn');
      if (printBtn) return openPrintModal(findVoucherByKey(printBtn.getAttribute('data-key')));
      const cloneBtn = ev.target.closest('.rec-clone-btn');
      if (cloneBtn) return cloneVoucherToForm(findVoucherByKey(cloneBtn.getAttribute('data-key')));
      const editBtn = ev.target.closest('.rec-edit-btn');
      if (editBtn) return loadVoucherIntoEditForm(findVoucherByKey(editBtn.getAttribute('data-key')));
      const delBtn = ev.target.closest('.rec-del-btn');
      if (delBtn) return handleDeleteVoucher(findVoucherByKey(delBtn.getAttribute('data-key')));
    });

    // --- 審核專區事件 ---
    document.getElementById('approveSendDateInput').onchange = updateApproveDatePreview;
    document.getElementById('selectAllPendingCheckbox').onchange = function (ev) {
      const checked = ev.target.checked;
      state.selectedPendingSet = {};
      if (checked) {
        state.vouchers.forEach(function (v) {
          if (!v.isApproved && !v.isBlankSlot) state.selectedPendingSet[v.groupKey] = true;
        });
      }
      renderApprovalTable();
    };
    document.getElementById('batchApproveBtn').onclick = function () {
      const keys = Object.keys(state.selectedPendingSet).filter(function (k) { return state.selectedPendingSet[k]; });
      executeApproveVouchers(keys);
    };
    document.getElementById('approvalTbody').addEventListener('click', function (ev) {
      const viewBtn = ev.target.closest('.rec-view-btn');
      if (viewBtn) return openDetailModal(findVoucherByKey(viewBtn.getAttribute('data-key')), false);
      const appBtn = ev.target.closest('.single-approve-btn');
      if (appBtn) return executeApproveVouchers([appBtn.getAttribute('data-key')]);
    });

    // --- 動支單預覽與採購明細編輯 Modal 事件 ---
    document.getElementById('triggerBrowserPrintBtn').onclick = function () { window.print(); };
    document.getElementById('printTabPreviewBtn').onclick = function () { switchPrintModalTab('preview'); };
    document.getElementById('printTabEditorBtn').onclick = function () { switchPrintModalTab('editor'); };
    document.getElementById('applyAndPreviewPrintBtn').onclick = function () { switchPrintModalTab('preview'); };

    document.getElementById('addPurchaseItemBtn').onclick = function () {
      state.currentPrintDetails.items.push({ name: '', spec: '', qty: '', unit: '', unitPrice: '', totalPrice: '', note: '' });
      renderPurchaseItemsEditor();
      renderPrintPaper();
    };
    document.getElementById('quickFillItemFromSummaryBtn').onclick = function () {
      const v = state.currentPrintVoucher;
      if (v) applyQuickPurchaseItem(v.summary || '');
    };
    document.getElementById('quickFillReceiptDetailBtn').onclick = function () {
      applyQuickPurchaseItem('詳如單據明細');
    };
    document.getElementById('quickFillAttachDetailBtn').onclick = function () {
      applyQuickPurchaseItem('詳如附件明細');
    };
    document.getElementById('clearPurchaseItemsBtn').onclick = function () {
      state.currentPrintDetails.items = [];
      renderPurchaseItemsEditor();
      renderPrintPaper();
    };

    document.getElementById('purchaseItemsEditorTbody').addEventListener('input', function (ev) {
      const inp = ev.target.closest('.pd-item-field');
      if (!inp) return;
      const tr = inp.closest('tr');
      const idx = Number(tr.getAttribute('data-idx'));
      const field = inp.getAttribute('data-field');
      const item = state.currentPrintDetails.items[idx];
      if (!item) return;

      item[field] = inp.value;
      if (field === 'qty' || field === 'unitPrice') {
        const q = Number(String(item.qty || '').replace(/,/g, '').trim());
        const up = Number(String(item.unitPrice || '').replace(/,/g, '').trim());
        if (String(item.qty || '').trim() !== '' && String(item.unitPrice || '').trim() !== '' && !isNaN(q) && !isNaN(up)) {
          const calc = Math.round(q * up);
          item.totalPrice = String(calc);
          const tpInput = tr.querySelector('input[data-field="totalPrice"]');
          if (tpInput) tpInput.value = item.totalPrice;
        }
      }
      updatePurchaseEditorBadges(state.currentPrintVoucher);
      renderPrintPaper();
    });

    document.getElementById('purchaseItemsEditorTbody').addEventListener('click', function (ev) {
      const delBtn = ev.target.closest('.pd-del-item');
      if (!delBtn) return;
      const idx = Number(delBtn.getAttribute('data-idx'));
      state.currentPrintDetails.items.splice(idx, 1);
      renderPurchaseItemsEditor();
      renderPrintPaper();
    });

    const mChkBind = document.getElementById('f_manualVoucherEnable');
    const mBoxBind = document.getElementById('manualVoucherCodeInputBox');
    const mInpBind = document.getElementById('f_customVoucherCode');
    if (mChkBind && mBoxBind) {
      mChkBind.addEventListener('change', function () {
        mBoxBind.classList.toggle('hidden', !mChkBind.checked);
        if (mChkBind.checked && mInpBind) {
          updateManualVoucherPreview();
          mInpBind.focus();
        }
      });
    }
    if (mInpBind) {
      mInpBind.addEventListener('input', updateManualVoucherPreview);
    }

    const pdReasonEl = document.getElementById('pd_reason');
    if (pdReasonEl) {
      pdReasonEl.addEventListener('input', function (ev) {
        state.currentPrintDetails.reason = ev.target.value;
        renderPrintPaper();
      });
    }
    const pdSlashLowerEl = document.getElementById('pd_slashLower');
    if (pdSlashLowerEl) {
      pdSlashLowerEl.addEventListener('change', function (ev) {
        state.currentPrintDetails.slashLower = Boolean(ev.target.checked);
        renderPrintPaper();
      });
    }
    const pdSlashInspectEl = document.getElementById('pd_slashInspect');
    if (pdSlashInspectEl) {
      pdSlashInspectEl.addEventListener('change', function (ev) {
        state.currentPrintDetails.slashInspect = Boolean(ev.target.checked);
        renderPrintPaper();
      });
    }

    // --- 加減簽／支出收回分頁事件 ---
    const asDateEl = document.getElementById('as_date');
    if (asDateEl && !asDateEl.value) asDateEl.value = todayIso();
    const asSingleBtn = document.getElementById('addSubModeSingleBtn');
    const asTransferBtn = document.getElementById('addSubModeTransferBtn');
    const asBatchBtn = document.getElementById('addSubModeBatchBtn');
    if (asSingleBtn && asTransferBtn) {
      asSingleBtn.onclick = function () { setAddSubMode('SINGLE'); };
      asTransferBtn.onclick = function () { setAddSubMode('TRANSFER'); };
    }
    if (asBatchBtn) {
      asBatchBtn.onclick = function () { setAddSubMode('BATCH'); };
    }
    const asBatchAddBtn = document.getElementById('as_batchAddRowBtn');
    if (asBatchAddBtn) asBatchAddBtn.onclick = function () { addAddSubBatchRow('減簽'); };
    const asBatchAdd5Btn = document.getElementById('as_batchAdd5RowsBtn');
    if (asBatchAdd5Btn) {
      asBatchAdd5Btn.onclick = function () {
        for (let i = 0; i < 5; i++) addAddSubBatchRow(i % 2 === 0 ? '減簽' : '加簽');
      };
    }
    const asBatchBalChk = document.getElementById('as_batchRequireBalance');
    if (asBatchBalChk) asBatchBalChk.onchange = updateAddSubBatchSummary;
    ['as_method', 'as_code3', 'as_customCode', 'as_fromCode3', 'as_fromCustomCode', 'as_toCode3', 'as_toCustomCode'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('change', updateAddSubCodePreview);
        el.addEventListener('input', updateAddSubCodePreview);
      }
    });
    const asForm = document.getElementById('addSubForm');
    if (asForm) asForm.onsubmit = handleAddSubSubmit;
    const asFilterMethod = document.getElementById('asFilterMethod');
    const asFilterKw = document.getElementById('asFilterKeyword');
    if (asFilterMethod) asFilterMethod.onchange = renderAddSubTable;
    if (asFilterKw) asFilterKw.oninput = renderAddSubTable;
    const asTbody = document.getElementById('addSubTbody');
    if (asTbody) {
      asTbody.addEventListener('click', function (ev) {
        const delBtn = ev.target.closest('.as-del-btn');
        if (!delBtn) return;
        const rowNum = Number(delBtn.getAttribute('data-row'));
        const code = delBtn.getAttribute('data-code') || '';
        const method = delBtn.getAttribute('data-method') || '';
        const rec = state.addSubRecords.find(function (r) {
          return Number(r.sheetRow) === rowNum && r.code === code && r.method === method;
        });
        if (rec) handleDeleteAddSub(rec);
      });
    }

    // --- 計畫內經費勻用與歷史紀錄事件 ---
    const openItHistBtn = document.getElementById('openInternalTransferHistoryBtn');
    if (openItHistBtn) {
      openItHistBtn.onclick = function () {
        renderInternalTransferHistory();
        openModal('internalTransferHistoryModal');
      };
    }
    const itHistKw = document.getElementById('itHistoryFilterKeyword');
    if (itHistKw) itHistKw.oninput = renderInternalTransferHistory;
    ['it_fromCode3', 'it_toCode3', 'it_amount'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('change', updateInternalTransferPreview);
        el.addEventListener('input', updateInternalTransferPreview);
      }
    });
    const itForm = document.getElementById('internalTransferForm');
    if (itForm) itForm.onsubmit = handleInternalTransferSubmit;

    // --- 雲端暫存受款人口袋事件 ---
    const openTempBtn = document.getElementById('openTempPayeesModalBtn');
    if (openTempBtn) {
      openTempBtn.onclick = function () {
        state.activeTempTargetCardId = '';
        renderTempPayeesModal();
        openModal('tempPayeesModal');
        refreshTempPayeesFromCloud();
      };
    }
    const tempSearchInp = document.getElementById('tempPayeeSearchInput');
    if (tempSearchInp) tempSearchInp.oninput = renderTempPayeesModal;

    // --- 關閉 Modal 通用處理 ---
    document.querySelectorAll('.close-modal-btn').forEach(function (btn) {
      btn.onclick = function () { closeModal(btn.getAttribute('data-close')); };
    });
    ['detailModal', 'printModal', 'internalTransferModal', 'internalTransferHistoryModal', 'tempPayeesModal'].forEach(function (mid) {
      const backdrop = document.getElementById(mid);
      if (backdrop) {
        backdrop.addEventListener('click', function (ev) {
          if (ev.target === backdrop) closeModal(mid);
        });
      }
    });
  }

  // =========================================================================
  // --- 雲端暫存受款人口袋（購物車模式，PropertiesService 個人雲端同步） ---
  // =========================================================================

  function updateTempPayeeBadge() {
    const el = document.getElementById('tempPayeesCountBadge');
    if (el) el.textContent = (state.tempPayees || []).length;
  }

  function extractPayeeDataFromCard(card) {
    const hasProfile = card.querySelector('.py-has-profile').value.trim() || '否';
    let payeeName = card.querySelector('.py-name').value.trim();
    if (hasProfile === POST_OFFICE_PAYEE && payeeName && !payeeName.endsWith('代墊')) {
      payeeName += '代墊';
    }
    return {
      hasProfile: hasProfile,
      payeeName: payeeName,
      taxOrId: card.querySelector('.py-taxid').value.trim().toUpperCase(),
      phone: card.querySelector('.py-phone').value.trim(),
      payeeEmail: card.querySelector('.py-email').value.trim(),
      address: card.querySelector('.py-address').value.trim(),
      bankBranch: card.querySelector('.py-bank').value.trim(),
      accountName: payeeName,
      accountNo: card.querySelector('.py-accno').value.replace(/[\s\-]/g, '').trim(),
      noteType: (card.querySelector('.py-notetype') && card.querySelector('.py-notetype').value) || '統一發票',
      noteOther: (card.querySelector('.py-noteother') && card.querySelector('.py-noteother').value.trim()) || ''
    };
  }

  function applyTempPayeeToCard(card, tp) {
    if (!card || !tp) return;
    card.querySelector('.py-has-profile').value = tp.hasProfile || '否';
    card.querySelector('.py-name').value = tp.payeeName || '';
    card.querySelector('.py-taxid').value = tp.taxOrId || '';
    card.querySelector('.py-phone').value = tp.phone || '';
    card.querySelector('.py-email').value = tp.payeeEmail || '';
    card.querySelector('.py-address').value = tp.address || '';
    card.querySelector('.py-bank').value = tp.bankBranch || '';
    card.querySelector('.py-accname').value = tp.payeeName || '';
    card.querySelector('.py-accno').value = tp.accountNo || '';
    const ntSel = card.querySelector('.py-notetype');
    if (ntSel && tp.noteType) ntSel.value = tp.noteType;
    const noInp = card.querySelector('.py-noteother');
    if (noInp) noInp.value = tp.noteOther || '';
    refreshPayeeCardModeUI(card, Boolean(tp.bankBranch || tp.accountNo || tp.taxOrId));
    refreshPayeeNoteUI(card);
    updateFormHintsAndTotals();
  }

  async function saveCardToTempPayees(card) {
    const payee = extractPayeeDataFromCard(card);
    if (!payee.payeeName) {
      showToast('請先填寫「受款人名稱」後再存入暫存口袋！', 'warn');
      card.querySelector('.py-name').focus();
      return;
    }
    if (isTrialUser()) {
      const localItem = Object.assign({ id: 'tp_sim_' + Date.now(), updatedAt: todayIso() + ' (模擬)' }, payee);
      state.tempPayees = (state.tempPayees || []).filter(function (ex) {
        return !(ex.payeeName === localItem.payeeName && ex.accountNo === localItem.accountNo && ex.hasProfile === localItem.hasProfile);
      });
      state.tempPayees.unshift(localItem);
      updateTempPayeeBadge();
      showToast('🧪 [體驗模式] 已模擬存入暫存口袋：「' + payee.payeeName + '」（不會寫入雲端）。', 'success');
      return;
    }
    if (state.isBusy) return;
    setActionOverlay(true, '正在存入雲端暫存受款人口袋...', '同步儲存至您的個人雲端設定，不佔用試算表空間。');
    try {
      const res = await callGasApi('saveTempPayee', { payee: payee });
      if (!res || !res.success) {
        showToast((res && res.error) || '暫存失敗', 'error');
        return;
      }
      state.tempPayees = res.tempPayees || [];
      updateTempPayeeBadge();
      showToast(res.message || '已存入雲端暫存受款人口袋！', 'success');
    } catch (err) {
      showToast('連線失敗：' + err.message, 'error');
    } finally {
      setActionOverlay(false);
    }
  }

  async function deleteTempPayeeById(id) {
    if (!id) return;
    const target = (state.tempPayees || []).find(function (x) { return x.id === id; });
    if (!confirm('確定要從暫存口袋移除「' + (target ? target.payeeName : '') + '」嗎？')) return;
    if (isTrialUser()) {
      state.tempPayees = (state.tempPayees || []).filter(function (x) { return x.id !== id; });
      updateTempPayeeBadge();
      renderTempPayeesModal();
      showToast('🧪 [體驗模式] 已移除模擬暫存受款人。', 'info');
      return;
    }
    if (state.isBusy) return;
    setActionOverlay(true, '正在移除暫存受款人...', '正在更新您的雲端暫存口袋...');
    try {
      const res = await callGasApi('deleteTempPayee', { id: id });
      if (!res || !res.success) {
        showToast((res && res.error) || '移除失敗', 'error');
        return;
      }
      state.tempPayees = res.tempPayees || [];
      updateTempPayeeBadge();
      renderTempPayeesModal();
      showToast(res.message || '已移除暫存受款人。', 'success');
    } catch (err) {
      showToast('連線失敗：' + err.message, 'error');
    } finally {
      setActionOverlay(false);
    }
  }

  async function refreshTempPayeesFromCloud() {
    try {
      const res = await callGasApi('getTempPayees', {});
      if (res && res.success && Array.isArray(res.tempPayees)) {
        state.tempPayees = res.tempPayees;
        renderTempPayeesModal();
      }
    } catch (e) {}
  }

  function renderTempPayeesModal() {
    const container = document.getElementById('tempPayeesListContainer');
    if (!container) return;
    updateTempPayeeBadge();
    const kw = normText((document.getElementById('tempPayeeSearchInput') && document.getElementById('tempPayeeSearchInput').value) || '');
    const list = (state.tempPayees || []).filter(function (tp) {
      if (!kw) return true;
      return normText((tp.payeeName || '') + ' ' + (tp.hasProfile || '') + ' ' + (tp.bankBranch || '') + ' ' + (tp.accountNo || '') + ' ' + (tp.taxOrId || '')).indexOf(kw) !== -1;
    });

    if (list.length === 0) {
      container.innerHTML = '<div class="text-center py-10 text-slate-400 text-sm">' +
        ((state.tempPayees || []).length === 0
          ? '目前暫存口袋尚無資料。在表單受款人卡片按「⭐ 存至暫存」或勾選送出時一併存入即可！'
          : '找不到符合關鍵字的暫存受款人') +
        '</div>';
      return;
    }

    container.innerHTML = list.map(function (tp) {
      const modeTag = tp.hasProfile === POST_OFFICE_PAYEE
        ? '<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800">📮 郵局代墊</span>'
        : (tp.hasProfile && tp.hasProfile !== '否'
          ? '<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-800">🏢 已建檔</span>'
          : '<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-900">👤 未建檔</span>');
      return '<div class="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-indigo-300 flex flex-wrap items-center justify-between gap-3">' +
        '<div class="space-y-1 min-w-[200px] flex-1">' +
          '<div class="flex flex-wrap items-center gap-2">' +
            '<span class="font-bold text-slate-800 text-sm">' + esc(tp.payeeName) + '</span>' +
            modeTag +
            (tp.updatedAt ? '<span class="text-[11px] text-slate-400">' + esc(tp.updatedAt) + '</span>' : '') +
          '</div>' +
          '<div class="text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">' +
            (tp.bankBranch ? '<span>銀行：' + esc(tp.bankBranch) + '</span>' : '') +
            (tp.accountNo ? '<span class="font-mono">帳號：' + esc(tp.accountNo) + '</span>' : '') +
            (tp.taxOrId ? '<span class="font-mono">統編/證號：' + esc(tp.taxOrId) + '</span>' : '') +
            (tp.phone ? '<span>電話：' + esc(tp.phone) + '</span>' : '') +
          '</div>' +
        '</div>' +
        '<div class="flex items-center gap-1.5">' +
          '<button type="button" class="tp-use-btn px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm" data-id="' + esc(tp.id) + '">📥 帶入表單</button>' +
          '<button type="button" class="tp-del-btn px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-semibold" data-id="' + esc(tp.id) + '">🗑️ 刪除</button>' +
        '</div>' +
      '</div>';
    }).join('');

    container.querySelectorAll('.tp-use-btn').forEach(function (btn) {
      btn.onclick = function () {
        const tp = (state.tempPayees || []).find(function (x) { return x.id === btn.getAttribute('data-id'); });
        if (!tp) return;
        let targetCard = state.activeTempTargetCardId ? document.getElementById(state.activeTempTargetCardId) : null;
        if (!targetCard) {
          const cards = document.querySelectorAll('#payeesContainer .payee-card');
          targetCard = Array.from(cards).find(function (c) { return !c.querySelector('.py-name').value.trim(); }) || null;
        }
        if (targetCard) {
          applyTempPayeeToCard(targetCard, tp);
        } else {
          addPayeeCard(Object.assign({}, tp, { amount: '' }));
        }
        state.activeTempTargetCardId = '';
        closeModal('tempPayeesModal');
        showToast('已帶入暫存受款人「' + tp.payeeName + '」（暫存清單仍保留可重複使用）！', 'success');
      };
    });

    container.querySelectorAll('.tp-del-btn').forEach(function (btn) {
      btn.onclick = function () {
        deleteTempPayeeById(btn.getAttribute('data-id'));
      };
    });
  }

  // =========================================================================
  // --- 分頁 5：⚖️ 加減簽／支出收回管理（管理員／審核者專用） ---
  // =========================================================================

  function getAddSubSubjectOptionsHtml() {
    const sbm = (state.budgetOverview && state.budgetOverview.subjectBalanceMap) || {};
    const isCtrlOnly = isProjectController() && !isReviewer() && !isTrialUser();
    const managedSet = isCtrlOnly ? getManagedCode3Set() : null;
    const list = state.voucherTypes.filter(function (vt) {
      return !isCtrlOnly || (managedSet && managedSet[vt.short3]);
    });
    return '<option value="">-- 請選擇科目 --</option>' + list.map(function (vt) {
      const sb = sbm[vt.baseCode] || sbm[vt.short3];
      const door = (sb && sb.budgetDoor) ? ('[' + sb.budgetDoor + '] ') : '';
      const balStr = sb ? ('（餘額 $' + fmtMoney(sb.balance) + '）') : '';
      return '<option value="' + esc(vt.short3) + '">' + esc(door + vt.short3 + ' - ' + (vt.prefix || vt.category) + balStr) + '</option>';
    }).join('');
  }

  function addAddSubBatchRow(defaultMethod) {
    const wrap = document.getElementById('as_batchRows');
    if (!wrap) return;
    const row = document.createElement('div');
    row.className = 'as-batch-row grid grid-cols-12 gap-2 items-center p-2 rounded-lg bg-white border border-violet-200';
    row.innerHTML =
      '<div class="col-span-12 sm:col-span-6">' +
        '<select class="form-select as-b-code3 text-xs py-1.5">' + getAddSubSubjectOptionsHtml() + '</select>' +
      '</div>' +
      '<div class="col-span-4 sm:col-span-2">' +
        '<select class="form-select as-b-method text-xs font-bold py-1.5">' +
          '<option value="加簽">➕ 加簽</option>' +
          '<option value="減簽">➖ 減簽</option>' +
        '</select>' +
      '</div>' +
      '<div class="col-span-5 sm:col-span-2">' +
        '<input type="number" min="1" step="1" class="form-input as-b-amt text-xs font-mono font-bold text-right py-1.5" placeholder="金額" />' +
      '</div>' +
      '<div class="col-span-2 sm:col-span-1 text-center font-mono text-[11px] font-bold text-violet-700 as-b-preview">-</div>' +
      '<div class="col-span-1 text-center">' +
        '<button type="button" class="as-b-del px-2 py-1 rounded bg-slate-100 hover:bg-red-50 text-slate-500 hover:text-red-700 text-xs font-bold" title="移除此列">✕</button>' +
      '</div>';
    const mSel = row.querySelector('.as-b-method');
    if (mSel && (defaultMethod === '加簽' || defaultMethod === '減簽')) mSel.value = defaultMethod;
    const codeSel = row.querySelector('.as-b-code3');
    enhanceSelectToSmartCombo(codeSel, '輸入 3 碼或關鍵字...');
    codeSel.addEventListener('change', updateAddSubBatchSummary);
    row.querySelector('.as-b-method').addEventListener('change', updateAddSubBatchSummary);
    row.querySelector('.as-b-amt').addEventListener('input', updateAddSubBatchSummary);
    row.querySelector('.as-b-del').addEventListener('click', function () {
      row.remove();
      updateAddSubBatchSummary();
    });
    wrap.appendChild(row);
    updateAddSubBatchSummary();
  }

  function updateAddSubBatchSummary() {
    const bar = document.getElementById('as_batchSummaryBar');
    const balChk = document.getElementById('as_batchRequireBalance');
    const requireBal = balChk ? Boolean(balChk.checked) : true;
    const sbm = (state.budgetOverview && state.budgetOverview.subjectBalanceMap) || {};
    const rows = Array.from(document.querySelectorAll('#as_batchRows .as-batch-row'));

    let sumAdd = 0, sumSub = 0, curNet = 0, capNet = 0, validCnt = 0;
    const seqOffset = {};
    rows.forEach(function (r) {
      const c3 = r.querySelector('.as-b-code3').value;
      const mth = r.querySelector('.as-b-method').value;
      const amt = Math.round(Number(r.querySelector('.as-b-amt').value || 0));
      const prevEl = r.querySelector('.as-b-preview');

      if (c3) {
        const baseNext = Number(state.nextAddSub2Map[c3] || '1');
        const usedOff = seqOffset[c3] || 0;
        const seqNum = baseNext + usedOff;
        seqOffset[c3] = usedOff + 1;
        if (prevEl) prevEl.textContent = c3 + String(seqNum).padStart(2, '0');
        if (amt > 0) {
          validCnt++;
          const signed = mth === '加簽' ? amt : -amt;
          if (mth === '加簽') sumAdd += amt;
          else sumSub += amt;
          const vt = state.voucherTypeMap[c3] || {};
          const sb = (vt.baseCode && sbm[vt.baseCode]) || sbm[c3] || {};
          if (sb.budgetDoor === '資本門') capNet += signed;
          else curNet += signed;
        }
      } else if (prevEl) {
        prevEl.textContent = '-';
      }
    });

    if (!bar) return;
    const net = sumAdd - sumSub;
    let statusBadge = '';
    if (validCnt === 0) {
      statusBadge = '<span class="text-slate-500">尚未填寫有效項目</span>';
    } else if (requireBal) {
      if (net === 0 && curNet === 0 && capNet === 0) {
        statusBadge = '<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">✅ 已平衡（$0）</span>';
      } else if (net === 0 && (curNet !== 0 || capNet !== 0)) {
        statusBadge = '<span class="px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-bold">⛔ 跨門不平衡（經常 ' + (curNet > 0 ? '+' : '') + '$' + fmtMoney(curNet) + '／資本 ' + (capNet > 0 ? '+' : '') + '$' + fmtMoney(capNet) + '）</span>';
      } else {
        statusBadge = '<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">⚠️ 差額 ' + (net > 0 ? '+' : '') + '$' + fmtMoney(net) + '（尚未歸零）</span>';
      }
    } else {
      statusBadge = '<span class="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-bold">淨額 ' + (net > 0 ? '+' : '') + '$' + fmtMoney(net) + '（已關閉平衡檢核）</span>';
    }

    bar.innerHTML =
      '<span>有效筆數：<strong>' + validCnt + '</strong></span>' +
      '<span class="text-emerald-700">加簽：<strong>+$' + fmtMoney(sumAdd) + '</strong></span>' +
      '<span class="text-amber-700">減簽：<strong>-$' + fmtMoney(sumSub) + '</strong></span>' +
      statusBadge;
  }

  function setAddSubMode(mode) {
    state.addSubMode = (mode === 'TRANSFER' || mode === 'BATCH') ? mode : 'SINGLE';
    const isXfer = state.addSubMode === 'TRANSFER';
    const isBatch = state.addSubMode === 'BATCH';
    const singleBtn = document.getElementById('addSubModeSingleBtn');
    const xferBtn = document.getElementById('addSubModeTransferBtn');
    const batchBtn = document.getElementById('addSubModeBatchBtn');
    const singleBox = document.getElementById('addSubSingleFields');
    const xferBox = document.getElementById('addSubTransferFields');
    const batchBox = document.getElementById('addSubBatchFields');
    const commonAmtSource = document.getElementById('addSubCommonAmtSourceRow');
    const commonDesc = document.getElementById('addSubCommonDescRow');
    const submitBtn = document.getElementById('as_submitBtn');

    if (singleBox) singleBox.classList.toggle('hidden', isXfer || isBatch);
    if (xferBox) xferBox.classList.toggle('hidden', !isXfer);
    if (batchBox) batchBox.classList.toggle('hidden', !isBatch);
    if (commonAmtSource) commonAmtSource.classList.toggle('hidden', isBatch);
    if (commonDesc) commonDesc.classList.toggle('hidden', isBatch);

    const idleCls = 'px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-bold text-slate-700 hover:bg-white';
    if (singleBtn) singleBtn.className = (!isXfer && !isBatch) ? 'px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-bold bg-blue-600 text-white' : idleCls;
    if (xferBtn) xferBtn.className = isXfer ? 'px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-bold bg-indigo-600 text-white' : idleCls;
    if (batchBtn) batchBtn.className = isBatch ? 'px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-bold bg-violet-700 text-white' : idleCls;
    if (submitBtn) {
      submitBtn.textContent = isBatch ? '📦 批次寫入「加減簽」' : '💾 送出寫入「加減簽」';
    }
    if (isBatch) {
      const wrap = document.getElementById('as_batchRows');
      if (wrap && wrap.children.length === 0) {
        addAddSubBatchRow('減簽');
        addAddSubBatchRow('加簽');
      } else {
        updateAddSubBatchSummary();
      }
    }
    updateAddSubCodePreview();
  }

  function populateAddSubSubjectSelects() {
    const sbm = (state.budgetOverview && state.budgetOverview.subjectBalanceMap) || {};
    const options = state.voucherTypes.map(function (vt) {
      const sb = sbm[vt.baseCode] || sbm[vt.short3];
      const balStr = sb ? ('（目前餘額 $' + fmtMoney(sb.balance) + '）') : '';
      return '<option value="' + esc(vt.short3) + '">' + esc(vt.short3 + ' - ' + (vt.prefix || vt.category) + balStr) + '</option>';
    }).join('');
    ['as_code3', 'as_fromCode3', 'as_toCode3'].forEach(function (id) {
      const sel = document.getElementById(id);
      if (!sel) return;
      const prev = sel.value;
      sel.innerHTML = options;
      if (prev && Array.from(sel.options).some(function (o) { return o.value === prev; })) {
        sel.value = prev;
      }
      enhanceSelectToSmartCombo(sel, '輸入 3 碼（如 135）或關鍵字搜尋科目...');
      syncSmartComboDisplay(sel);
    });
  }

  function previewNextAddSubCode(code3, method) {
    if (!code3) return '-';
    if (method === '收回') {
      const vt = state.voucherTypeMap[code3];
      if (vt && vt.baseCode && state.nextSerialMap[vt.baseCode]) {
        return code3 + state.nextSerialMap[vt.baseCode] + '（與簽付池共用）';
      }
      return code3 + '001（與簽付池共用）';
    }
    const next2 = state.nextAddSub2Map[code3] || '01';
    return code3 + next2;
  }

  function updateAddSubCodePreview() {
    const c3 = (document.getElementById('as_code3') && document.getElementById('as_code3').value) || '';
    const mth = (document.getElementById('as_method') && document.getElementById('as_method').value) || '加簽';
    const custom = (document.getElementById('as_customCode') && document.getElementById('as_customCode').value.trim()) || '';
    const prevEl = document.getElementById('as_codePreview');
    if (prevEl) {
      prevEl.textContent = custom
        ? ('將使用手動輸入號碼：' + custom + (mth === '收回' ? '（會驗證不與簽付號重複）' : ''))
        : ('自動預覽配號：' + previewNextAddSubCode(c3, mth));
      prevEl.className = 'text-[11px] font-semibold mt-1 ' + (mth === '收回' ? 'text-indigo-700' : 'text-blue-700');
    }
    const fromC3 = (document.getElementById('as_fromCode3') && document.getElementById('as_fromCode3').value) || '';
    const fromCus = (document.getElementById('as_fromCustomCode') && document.getElementById('as_fromCustomCode').value.trim()) || '';
    const fromPrev = document.getElementById('as_fromPreview');
    if (fromPrev) fromPrev.textContent = fromCus || previewNextAddSubCode(fromC3, '減簽');

    const toC3 = (document.getElementById('as_toCode3') && document.getElementById('as_toCode3').value) || '';
    const toCus = (document.getElementById('as_toCustomCode') && document.getElementById('as_toCustomCode').value.trim()) || '';
    const toPrev = document.getElementById('as_toPreview');
    if (toPrev) toPrev.textContent = toCus || previewNextAddSubCode(toC3, '加簽');
  }

  function renderAddSubTab() {
    if (!document.getElementById('tab-addsub')) return;
    populateAddSubSubjectSelects();
    const dEl = document.getElementById('as_date');
    if (dEl && !dEl.value) dEl.value = todayIso();
    // 同步更新批次列內下拉選單（保留已選值）
    const batchOptHtml = getAddSubSubjectOptionsHtml();
    document.querySelectorAll('#as_batchRows .as-b-code3').forEach(function (sel) {
      const prev = sel.value;
      sel.innerHTML = batchOptHtml;
      if (prev && Array.from(sel.options).some(function (o) { return o.value === prev; })) sel.value = prev;
      enhanceSelectToSmartCombo(sel, '輸入 3 碼或關鍵字...');
      syncSmartComboDisplay(sel);
    });
    updateAddSubBatchSummary();
    updateAddSubCodePreview();
    renderAddSubTable();
  }

  function renderAddSubTable() {
    const tbody = document.getElementById('addSubTbody');
    const sumBar = document.getElementById('asSummaryBar');
    if (!tbody) return;
    const fMethod = (document.getElementById('asFilterMethod') && document.getElementById('asFilterMethod').value) || 'ALL';
    const kw = normText((document.getElementById('asFilterKeyword') && document.getElementById('asFilterKeyword').value) || '');

    const filtered = (state.addSubRecords || []).filter(function (r) {
      if (fMethod !== 'ALL' && r.method !== fMethod) return false;
      if (kw) {
        const hay = normText(r.code + ' ' + r.code3 + ' ' + r.subjectName + ' ' + r.purpose + ' ' + r.note + ' ' + r.source + ' ' + r.method);
        if (hay.indexOf(kw) === -1) return false;
      }
      return true;
    });

    let sumAdd = 0, sumRed = 0, sumRec = 0;
    filtered.forEach(function (r) {
      if (r.method === '加簽') sumAdd += r.amount;
      else if (r.method === '減簽') sumRed += r.amount;
      else if (r.method === '收回') sumRec += r.amount;
    });
    if (sumBar) {
      sumBar.innerHTML =
        '<span>共 <strong>' + filtered.length + '</strong> 筆</span>' +
        '<span class="text-emerald-700">加簽 +$' + fmtMoney(sumAdd) + '</span>' +
        '<span class="text-amber-700">減簽 -$' + fmtMoney(sumRed) + '</span>' +
        '<span class="text-indigo-700">收回 +$' + fmtMoney(sumRec) + '</span>';
    }

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="py-10 text-center text-slate-400">無相符的加減簽／支出收回紀錄</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.slice(0, 200).map(function (r) {
      const mBadge = r.method === '加簽'
        ? '<span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">➕ 加簽</span>'
        : (r.method === '減簽'
          ? '<span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">➖ 減簽</span>'
          : '<span class="px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800">↩️ 收回</span>');
      const details = [
        r.source ? ('來源：' + r.source) : '',
        r.purpose || '',
        r.note ? ('備註：' + r.note) : ''
      ].filter(Boolean).join(' ｜ ');

      return (
        '<tr class="hover:bg-slate-50">' +
          '<td class="py-2.5 px-3 whitespace-nowrap text-xs text-slate-600">' + esc(r.dateDisplay || r.dateIso || '-') + '</td>' +
          '<td class="py-2.5 px-3 whitespace-nowrap">' + mBadge + '</td>' +
          '<td class="py-2.5 px-3 font-mono font-bold text-blue-800 whitespace-nowrap">' + esc(r.code || '-') + '</td>' +
          '<td class="py-2.5 px-3 text-xs"><strong class="font-mono text-slate-700">' + esc(r.code3) + '</strong> ' + esc(r.subjectName || '') + '</td>' +
          '<td class="py-2.5 px-3 text-right font-mono font-bold whitespace-nowrap">$' + fmtMoney(r.amount) + '</td>' +
          '<td class="py-2.5 px-3 text-xs text-slate-600">' + esc(details || '-') + '</td>' +
          '<td class="py-2.5 px-3 text-center whitespace-nowrap">' +
            '<button type="button" class="as-del-btn px-2 py-1 rounded bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-semibold" data-row="' + esc(r.sheetRow) + '" data-code="' + esc(r.code) + '" data-method="' + esc(r.method) + '">🗑️ 刪除</button>' +
          '</td>' +
        '</tr>'
      );
    }).join('');
  }

  async function handleAddSubSubmit(ev) {
    ev.preventDefault();
    if (!isReviewer() && !isProjectController() && !isTrialUser()) {
      showToast('僅管理員、審核者或計畫預控可操作加減簽／支出收回！', 'error');
      return;
    }
    const mode = state.addSubMode || 'SINGLE';
    const date = (document.getElementById('as_date').value || todayIso()).trim();

    if (mode === 'BATCH') {
      const requireBalance = Boolean(document.getElementById('as_batchRequireBalance') && document.getElementById('as_batchRequireBalance').checked);
      const rowEls = Array.from(document.querySelectorAll('#as_batchRows .as-batch-row'));
      const batchItems = [];
      for (let i = 0; i < rowEls.length; i++) {
        const r = rowEls[i];
        const c3 = r.querySelector('.as-b-code3').value;
        const mth = r.querySelector('.as-b-method').value;
        const amt = Math.round(Number(r.querySelector('.as-b-amt').value || 0));
        if (!c3 && (!amt || amt <= 0)) continue;
        if (!c3) {
          showToast('第 ' + (i + 1) + ' 列：請選擇簽證號科目！', 'error');
          return;
        }
        if (!amt || amt <= 0) {
          showToast('第 ' + (i + 1) + ' 列：金額必須為大於 0 的正整數！', 'error');
          r.querySelector('.as-b-amt').focus();
          return;
        }
        batchItems.push({ code3: c3, method: mth, amount: amt });
      }
      if (batchItems.length === 0) {
        showToast('請至少填寫 1 筆有效的批次加減簽項目。', 'error');
        return;
      }
      let sumAdd = 0, sumSub = 0, curNet = 0, capNet = 0;
      const sbm = (state.budgetOverview && state.budgetOverview.subjectBalanceMap) || {};
      batchItems.forEach(function (it) {
        const signed = it.method === '加簽' ? it.amount : -it.amount;
        if (it.method === '加簽') sumAdd += it.amount;
        else sumSub += it.amount;
        const vt = state.voucherTypeMap[it.code3] || {};
        const sb = (vt.baseCode && sbm[vt.baseCode]) || sbm[it.code3] || {};
        if (sb.budgetDoor === '資本門') capNet += signed;
        else curNet += signed;
      });
      if (requireBalance) {
        if (sumAdd - sumSub !== 0) {
          showToast('⚖️ 尚未平衡！目前加簽 $' + fmtMoney(sumAdd) + '、減簽 $' + fmtMoney(sumSub) + '，淨額 ' + ((sumAdd - sumSub) > 0 ? '+' : '') + '$' + fmtMoney(sumAdd - sumSub) + '（若要釋出或挹注，請取消勾選平衡檢核）。', 'error');
          return;
        }
        if (curNet !== 0 || capNet !== 0) {
          showToast('⛔ 經常門與資本門不可互相平衡流用！請確認各門淨額皆為 $0。', 'error');
          return;
        }
      }

      if (isTrialUser()) {
        if (!state.trialBaseline) captureTrialBaseline();
        const dm = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        const dispDate = dm ? (Number(dm[2]) + '/' + Number(dm[3])) : date;
        const seqOff = {};
        batchItems.forEach(function (it, idx) {
          const vt = state.voucherTypeMap[it.code3] || {};
          const nextNum = Number(state.nextAddSub2Map[it.code3] || '1') + (seqOff[it.code3] || 0);
          seqOff[it.code3] = (seqOff[it.code3] || 0) + 1;
          const code5 = it.code3 + String(nextNum).padStart(2, '0');
          state.addSubRecords.unshift({ sheetRow: -Date.now() - idx, dateIso: date, dateDisplay: dispDate, code: code5, code3: it.code3, subjectName: vt.prefix || '', amount: it.amount, purpose: '', note: '', source: '', method: it.method });
        });
        trialRecomputeClientState();
        const bWrap = document.getElementById('as_batchRows');
        if (bWrap) { bWrap.innerHTML = ''; addAddSubBatchRow('減簽'); addAddSubBatchRow('加簽'); }
        showToast('🧪 [體驗模式] 已模擬批次寫入 ' + batchItems.length + ' 筆加減簽！', 'success');
        return;
      }

      if (state.isBusy) return;
      setActionOverlay(true, '正在批次寫入「加減簽」工作表...', '正在配號並寫入 ' + batchItems.length + ' 筆紀錄，完成後同步重算經費統計表。');
      try {
        const res = await callGasApi('createAddSubRecord', { mode: 'BATCH', date: date, requireBalance: requireBalance, items: batchItems });
        if (!res || !res.success) {
          showToast((res && res.error) || '批次寫入失敗', 'error');
          return;
        }
        if (res.data) applyInitialData(res.data);
        showToast(res.message || '批次寫入成功！', 'success');
        const bWrap = document.getElementById('as_batchRows');
        if (bWrap) { bWrap.innerHTML = ''; addAddSubBatchRow('減簽'); addAddSubBatchRow('加簽'); }
      } catch (err) {
        showToast('連線失敗：' + err.message, 'error');
      } finally {
        setActionOverlay(false);
      }
      return;
    }

    const amount = Math.round(Number(document.getElementById('as_amount').value || 0));
    const source = document.getElementById('as_source').value.trim();
    const purpose = document.getElementById('as_purpose').value.trim();
    const note = document.getElementById('as_note').value.trim();
    if (!amount || amount <= 0) {
      showToast('請輸入大於 0 的金額。', 'error');
      document.getElementById('as_amount').focus();
      return;
    }

    const payload = { mode: mode, date: date, amount: amount, source: source, purpose: purpose, note: note };
    if (mode === 'TRANSFER') {
      payload.fromCode3 = document.getElementById('as_fromCode3').value;
      payload.toCode3 = document.getElementById('as_toCode3').value;
      payload.fromCustomCode = document.getElementById('as_fromCustomCode').value.trim();
      payload.toCustomCode = document.getElementById('as_toCustomCode').value.trim();
      if (payload.fromCode3 === payload.toCode3) {
        showToast('轉出科目與轉入科目不可相同！', 'error');
        return;
      }
    } else {
      payload.method = document.getElementById('as_method').value;
      payload.code3 = document.getElementById('as_code3').value;
      payload.customCode = document.getElementById('as_customCode').value.trim();
    }

    if (isTrialUser()) {
      if (!state.trialBaseline) captureTrialBaseline();
      const dm = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const dispDate = dm ? (Number(dm[2]) + '/' + Number(dm[3])) : date;
      const vtOf = function (c3) { return state.voucherTypeMap[c3] || {}; };
      if (mode === 'TRANSFER') {
        const fCode = payload.fromCustomCode || (payload.fromCode3 + (state.nextAddSub2Map[payload.fromCode3] || '01'));
        const tCode = payload.toCustomCode || (payload.toCode3 + (state.nextAddSub2Map[payload.toCode3] || '01'));
        const tag = '勻支 ' + payload.fromCode3 + '→' + payload.toCode3 + (purpose ? '：' + purpose : '');
        state.addSubRecords.unshift({ sheetRow: -Date.now() - 1, dateIso: date, dateDisplay: dispDate, code: tCode, code3: payload.toCode3, subjectName: vtOf(payload.toCode3).prefix || '', amount: amount, purpose: tag, note: note, source: source, method: '加簽' });
        state.addSubRecords.unshift({ sheetRow: -Date.now(), dateIso: date, dateDisplay: dispDate, code: fCode, code3: payload.fromCode3, subjectName: vtOf(payload.fromCode3).prefix || '', amount: amount, purpose: tag, note: note, source: source, method: '減簽' });
      } else {
        let finalCode = payload.customCode;
        if (!finalCode) {
          if (payload.method === '收回') {
            const vt = vtOf(payload.code3);
            finalCode = payload.code3 + ((vt.baseCode && state.nextSerialMap[vt.baseCode]) || '001');
          } else {
            finalCode = payload.code3 + (state.nextAddSub2Map[payload.code3] || '01');
          }
        }
        state.addSubRecords.unshift({ sheetRow: -Date.now(), dateIso: date, dateDisplay: dispDate, code: finalCode, code3: payload.code3, subjectName: vtOf(payload.code3).prefix || '', amount: amount, purpose: purpose, note: note, source: source, method: payload.method });
      }
      trialRecomputeClientState();
      showToast('🧪 [體驗模式] 已模擬寫入「加減簽」並重算經費餘額與取號池（未寫入試算表）！', 'success');
      document.getElementById('as_amount').value = '';
      document.getElementById('as_customCode').value = '';
      document.getElementById('as_fromCustomCode').value = '';
      document.getElementById('as_toCustomCode').value = '';
      return;
    }

    if (state.isBusy) return;
    setActionOverlay(true, '正在寫入「加減簽」工作表...', '正在更新試算表並同步重算「經費統計表」與簽付流水號池，請稍候。');
    try {
      const res = await callGasApi('createAddSubRecord', payload);
      if (!res || !res.success) {
        showToast((res && res.error) || '寫入失敗', 'error');
        return;
      }
      if (res.data) applyInitialData(res.data);
      showToast(res.message || '已成功寫入！', 'success');
      document.getElementById('as_amount').value = '';
      document.getElementById('as_customCode').value = '';
      document.getElementById('as_fromCustomCode').value = '';
      document.getElementById('as_toCustomCode').value = '';
      document.getElementById('as_purpose').value = '';
      document.getElementById('as_note').value = '';
    } catch (err) {
      showToast('連線失敗：' + err.message, 'error');
    } finally {
      setActionOverlay(false);
    }
  }

  async function handleDeleteAddSub(rec) {
    if (!rec || state.isBusy) return;
    const msg = (isTrialUser() ? '🧪 [體驗模式] 僅從畫面移除：\n\n' : '') +
      '確定要刪除這筆「' + rec.method + ' ' + rec.code + '」（金額 $' + fmtMoney(rec.amount) + '）嗎？';
    if (!confirm(msg)) return;

    if (isTrialUser()) {
      if (!state.trialBaseline) captureTrialBaseline();
      state.addSubRecords = state.addSubRecords.filter(function (r) { return r !== rec; });
      trialRecomputeClientState();
      showToast('🧪 [體驗模式] 已模擬刪除「' + rec.method + ' ' + rec.code + '」。', 'success');
      return;
    }

    setActionOverlay(true, '正在刪除加減簽紀錄...', '正在更新「加減簽」工作表並重算經費總覽，請稍候。');
    try {
      const res = await callGasApi('deleteAddSubRecord', {
        sheetRow: rec.sheetRow,
        code: rec.code,
        method: rec.method
      });
      if (!res || !res.success) {
        showToast((res && res.error) || '刪除失敗', 'error');
        return;
      }
      if (res.data) applyInitialData(res.data);
      showToast(res.message || '已刪除紀錄', 'success');
    } catch (err) {
      showToast('刪除連線失敗：' + err.message, 'error');
    } finally {
      setActionOverlay(false);
    }
  }

  // =========================================================================
  // --- 第 8 項：🔄 小計畫內部經費勻用與紀錄查詢 ---
  // =========================================================================

  function getSubjectTransferMeta(code3) {
    const bo = state.budgetOverview;
    const sbm = (bo && bo.subjectBalanceMap) || {};
    const info = sbm[code3];
    if (info && info.budgetDoor && info.fundType) {
      return { budgetDoor: info.budgetDoor, fundType: info.fundType };
    }
    const vt = state.voucherTypeMap[code3] || {};
    const txt = [info && info.doorCategory, info && info.subjectName, vt.category, vt.prefix].filter(Boolean).join(' ');
    const budgetDoor = /(資本門|設備及投資|雜項設備|資訊軟硬體設備|機械設備|運輸設備|圖書儀器設備|房屋建築及設備|其他設備)/.test(txt) ? '資本門' : '經常門';
    let fundType = '市預算';
    if (txt.indexOf('配合款') !== -1) fundType = '配合款';
    else if (txt.indexOf('補助款') !== -1) fundType = '補助款';
    else if (txt.indexOf('代辦') !== -1) fundType = '代辦經費';
    return { budgetDoor: budgetDoor, fundType: fundType };
  }

  function openInternalTransferModal(projectName, prefillOpts) {
    const bo = state.budgetOverview;
    const proj = bo && bo.projectMap && bo.projectMap[projectName];
    if (!proj) {
      showToast('找不到該計畫資料。', 'error');
      return;
    }
    if (proj.status === '結案') {
      showToast('此計畫已結案，不可進行內部勻用。', 'error');
      return;
    }
    if (!proj.allocations || proj.allocations.length === 0) {
      showToast('此計畫目前無已匡列金額的科目可轉出。', 'warn');
      return;
    }
    const canAddOutside = isReviewer();
    if (!canAddOutside && proj.allocations.length < 2) {
      showToast('此計畫僅有 1 個原簽呈科目，一般同仁不可新增其他簽證號進行勻用（如需新增科目請洽審核者或管理員）。', 'warn');
      return;
    }

    const opts = prefillOpts || {};
    state.currentTransferProject = proj;
    document.getElementById('it_projectNameText').textContent = proj.name;
    document.getElementById('it_projectBudgetSummary').textContent =
      '總預算：$' + fmtMoney(proj.totalBudget) + ' ｜ 已用：$' + fmtMoney(proj.usedTotal) + ' ｜ 目前剩餘：$' + fmtMoney(proj.remaining) + '（勻用後總預算維持不變）';

    const fromSel = document.getElementById('it_fromCode3');
    fromSel.innerHTML = proj.allocations.map(function (a) {
      const m = getSubjectTransferMeta(a.code3);
      return '<option value="' + esc(a.code3) + '">' + esc('[' + m.budgetDoor + '/' + m.fundType + '] ' + a.code3 + ' ' + a.subjectName) + '（餘額 $' + fmtMoney(a.remaining) + ' / 匡列 $' + fmtMoney(a.allocated) + '）</option>';
    }).join('');
    enhanceSelectToSmartCombo(fromSel, '輸入 3 碼或關鍵字搜尋轉出科目...');
    syncSmartComboDisplay(fromSel);

    const toSel = document.getElementById('it_toCode3');
    const allocMap = {};
    proj.allocations.forEach(function (a) { allocMap[a.code3] = a; });

    if (!canAddOutside) {
      // 一般同仁：僅能於原簽呈已匡列科目間互轉
      toSel.innerHTML = proj.allocations.map(function (a) {
        const m = getSubjectTransferMeta(a.code3);
        return '<option value="' + esc(a.code3) + '">' + esc('[' + m.budgetDoor + '/' + m.fundType + '] ' + a.code3 + ' ' + a.subjectName) + '（本計畫目前 $' + fmtMoney(a.allocated) + '）</option>';
      }).join('');
    } else {
      // 管理員與審核者：可選擇同門別、同財源之其他簽證號
      const allSubs = (bo.controlSubjectCodes && bo.controlSubjectCodes.length > 0)
        ? bo.controlSubjectCodes
        : state.voucherTypes.map(function (vt) { return { code3: vt.short3, subjectName: vt.prefix || vt.category }; });
      toSel.innerHTML = allSubs.map(function (s) {
        const m = getSubjectTransferMeta(s.code3);
        const ex = allocMap[s.code3];
        const tag = ex ? ('（本計畫目前 $' + fmtMoney(ex.allocated) + '）') : '（簽呈外 $0）';
        return '<option value="' + esc(s.code3) + '">' + esc('[' + m.budgetDoor + '/' + m.fundType + '] ' + s.code3 + ' ' + s.subjectName) + tag + '</option>';
      }).join('');
    }

    if (opts.toCode3 && Array.from(toSel.options).some(function (o) { return o.value === opts.toCode3; })) {
      toSel.value = opts.toCode3;
    } else if (proj.allocations.length >= 2) {
      toSel.value = proj.allocations[1].code3;
    } else if (toSel.options.length > 1 && toSel.value === fromSel.value) {
      toSel.selectedIndex = 1;
    }

    // 自動挑選與目標轉入科目「同門別且同財源別」且剩餘可用額度最高者作為預設轉出科目
    const targetTo = toSel.value;
    const targetMeta = getSubjectTransferMeta(targetTo);
    const samePoolCandidates = proj.allocations
      .filter(function (a) {
        const m = getSubjectTransferMeta(a.code3);
        return a.code3 !== targetTo && a.remaining > 0 && m.budgetDoor === targetMeta.budgetDoor && m.fundType === targetMeta.fundType;
      })
      .sort(function (a, b) { return b.remaining - a.remaining; });
    const fallbackCandidates = proj.allocations
      .filter(function (a) { return a.code3 !== targetTo && a.remaining > 0; })
      .sort(function (a, b) { return b.remaining - a.remaining; });
    if (samePoolCandidates.length > 0) {
      fromSel.value = samePoolCandidates[0].code3;
    } else if (fallbackCandidates.length > 0) {
      fromSel.value = fallbackCandidates[0].code3;
    }
    enhanceSelectToSmartCombo(toSel, '輸入 3 碼或關鍵字搜尋轉入科目...');
    syncSmartComboDisplay(fromSel);
    syncSmartComboDisplay(toSel);

    document.getElementById('it_amount').value = (opts.amount && opts.amount > 0) ? String(Math.round(opts.amount)) : '';
    document.getElementById('it_reason').value = opts.reason || '';
    updateInternalTransferPreview();
    openModal('internalTransferModal');
  }

  function updateInternalTransferPreview() {
    const proj = state.currentTransferProject;
    const box = document.getElementById('it_previewBox');
    if (!proj || !box) return;
    const fromCode = document.getElementById('it_fromCode3').value;
    const toCode = document.getElementById('it_toCode3').value;
    const amt = Math.round(Number(document.getElementById('it_amount').value || 0));
    const fromAlloc = (proj.allocations || []).find(function (a) { return a.code3 === fromCode; });
    const toAlloc = (proj.allocations || []).find(function (a) { return a.code3 === toCode; });
    const fromMeta = getSubjectTransferMeta(fromCode);
    const toMeta = getSubjectTransferMeta(toCode);

    if (fromCode === toCode) {
      box.className = 'mt-2 p-3 rounded-lg border text-xs bg-red-50 border-red-200 text-red-800';
      box.textContent = '⚠️ 轉出科目與轉入科目不可相同。';
      box.classList.remove('hidden');
      return;
    }
    if (fromMeta.budgetDoor !== toMeta.budgetDoor) {
      box.className = 'mt-2 p-3 rounded-lg border text-xs bg-red-50 border-red-300 text-red-900 font-semibold';
      box.textContent = '⛔ 經常門與資本門不可互相勻用！（轉出 ' + fromCode + ' 為「' + fromMeta.budgetDoor + '」，轉入 ' + toCode + ' 為「' + toMeta.budgetDoor + '」）';
      box.classList.remove('hidden');
      return;
    }
    if (fromMeta.fundType !== toMeta.fundType) {
      box.className = 'mt-2 p-3 rounded-lg border text-xs bg-red-50 border-red-300 text-red-900 font-semibold';
      box.textContent = '⛔ 市預算、補助款、配合款與代辦經費不可互相勻用！（轉出 ' + fromCode + ' 為「' + fromMeta.fundType + '」，轉入 ' + toCode + ' 為「' + toMeta.fundType + '」）';
      box.classList.remove('hidden');
      return;
    }
    if (!isReviewer() && !toAlloc) {
      box.className = 'mt-2 p-3 rounded-lg border text-xs bg-red-50 border-red-300 text-red-900 font-semibold';
      box.textContent = '⛔ 一般同仁不可新增簽呈外之簽證號進行勻用（如需新增科目請洽審核者或管理員）。';
      box.classList.remove('hidden');
      return;
    }
    if (!amt || amt <= 0) {
      box.classList.add('hidden');
      return;
    }
    const maxAvail = fromAlloc ? Math.min(fromAlloc.allocated, fromAlloc.remaining) : 0;
    const isOver = amt > maxAvail;
    const afterFrom = fromAlloc ? (fromAlloc.allocated - amt) : 0;
    const afterTo = (toAlloc ? toAlloc.allocated : 0) + amt;

    box.className = 'mt-2 p-3 rounded-lg border text-xs space-y-1 ' + (isOver ? 'bg-red-50 border-red-300 text-red-900' : 'bg-violet-50 border-violet-200 text-violet-950');
    box.innerHTML =
      '<div>➖ <strong>' + esc(fromCode) + '</strong> 匡列額：$' + fmtMoney(fromAlloc ? fromAlloc.allocated : 0) + ' ➔ <strong>$' + fmtMoney(afterFrom) + '</strong>（剩餘可用 $' + fmtMoney(fromAlloc ? fromAlloc.remaining : 0) + '）</div>' +
      '<div>➕ <strong>' + esc(toCode) + '</strong> 匡列額：$' + fmtMoney(toAlloc ? toAlloc.allocated : 0) + ' ➔ <strong>$' + fmtMoney(afterTo) + '</strong></div>' +
      (isOver ? '<div class="font-bold text-red-700 pt-1">⚠️ 超出轉出科目剩餘可用額度（最多可轉 $' + fmtMoney(Math.max(0, maxAvail)) + '）！</div>' : '');
    box.classList.remove('hidden');
  }

  async function handleInternalTransferSubmit(ev) {
    ev.preventDefault();
    const proj = state.currentTransferProject;
    if (!proj) return;
    const fromCode3 = document.getElementById('it_fromCode3').value;
    const toCode3 = document.getElementById('it_toCode3').value;
    const amount = Math.round(Number(document.getElementById('it_amount').value || 0));
    const reason = document.getElementById('it_reason').value.trim();

    if (fromCode3 === toCode3) {
      showToast('轉出科目與轉入科目不可相同。', 'error');
      return;
    }
    const fromMeta = getSubjectTransferMeta(fromCode3);
    const toMeta = getSubjectTransferMeta(toCode3);
    if (fromMeta.budgetDoor !== toMeta.budgetDoor) {
      showToast('經常門與資本門不可互相勻用！（' + fromCode3 + '：' + fromMeta.budgetDoor + ' vs ' + toCode3 + '：' + toMeta.budgetDoor + '）', 'error');
      return;
    }
    if (fromMeta.fundType !== toMeta.fundType) {
      showToast('市預算、補助款、配合款與代辦經費不可互相勻用！（' + fromCode3 + '：' + fromMeta.fundType + ' vs ' + toCode3 + '：' + toMeta.fundType + '）', 'error');
      return;
    }
    const toAllocExisting = (proj.allocations || []).find(function (a) { return a.code3 === toCode3; });
    if (!isReviewer() && !toAllocExisting) {
      showToast('一般同仁不可新增簽呈外之簽證號進行勻用，請洽審核者或管理員。', 'error');
      return;
    }
    if (!amount || amount <= 0) {
      showToast('請輸入大於 0 的勻用金額。', 'error');
      return;
    }
    const fromAlloc = (proj.allocations || []).find(function (a) { return a.code3 === fromCode3; });
    if (!fromAlloc || amount > Math.min(fromAlloc.allocated, fromAlloc.remaining)) {
      showToast('金額超過轉出科目剩餘可用額度！', 'error');
      return;
    }

    if (isTrialUser()) {
      if (!state.trialBaseline) captureTrialBaseline();
      const sbm = (state.budgetOverview && state.budgetOverview.subjectBalanceMap) || {};
      fromAlloc.allocated -= amount;
      fromAlloc.remaining -= amount;
      let toAlloc = (proj.allocations || []).find(function (a) { return a.code3 === toCode3; });
      if (toAlloc) {
        toAlloc.allocated += amount;
        toAlloc.remaining += amount;
      } else {
        const subInfo = sbm[toCode3] || state.voucherTypeMap[toCode3] || {};
        proj.allocations.push({
          code3: toCode3,
          baseCode: subInfo.voucherBaseCode || subInfo.baseCode || '',
          subjectName: subInfo.subjectName || subInfo.prefix || '',
          allocated: amount,
          used: 0,
          remaining: amount
        });
      }
      state.internalTransfers.unshift({
        time: todayIso() + ' (模擬)',
        operator: (state.user && state.user.username) || '體驗帳號',
        projectName: proj.name,
        fromSubject: fromCode3 + ' ' + fromAlloc.subjectName,
        toSubject: toCode3 + ' ' + ((sbm[toCode3] && sbm[toCode3].subjectName) || ''),
        amount: amount,
        reason: reason
      });
      // 同步更新 baseline 內專案副本僅為避免 trialRecomputeClientState 覆蓋模擬勻用
      if (state.trialBaseline && state.trialBaseline.budgetOverview && state.trialBaseline.budgetOverview.projects) {
        const bp = state.trialBaseline.budgetOverview.projects.find(function (x) { return x.name === proj.name; });
        if (bp) bp.allocations = JSON.parse(JSON.stringify(proj.allocations));
      }
      trialRecomputeClientState();
      closeModal('internalTransferModal');
      showToast('🧪 [體驗模式] 已模擬執行計畫內勻用（未寫入試算表）！', 'success');
      return;
    }

    if (state.isBusy) return;
    setActionOverlay(true, '正在執行計畫內經費勻用...', '正在更新「組內經費及補助款預控」公式並寫入「內部勻用紀錄」，請稍候。');
    try {
      const res = await callGasApi('createInternalTransfer', {
        projectName: proj.name,
        fromCode3: fromCode3,
        toCode3: toCode3,
        amount: amount,
        reason: reason
      });
      if (!res || !res.success) {
        showToast((res && res.error) || '內部勻用失敗', 'error');
        return;
      }
      if (res.data) applyInitialData(res.data);
      closeModal('internalTransferModal');
      showToast(res.message || '已完成計畫內勻用！', 'success');
    } catch (err) {
      showToast('連線失敗：' + err.message, 'error');
    } finally {
      setActionOverlay(false);
    }
  }

  function renderInternalTransferHistory() {
    const tbody = document.getElementById('itHistoryTbody');
    if (!tbody) return;
    const kw = normText((document.getElementById('itHistoryFilterKeyword') && document.getElementById('itHistoryFilterKeyword').value) || '');
    const list = (state.internalTransfers || []).filter(function (r) {
      if (!kw) return true;
      return normText(r.time + ' ' + r.operator + ' ' + r.projectName + ' ' + r.fromSubject + ' ' + r.toSubject + ' ' + r.reason).indexOf(kw) !== -1;
    });
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="py-10 text-center text-slate-400">目前尚無內部勻用紀錄</td></tr>';
      return;
    }
    tbody.innerHTML = list.map(function (r) {
      return '<tr class="hover:bg-slate-50">' +
        '<td class="py-2.5 px-3 whitespace-nowrap font-mono text-xs text-slate-600">' + esc(r.time) + '</td>' +
        '<td class="py-2.5 px-3 whitespace-nowrap text-xs font-semibold text-slate-800">' + esc(r.operator) + '</td>' +
        '<td class="py-2.5 px-3 text-xs font-semibold text-indigo-800">' + esc(r.projectName) + '</td>' +
        '<td class="py-2.5 px-3 text-xs text-amber-900">➖ ' + esc(r.fromSubject) + '</td>' +
        '<td class="py-2.5 px-3 text-xs text-emerald-900">➕ ' + esc(r.toSubject) + '</td>' +
        '<td class="py-2.5 px-3 text-right font-mono font-bold text-blue-800 whitespace-nowrap">$' + fmtMoney(r.amount) + '</td>' +
        '<td class="py-2.5 px-3 text-xs text-slate-600">' + esc(r.reason || '-') + '</td>' +
      '</tr>';
    }).join('');
  }

  // =========================================================================
  // --- 跨科目分攤模式 + 預借款項申請單 + 支出科目分攤表 (A4 列印) ---
  // =========================================================================
  function amountToChineseUpper(num) {
    let n = Math.floor(Math.abs(Number(num) || 0));
    if (n === 0) return '零';
    const digits = ['零', '壹', '貳', '參', '肆', '伍', '陸', '柒', '捌', '玖'];
    const units = ['', '拾', '佰', '仟'];
    const bigUnits = ['', '萬', '億', '兆'];
    let result = '';
    let bigIdx = 0;
    while (n > 0) {
      const seg = n % 10000;
      if (seg > 0) {
        let segStr = '';
        let zeroFlag = false;
        let tmp = seg;
        for (let i = 0; i < 4; i++) {
          const d = tmp % 10;
          if (d === 0) {
            if (segStr && !zeroFlag) {
              segStr = '零' + segStr;
              zeroFlag = true;
            }
          } else {
            segStr = digits[d] + units[i] + segStr;
            zeroFlag = false;
          }
          tmp = Math.floor(tmp / 10);
        }
        result = segStr + bigUnits[bigIdx] + (result && result.charAt(0) !== '零' && seg < 1000 ? '' : '') + result;
      } else if (result && result.charAt(0) !== '零') {
        result = '零' + result;
      }
      n = Math.floor(n / 10000);
      bigIdx++;
    }
    return result.replace(/零+/g, '零').replace(/零$/, '');
  }

  function isoToRocFull(isoStr) {
    const m = String(isoStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return '';
    return '中華民國' + (Number(m[1]) - 1911) + '年' + Number(m[2]) + '月' + Number(m[3]) + '日';
  }

  function isoToRocShort(isoStr) {
    const m = String(isoStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return '';
    return (Number(m[1]) - 1911) + '年' + Number(m[2]) + '月' + Number(m[3]) + '日';
  }

  function isoToRocDot(isoStr) {
    const m = String(isoStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return '';
    return (Number(m[1]) - 1911) + '.' + Number(m[2]) + '.' + Number(m[3]);
  }

  function addDaysToIso(isoStr, days) {
    const m = String(isoStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return '';
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(days || 0));
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function downloadJsonDraft(filename, dataObj) {
    const blob = new Blob([JSON.stringify(dataObj, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function openPrintWindowWithHtml(htmlStr) {
    const w = window.open('', '_blank');
    if (!w) {
      showToast('瀏覽器攔截了彈出視窗，請允許彈出視窗後再列印。', 'error');
      return;
    }
    w.document.open();
    w.document.write(htmlStr);
    w.document.close();
  }

  function buildSplitVoucherRowHtml(baseCode, source, amount) {
    const vtOpts = '<option value="">-- 請選擇簽證號科目 --</option>' +
      (state.voucherTypes || []).map(function (vt) {
        const label = vt.short3 + '｜' + (vt.prefix || vt.category || vt.baseCode);
        return '<option value="' + esc(vt.baseCode) + '"' + (vt.baseCode === baseCode ? ' selected' : '') + '>' + esc(label) + '</option>';
      }).join('');
    const srcOpts = '<option value="">(不指定計畫)</option>' +
      (state.expenseSources || []).map(function (s) {
        return '<option value="' + esc(s) + '"' + (s === source ? ' selected' : '') + '>' + esc(s) + '</option>';
      }).join('');
    return (
      '<div class="split-voucher-row grid grid-cols-12 gap-1.5 items-center bg-white p-2 rounded-lg border border-teal-200">' +
        '<div class="col-span-5"><select class="form-select text-xs sv-base">' + vtOpts + '</select></div>' +
        '<div class="col-span-4"><select class="form-select text-xs sv-source">' + srcOpts + '</select></div>' +
        '<div class="col-span-2"><input type="number" class="form-input text-xs font-mono sv-amount" placeholder="金額" value="' + (Number(amount) > 0 ? Math.round(Number(amount)) : '') + '" /></div>' +
        '<div class="col-span-1 text-center"><button type="button" class="sv-del-btn text-red-600 hover:bg-red-50 rounded px-1.5 py-1 text-xs font-bold" title="移除">✕</button></div>' +
      '</div>'
    );
  }

  function updateSplitVoucherSummary() {
    const bar = document.getElementById('splitVoucherSummaryBar');
    if (!bar) return;
    let splitSum = 0;
    document.querySelectorAll('#splitVoucherRows .sv-amount').forEach(function (inp) {
      splitSum += Math.round(Number(inp.value || 0) || 0);
    });
    let payeeSum = 0;
    document.querySelectorAll('#payeesContainer .py-amount').forEach(function (inp) {
      payeeSum += Math.round(Number(String(inp.value || '').replace(/,/g, '')) || 0);
    });
    const ok = splitSum > 0 && splitSum === payeeSum;
    bar.className = 'text-xs font-semibold ' + (ok ? 'text-emerald-700' : 'text-amber-700');
    bar.textContent = '分攤合計：$' + fmtMoney(splitSum) + ' ／ 受款人合計：$' + fmtMoney(payeeSum) + (ok ? ' ✅ 金額相符' : '（請確認兩者一致）');
  }

  function bindSplitRowEvents(rowEl) {
    if (!rowEl) return;
    const amt = rowEl.querySelector('.sv-amount');
    if (amt) amt.addEventListener('input', updateSplitVoucherSummary);
    const del = rowEl.querySelector('.sv-del-btn');
    if (del) {
      del.addEventListener('click', function () {
        const container = document.getElementById('splitVoucherRows');
        if (!container) return;
        if (container.querySelectorAll('.split-voucher-row').length <= 2) {
          showToast('跨科目分攤至少需保留 2 個分攤科目。', 'error');
          return;
        }
        rowEl.remove();
        updateSplitVoucherSummary();
      });
    }
    const baseSel = rowEl.querySelector('.sv-base');
    if (baseSel && typeof enhanceSelectToSmartCombo === 'function') {
      enhanceSelectToSmartCombo(baseSel, '輸入 3 碼或關鍵字');
    }
  }

  function initSplitVoucherRows() {
    const container = document.getElementById('splitVoucherRows');
    if (!container) return;
    const curBase = (document.getElementById('f_voucherBaseCode').value || '').trim();
    const curSrc = (document.getElementById('f_source').value || '').trim();
    container.innerHTML = buildSplitVoucherRowHtml(curBase, curSrc, '') + buildSplitVoucherRowHtml('', curSrc, '');
    container.querySelectorAll('.split-voucher-row').forEach(bindSplitRowEvents);
    updateSplitVoucherSummary();
  }

  async function handleSplitVoucherSubmit(creator, method, summary, payeesPayload) {
    const rowEls = Array.from(document.querySelectorAll('#splitVoucherRows .split-voucher-row'));
    if (rowEls.length < 2) {
      showToast('跨科目分攤至少需填寫 2 個分攤科目。', 'error');
      return;
    }
    const splitItems = [];
    let splitSum = 0;
    for (let i = 0; i < rowEls.length; i++) {
      const b = (rowEls[i].querySelector('.sv-base').value || '').trim();
      const s = (rowEls[i].querySelector('.sv-source').value || '').trim();
      const a = Math.round(Number(rowEls[i].querySelector('.sv-amount').value || 0) || 0);
      if (!b || !state.voucherTypeMap[b]) {
        showToast('分攤第 ' + (i + 1) + ' 列：請選擇有效的簽證號科目。', 'error');
        return;
      }
      if (!a || a <= 0) {
        showToast('分攤第 ' + (i + 1) + ' 列：分攤金額必須大於 0。', 'error');
        return;
      }
      splitSum += a;
      splitItems.push({ baseCode: b, source: s, amount: a });
    }
    const payeeSum = payeesPayload.reduce(function (acc, p) { return acc + (Number(p.amount) || 0); }, 0);
    if (splitSum !== payeeSum) {
      showToast('分攤合計（$' + fmtMoney(splitSum) + '）與受款人總額（$' + fmtMoney(payeeSum) + '）不符，請調整一致後再送出！', 'error');
      return;
    }

    if (state.isBusy) return;
    setActionOverlay(true, '正在批次建立 ' + splitItems.length + ' 筆分攤簽付單...', '將依序配發簽付號並寫入試算表，完成後自動開啟「支出科目分攤表」。');
    const createdVouchers = [];
    const createdCodes = [];
    try {
      let lastData = null;
      for (let i = 0; i < splitItems.length; i++) {
        const it = splitItems[i];
        const rowPayees = payeesPayload.map(function (p, idx) {
          if (payeesPayload.length === 1) {
            return Object.assign({}, p, { amount: it.amount });
          }
          // 多位受款人時按比例拆算並將尾差併入最後一位
          let partAmt = Math.round((Number(p.amount) || 0) * it.amount / payeeSum);
          if (idx === payeesPayload.length - 1) {
            const prevSum = payeesPayload.slice(0, idx).reduce(function (s, pp) {
              return s + Math.round((Number(pp.amount) || 0) * it.amount / payeeSum);
            }, 0);
            partAmt = Math.max(1, it.amount - prevSum);
          }
          return Object.assign({}, p, { amount: partAmt });
        });

        if (isTrialUser()) {
          if (!state.trialBaseline) captureTrialBaseline();
          const vt = state.voucherTypeMap[it.baseCode] || {};
          const code = trialAllocateNextCode(it.baseCode, null);
          const todayStr = todayIso();
          const newV = {
            groupKey: code, voucherCode: code, baseCode: it.baseCode,
            code3: vt.short3 || it.baseCode.slice(-3), category: vt.category || '',
            prefix: vt.prefix || '', summary: summary, fullPurpose: (vt.prefix || '') + summary,
            source: it.source, method: method, creator: creator,
            createDate: todayStr, createDateDisplay: todayStr, sendDate: '', sendDateDisplay: '', sendDateRoc: '',
            isApproved: false, isProcuring: method === '請購中', month: '',
            totalAmount: it.amount, sheetRows: [-1], payees: rowPayees
          };
          state.vouchers.unshift(newV);
          createdVouchers.push(newV);
          createdCodes.push(code);
          continue;
        }

        const res = await callGasApi('createVoucher', {
          creator: creator,
          source: it.source,
          method: method,
          baseCode: it.baseCode,
          summary: summary,
          payees: rowPayees
        });
        if (!res || !res.success) {
          showToast('第 ' + (i + 1) + ' 筆建立失敗：' + ((res && res.error) || '未知錯誤'), 'error');
          if (lastData) applyInitialData(lastData);
          return;
        }
        lastData = res.data;
        if (lastData) applyInitialData(lastData);
        createdCodes.push(res.voucherCode);
        const foundV = state.vouchers.find(function (v) { return v.voucherCode === res.voucherCode; });
        if (foundV) createdVouchers.push(foundV);
      }

      if (isTrialUser()) trialRecomputeClientState();
      showToast('✅ 已批次建立 ' + createdCodes.length + ' 筆分攤單：' + createdCodes.join('、'), 'success');
      resetFormToCreate({ creator: creator, source: '', method: method });
      if (createdVouchers.length > 0) {
        openExpenseSplitModal(createdVouchers);
      }
    } finally {
      setActionOverlay(false);
    }
  }

  function buildAdvanceLoanPrintHtml(d) {
    const chkCross = d.chkCross ? 'v' : '&nbsp;&nbsp;';
    const chkWire = d.chkWire ? 'v' : '&nbsp;&nbsp;';
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>預借款項申請單</title>' +
      '<style>' +
        '@page { size: A4 portrait; margin: 16mm 14mm; }' +
        'body { font-family: "DFKai-SB", "標楷體", "Microsoft JhengHei", serif; color: #000; margin: 0; font-size: 13pt; }' +
        'table { width: 100%; border-collapse: collapse; table-layout: fixed; }' +
        '.outer { border: 2px solid #000; }' +
        '.outer td { border: 1px solid #000; padding: 8px 10px; vertical-align: middle; line-height: 1.5; }' +
        '.title-cell { text-align: center; border-bottom: 2px solid #000 !important; padding: 12px 8px !important; }' +
        '.title-org { font-size: 20pt; font-weight: bold; letter-spacing: 3px; text-decoration: underline; }' +
        '.title-main { font-size: 20pt; font-weight: bold; letter-spacing: 5px; text-decoration: underline; margin-top: 4px; }' +
        '.lbl { text-align: center; width: 18%; font-size: 13pt; }' +
        '.inner td { border: none !important; padding: 4px 6px !important; vertical-align: top; font-size: 12pt; }' +
        '.sig-head td { text-align: center; font-size: 13pt; padding: 6px !important; }' +
        '.sig-body td { height: 150px; vertical-align: top; padding: 10px !important; font-size: 12pt; }' +
        '.no-print { text-align: center; margin: 10px 0; }' +
        '@media print { .no-print { display: none; } }' +
      '</style></head><body>' +
      '<div class="no-print"><button onclick="window.print()" style="padding:8px 18px;font-size:14px;cursor:pointer;">🖨️ 立即列印 A4</button></div>' +
      '<table class="outer">' +
        '<tr><td colspan="6" class="title-cell"><div class="title-org">臺南市立圖書館</div><div class="title-main">預 借 款 項 申 請 單</div></td></tr>' +
        '<tr><td class="lbl">組別</td><td colspan="5" style="text-align:center;font-size:14pt;">' + esc(d.dept) + '</td></tr>' +
        '<tr><td class="lbl">預借<br>日期</td><td colspan="5" style="font-size:14pt;">' + esc(isoToRocFull(d.date)) + '</td></tr>' +
        '<tr>' +
          '<td class="lbl">科目<br>名稱</td>' +
          '<td colspan="5" style="padding:0 !important;">' +
            '<table class="inner"><tr>' +
              '<td style="width:62%;border-right:1px solid #000 !important;">' +
                '<div><b>業務計畫：</b>' + esc(d.bizPlan) + '</div>' +
                '<div style="margin-top:8px;"><b>工作計畫：</b>' + esc(d.workPlan) + '</div>' +
                '<div style="margin-top:8px;"><b>用 途 別：</b>' + esc(d.useCategory) + '</div>' +
              '</td>' +
              '<td style="width:38%;">' +
                '<div>簽證日期：' + esc(d.voucherDate) + '</div>' +
                '<div style="margin-top:8px;">簽 證 號：' + esc(d.voucherCode) + '</div>' +
                '<div style="margin-top:10px;padding-left:14px;">' + chkCross + '　支票劃線</div>' +
                '<div style="margin-top:6px;padding-left:14px;">' + chkWire + '　電匯(e企)</div>' +
              '</td>' +
            '</tr></table>' +
          '</td>' +
        '</tr>' +
        '<tr><td class="lbl">用途</td><td colspan="5" style="height:82px;vertical-align:middle;white-space:pre-wrap;">' + esc(d.purpose) + '</td></tr>' +
        '<tr>' +
          '<td class="lbl">預借<br>金額</td>' +
          '<td colspan="5" style="padding:10px 14px !important;">' +
            '<span style="display:inline-block;width:24%;">$　' + fmtMoney(d.amount) + '</span>' +
            '<span style="display:inline-block;width:14%;">新台幣</span>' +
            '<span style="display:inline-block;width:48%;text-align:center;">' + esc(amountToChineseUpper(d.amount)) + '</span>' +
            '<span style="display:inline-block;width:12%;text-align:right;">元整</span>' +
          '</td>' +
        '</tr>' +
        '<tr><td class="lbl">受款人</td><td colspan="5">' + esc(d.payee) + '</td></tr>' +
        '<tr><td class="lbl">預定轉<br>正核銷<br>日期</td><td colspan="5" style="font-size:14pt;">' + esc(isoToRocFull(d.dueDate)) + '</td></tr>' +
        '<tr class="sig-head"><td colspan="2">預　借　單　位</td><td colspan="2">會　計　室</td><td colspan="2">機　關　長　官</td></tr>' +
        '<tr class="sig-body">' +
          '<td colspan="2"><div style="line-height:2.4;">預控：<br>預借承辦：<br>單位主管：</div></td>' +
          '<td colspan="2"></td>' +
          '<td colspan="2"></td>' +
        '</tr>' +
      '</table></body></html>';
  }

  function buildExpenseSplitPrintHtml(d) {
    const activeRows = (d.rows || []).filter(function (r) {
      return (r.planName || r.subjectName || Number(r.amount) > 0);
    });
    const total = activeRows.reduce(function (s, r) { return s + (Math.round(Number(r.amount) || 0)); }, 0);
    const upper = amountToChineseUpper(total);
    const copies = Math.max(1, Math.min(4, Number(d.copies) || 2));
    const displayCount = Math.max(2, activeRows.length);
    const noteHtml = esc(d.note || '').replace(/\n/g, '<br>');
    const descHtml = esc(d.sharedDesc || '').replace(/\n/g, '<br>');

    const renderSingleSlip = function () {
      let trs = '';
      for (let i = 0; i < displayCount; i++) {
        const r = activeRows[i];
        const no = r ? ('0' + (i + 1)).slice(-2) : '';
        const plan = r ? esc(r.planName || '') : '&nbsp;';
        const subj = r ? esc(r.subjectName || '') : '&nbsp;';
        const amt = r ? fmtMoney(Math.round(Number(r.amount) || 0)) : '&nbsp;';
        const desc = r ? descHtml : '&nbsp;';
        trs += '<tr>' +
          '<td class="c" style="width:7%;">' + no + '</td>' +
          '<td style="width:24%;">' + plan + '</td>' +
          '<td style="width:24%;">' + subj + '</td>' +
          '<td class="r" style="width:12%;">' + amt + '</td>' +
          '<td style="width:19%;">' + desc + '</td>' +
          (i === 0 ? '<td rowspan="' + displayCount + '" style="width:14%;vertical-align:middle;line-height:1.5;font-size:10.5pt;">' + noteHtml + '</td>' : '') +
        '</tr>';
      }
      return '<div class="slip">' +
        '<div class="org">臺南市立圖書館</div>' +
        '<div class="title">支出科目分攤表</div>' +
        '<div class="date-row"><u>' + esc(isoToRocShort(d.printDate)) + '</u></div>' +
        '<table class="tbl">' +
          '<tr class="meta">' +
            '<td colspan="3">所屬年度月份：' + esc(d.rocYear) + '年度' + esc(d.month) + '月份</td>' +
            '<td colspan="3">總金額新台幣：　　　$' + fmtMoney(total) + '</td>' +
          '</tr>' +
          '<tr class="hdr">' +
            '<td colspan="3">科目</td>' +
            '<td rowspan="2">金額</td>' +
            '<td rowspan="2">說明</td>' +
            '<td rowspan="2">附註</td>' +
          '</tr>' +
          '<tr class="hdr"><td>編號</td><td>計畫名稱</td><td>用途別<br>科目名稱</td></tr>' +
          trs +
        '</table>' +
        '<div class="sum-row">合計新台幣　　　<span>' + esc(upper) + '</span>　　　元整</div>' +
        '<div class="sig-row"><span>填表人</span><span>覆核</span><span>主辦會計</span><span>機關長官或授權代簽人</span></div>' +
      '</div>';
    };

    let pagesHtml = '';
    for (let i = 0; i < copies; i += 2) {
      pagesHtml += '<div class="page">' + renderSingleSlip() + (i + 1 < copies ? renderSingleSlip() : '') + '</div>';
    }

    return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>支出科目分攤表</title>' +
      '<style>' +
        '@page { size: A4 portrait; margin: 10mm 12mm; }' +
        'body { font-family: "DFKai-SB", "標楷體", "Microsoft JhengHei", serif; color: #000; margin: 0; font-size: 11pt; }' +
        '.page { page-break-after: always; }' +
        '.page:last-child { page-break-after: auto; }' +
        '.slip { margin-bottom: 14mm; page-break-inside: avoid; }' +
        '.org, .title { text-align: center; font-size: 15pt; font-weight: bold; letter-spacing: 2px; line-height: 1.3; }' +
        '.date-row { text-align: right; font-size: 12pt; margin-bottom: 2px; letter-spacing: 1px; }' +
        '.tbl { width: 100%; border-collapse: collapse; border: 1.5px solid #000; table-layout: fixed; }' +
        '.tbl td { border: 1px solid #000; padding: 5px 6px; vertical-align: middle; word-break: break-word; line-height: 1.35; }' +
        '.meta td { font-size: 11.5pt; padding: 4px 8px; }' +
        '.hdr td { text-align: center; font-size: 11pt; padding: 4px; }' +
        '.c { text-align: center; } .r { text-align: right; padding-right: 8px !important; }' +
        '.sum-row { text-align: center; font-size: 11.5pt; margin-top: 6px; }' +
        '.sig-row { display: flex; justify-content: space-between; margin-top: 10px; font-size: 11.5pt; padding: 0 6px; }' +
        '.no-print { text-align: center; margin: 10px 0; }' +
        '@media print { .no-print { display: none; } }' +
      '</style></head><body>' +
      '<div class="no-print"><button onclick="window.print()" style="padding:8px 18px;font-size:14px;cursor:pointer;">🖨️ 立即列印 A4</button></div>' +
      pagesHtml + '</body></html>';
  }

  function updateAdvanceLoanUpper() {
    const el = document.getElementById('al_amountUpper');
    const val = Number((document.getElementById('al_amount').value || 0)) || 0;
    if (el) el.textContent = amountToChineseUpper(val);
  }

  function renderVoucherComboItems(dropdownEl, query, onPick) {
    if (!dropdownEl) return;
    const kw = normText(query || '');
    const list = (state.vouchers || []).filter(function (v) {
      if (v.isBlankSlot) return false;
      if (!kw) return true;
      const pyText = (v.payees || []).map(function (p) { return p.payeeName || ''; }).join(' ');
      return normText((v.voucherCode || '') + ' ' + (v.summary || '') + ' ' + (v.source || '') + ' ' + pyText).indexOf(kw) !== -1;
    }).slice(0, 60);

    if (list.length === 0) {
      dropdownEl.innerHTML = '<div class="px-3 py-2.5 text-xs text-slate-400">找不到符合條件的簽付單</div>';
      dropdownEl.classList.remove('hidden');
      return;
    }

    dropdownEl.innerHTML = list.map(function (v, idx) {
      const firstPayee = ((v.payees && v.payees[0]) ? v.payees[0].payeeName : '') || '';
      const payeeTag = firstPayee ? ('・' + firstPayee + (v.payees.length > 1 ? ' 等' + v.payees.length + '人' : '')) : '';
      return (
        '<div class="combo-item" data-idx="' + idx + '">' +
          '<div class="flex items-center justify-between gap-2">' +
            '<span class="font-mono font-bold text-blue-700 text-xs">' + esc(v.voucherCode || '(無簽證號)') + '</span>' +
            '<span class="font-mono font-semibold text-slate-700 text-xs whitespace-nowrap">$' + fmtMoney(v.totalAmount) + '</span>' +
          '</div>' +
          '<div class="text-[11px] text-slate-600 truncate mt-0.5">' +
            (v.source ? '<span class="text-indigo-700 font-semibold">[' + esc(v.source) + ']</span> ' : '') +
            esc((v.summary || '-') + payeeTag) +
          '</div>' +
        '</div>'
      );
    }).join('');

    dropdownEl.querySelectorAll('.combo-item').forEach(function (el) {
      el.addEventListener('mousedown', function (ev) {
        ev.preventDefault();
        const i = Number(el.getAttribute('data-idx'));
        const chosen = list[i];
        if (chosen && typeof onPick === 'function') onPick(chosen);
      });
    });
    dropdownEl.classList.remove('hidden');
  }

  function fillAdvanceLoanFieldsFromVoucher(voucher) {
    const tIso = todayIso();
    if (voucher) {
      const vt = (voucher.baseCode && state.voucherTypeMap[voucher.baseCode]) || (voucher.code3 && state.voucherTypeMap[voucher.code3]) || null;
      const firstPayee = (voucher.payees && voucher.payees[0]) || {};
      const payeeText = (firstPayee.hasProfile === '中華郵政股份有限公司臺南郵局')
        ? '中華郵政股份有限公司臺南郵局'
        : (firstPayee.payeeName || firstPayee.hasProfile || '');
      document.getElementById('al_workPlan').value = voucher.source || '';
      document.getElementById('al_useCategory').value = (vt && (vt.category || vt.prefix)) || voucher.category || '';
      document.getElementById('al_voucherDate').value = isoToRocDot(voucher.createDate || tIso);
      document.getElementById('al_voucherCode').value = voucher.voucherCode || '';
      document.getElementById('al_purpose').value = voucher.summary || '';
      document.getElementById('al_amount').value = Math.round(Number(voucher.totalAmount) || 0);
      document.getElementById('al_payee').value = payeeText;
      const comboInp = document.getElementById('al_voucherComboInput');
      if (comboInp) {
        comboInp.value = (voucher.voucherCode || '') + '｜$' + fmtMoney(voucher.totalAmount) + '｜' + (voucher.summary || '').slice(0, 24);
      }
    } else {
      document.getElementById('al_workPlan').value = '';
      document.getElementById('al_useCategory').value = '';
      document.getElementById('al_voucherDate').value = isoToRocDot(tIso);
      document.getElementById('al_voucherCode').value = '';
      document.getElementById('al_purpose').value = '';
      document.getElementById('al_amount').value = '';
      document.getElementById('al_payee').value = '';
      const comboInp = document.getElementById('al_voucherComboInput');
      if (comboInp) comboInp.value = '';
    }
    updateAdvanceLoanUpper();
  }

  function openAdvanceLoanModal(voucher) {
    const tIso = todayIso();
    const dept = (state.activeContext && state.activeContext.dept) || state.activeDept || '推廣組';
    const dEl = document.getElementById('al_date');
    const dueEl = document.getElementById('al_dueDate');
    document.getElementById('al_dept').value = dept;
    dEl.value = tIso;
    dueEl.value = addDaysToIso(tIso, 30);
    document.getElementById('al_bizPlan').value = '教育科學文化支出-文化支出-文化業務-圖書館業務';
    document.getElementById('al_chkCross').checked = true;
    document.getElementById('al_chkWire').checked = true;

    const alDrop = document.getElementById('al_voucherComboDropdown');
    if (alDrop) alDrop.classList.add('hidden');
    fillAdvanceLoanFieldsFromVoucher(voucher || null);
    openModal('advanceLoanModal');
  }

  function readAdvanceLoanFormData() {
    return {
      formType: 'advance-loan',
      dept: (document.getElementById('al_dept').value || '').trim(),
      date: document.getElementById('al_date').value || todayIso(),
      dueDate: document.getElementById('al_dueDate').value || '',
      bizPlan: (document.getElementById('al_bizPlan').value || '').trim(),
      workPlan: (document.getElementById('al_workPlan').value || '').trim(),
      useCategory: (document.getElementById('al_useCategory').value || '').trim(),
      voucherDate: (document.getElementById('al_voucherDate').value || '').trim(),
      voucherCode: (document.getElementById('al_voucherCode').value || '').trim(),
      chkCross: Boolean(document.getElementById('al_chkCross').checked),
      chkWire: Boolean(document.getElementById('al_chkWire').checked),
      purpose: (document.getElementById('al_purpose').value || '').trim(),
      amount: Math.round(Number(document.getElementById('al_amount').value || 0) || 0),
      payee: (document.getElementById('al_payee').value || '').trim()
    };
  }

  function resolveExpenseSplitRowFromVoucher(v) {
    const vt = (v.baseCode && state.voucherTypeMap[v.baseCode]) || (v.code3 && state.voucherTypeMap[v.code3]) || null;
    const pfx = (vt && vt.prefix) ? vt.prefix.replace(/[\-－]+$/, '') : (v.prefix ? v.prefix.replace(/[\-－]+$/, '') : '');
    const c3 = v.code3 || (v.baseCode ? v.baseCode.slice(-3) : '');
    return {
      planName: v.source || (pfx ? pfx.split('-')[0] : ''),
      subjectName: (pfx || v.category || '') + (c3 ? ' (' + c3 + ')' : ''),
      amount: Math.round(Number(v.totalAmount) || 0)
    };
  }

  function updateExpenseSplitTotal() {
    const el = document.getElementById('es_totalSummary');
    if (!el) return;
    let sum = 0;
    document.querySelectorAll('#es_rowsContainer .es-amount').forEach(function (inp) {
      sum += Math.round(Number(inp.value || 0) || 0);
    });
    el.textContent = '總金額：$' + fmtMoney(sum) + ' ｜ 大寫：' + amountToChineseUpper(sum) + ' 元整';
  }

  function addExpenseSplitRow(item) {
    const container = document.getElementById('es_rowsContainer');
    if (!container) return;
    if (container.querySelectorAll('.es-row').length >= 4) {
      showToast('支出科目分攤表最多 4 列。', 'error');
      return;
    }
    const row = document.createElement('div');
    row.className = 'es-row grid grid-cols-12 gap-2 items-center bg-white border border-slate-200 rounded-lg p-2';
    const d = item || {};
    row.innerHTML =
      '<div class="col-span-12 sm:col-span-4"><input type="text" class="form-input text-xs es-plan" placeholder="計畫名稱" value="' + esc(d.planName || '') + '" /></div>' +
      '<div class="col-span-12 sm:col-span-5"><input type="text" class="form-input text-xs es-subj" placeholder="用途別科目名稱 (例如：115年多元-一般事務費 (227))" value="' + esc(d.subjectName || '') + '" /></div>' +
      '<div class="col-span-10 sm:col-span-2"><input type="number" class="form-input text-xs font-mono es-amount" placeholder="金額" value="' + (Number(d.amount) > 0 ? Math.round(Number(d.amount)) : '') + '" /></div>' +
      '<div class="col-span-2 sm:col-span-1 text-center"><button type="button" class="es-del-btn text-red-600 hover:bg-red-50 rounded px-1.5 py-1 text-xs font-bold">✕</button></div>';
    row.querySelector('.es-amount').addEventListener('input', updateExpenseSplitTotal);
    row.querySelector('.es-del-btn').addEventListener('click', function () {
      row.remove();
      updateExpenseSplitTotal();
    });
    container.appendChild(row);
    updateExpenseSplitTotal();
  }

  function applyVoucherToExpenseSplit(v) {
    if (!v) return;
    if (!document.getElementById('es_sharedDesc').value.trim()) {
      document.getElementById('es_sharedDesc').value = v.summary || '';
    }
    const data = resolveExpenseSplitRowFromVoucher(v);
    const emptyRow = Array.from(document.querySelectorAll('#es_rowsContainer .es-row')).find(function (r) {
      return !r.querySelector('.es-plan').value.trim()
        && !r.querySelector('.es-subj').value.trim()
        && !r.querySelector('.es-amount').value.trim();
    });
    if (emptyRow) {
      emptyRow.querySelector('.es-plan').value = data.planName || '';
      emptyRow.querySelector('.es-subj').value = data.subjectName || '';
      emptyRow.querySelector('.es-amount').value = data.amount > 0 ? Math.round(data.amount) : '';
      updateExpenseSplitTotal();
    } else {
      addExpenseSplitRow(data);
    }
  }

  function openExpenseSplitModal(initialVouchers) {
    const tIso = todayIso();
    const m = tIso.match(/^(\d{4})-(\d{2})-/);
    document.getElementById('es_printDate').value = tIso;
    document.getElementById('es_rocYear').value = m ? String(Number(m[1]) - 1911) : '115';
    document.getElementById('es_month').value = m ? String(Number(m[2])) : '1';
    document.getElementById('es_copies').value = '2';
    document.getElementById('es_note').value = '原始憑證一張黏於\n支出憑證簿\n第　　冊\n第　　號';
    const container = document.getElementById('es_rowsContainer');
    container.innerHTML = '';

    const list = Array.isArray(initialVouchers) ? initialVouchers : [];
    if (list.length > 0) {
      document.getElementById('es_sharedDesc').value = list[0].summary || '';
      list.slice(0, 4).forEach(function (v) {
        addExpenseSplitRow(resolveExpenseSplitRowFromVoucher(v));
      });
    } else {
      document.getElementById('es_sharedDesc').value = '';
      addExpenseSplitRow({});
      addExpenseSplitRow({});
    }
    const esInp = document.getElementById('es_voucherComboInput');
    const esDrop = document.getElementById('es_voucherComboDropdown');
    if (esInp) esInp.value = '';
    if (esDrop) esDrop.classList.add('hidden');
    openModal('expenseSplitModal');
  }

  function readExpenseSplitFormData() {
    const rows = Array.from(document.querySelectorAll('#es_rowsContainer .es-row')).map(function (r) {
      return {
        planName: (r.querySelector('.es-plan').value || '').trim(),
        subjectName: (r.querySelector('.es-subj').value || '').trim(),
        amount: Math.round(Number(r.querySelector('.es-amount').value || 0) || 0)
      };
    });
    return {
      formType: 'expense-split',
      printDate: document.getElementById('es_printDate').value || todayIso(),
      rocYear: (document.getElementById('es_rocYear').value || '').trim(),
      month: (document.getElementById('es_month').value || '').trim(),
      copies: Number(document.getElementById('es_copies').value || 2),
      sharedDesc: (document.getElementById('es_sharedDesc').value || '').trim(),
      note: (document.getElementById('es_note').value || '').trim(),
      rows: rows
    };
  }

  // =========================================================================
  // --- 🧾 列扣所得 Google 表單整合（經由小工具 V5.12+ 背景靜默送出） ---
  // =========================================================================
  const TAX_FORM_VIEW_URL = 'https://docs.google.com/forms/d/e/1FAIpQLSexK5hCw16yR6ND_1gW58-204t5ZyeXceeXb88QMFkXbdBq5w/viewform';
  const extPendingTaxRequests = {};
  let extBridgeInitialized = false;

  function updateTaxExtStatusUi() {
    const badge = document.getElementById('taxExtStatusBadge');
    const silentBtn = document.getElementById('taxSubmitSilentBtn');
    const ready = Boolean(state.extBridge && state.extBridge.ready);
    const ver = (state.extBridge && state.extBridge.version) || '';
    if (badge) {
      if (ready) {
        badge.className = 'px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300';
        badge.textContent = '✅ 已連線南市圖小工具' + (ver ? ' v' + ver : '') + '（可免開網頁背景送出）';
      } else {
        badge.className = 'px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-900 border border-amber-300';
        badge.textContent = '⚠️ 未偵測到小工具 v5.12+（請改點「開啟預填表單」）';
      }
    }
    if (silentBtn) {
      silentBtn.disabled = !ready;
      silentBtn.title = ready ? '透過小工具共用 Google 登入狀態直接背景送出' : '請安裝／更新並重新載入南市圖小工具 v5.12 以上版本';
    }
  }

  function initExtBridge() {
    if (extBridgeInitialized) return;
    extBridgeInitialized = true;
    window.addEventListener('message', function (e) {
      if (e.source !== window || !e.data || e.data.source !== 'TNML_EXT') return;
      if (e.data.type === 'TNML_EXT_READY') {
        state.extBridge = { ready: true, version: String(e.data.version || '') };
        updateTaxExtStatusUi();
      } else if (e.data.type === 'TNML_SUBMIT_TAX_FORM_RESULT') {
        const reqId = e.data.requestId;
        const pending = extPendingTaxRequests[reqId];
        if (pending) {
          clearTimeout(pending.timer);
          delete extPendingTaxRequests[reqId];
          pending.resolve(e.data.result || { success: false, error: '無回應' });
        }
      }
    });
    pingExtBridge();
  }

  function pingExtBridge() {
    try {
      window.postMessage({ source: 'TNML_WEB', type: 'TNML_EXT_PING' }, '*');
    } catch (e) {}
  }

  function callExtSubmitTaxForm(payload) {
    return new Promise(function (resolve) {
      const reqId = 'tax_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
      const timer = setTimeout(function () {
        if (extPendingTaxRequests[reqId]) {
          delete extPendingTaxRequests[reqId];
          resolve({ success: false, error: '小工具連線逾時，請確認 Chrome 已安裝 v5.12+ 並重新整理本頁。' });
        }
      }, 25000);
      extPendingTaxRequests[reqId] = { resolve: resolve, timer: timer };
      window.postMessage({
        source: 'TNML_WEB',
        type: 'TNML_SUBMIT_TAX_FORM',
        requestId: reqId,
        payload: payload
      }, '*');
    });
  }

  function parseTaxMonthLabel(voucherOrNull) {
    if (voucherOrNull) {
      const mStr = String(voucherOrNull.month || '').trim();
      const m1 = mStr.match(/(\d{1,2})/);
      if (m1) {
        const n = parseInt(m1[1], 10);
        if (n >= 1 && n <= 12) return n + '月';
      }
      const dStr = String(voucherOrNull.sendDate || voucherOrNull.createDate || '').trim();
      const m2 = dStr.match(/^\d{4}-(\d{2})-/);
      if (m2) {
        const n = parseInt(m2[1], 10);
        if (n >= 1 && n <= 12) return n + '月';
      }
    }
    return (new Date().getMonth() + 1) + '月';
  }

  function collectTaxDraftFromVoucherForm() {
    const summaryEl = document.getElementById('f_summary');
    const summary = summaryEl ? summaryEl.value.trim() : '';
    const baseCodeEl = document.getElementById('f_voucherBaseCode');
    const baseCode = baseCodeEl ? baseCodeEl.value.trim() : '';
    const vt = baseCode ? state.voucherTypeMap[baseCode] : null;
    const cards = document.querySelectorAll('#payeesContainer .payee-card');
    const payees = [];
    cards.forEach(function (c) {
      const nameEl = c.querySelector('.py-name');
      const amtEl = c.querySelector('.py-amount');
      const taxEl = c.querySelector('.py-taxid');
      const phoneEl = c.querySelector('.py-phone');
      const addrEl = c.querySelector('.py-address');
      payees.push({
        payeeName: nameEl ? nameEl.value.trim() : '',
        amount: amtEl ? Number(String(amtEl.value || '').replace(/,/g, '').trim()) || 0 : 0,
        taxOrId: taxEl ? taxEl.value.trim().toUpperCase() : '',
        phone: phoneEl ? phoneEl.value.trim() : '',
        address: addrEl ? addrEl.value.trim() : ''
      });
    });
    return {
      summary: summary,
      category: vt ? (vt.category || vt.prefix || '') : '',
      month: '',
      payees: payees
    };
  }

  function openTaxWithholdingModal(voucherOrNull) {
    initExtBridge();
    pingExtBridge();
    const draft = voucherOrNull || collectTaxDraftFromVoucherForm();
    const emailEl = document.getElementById('taxEmailInput');
    const catSel = document.getElementById('taxCategorySelect');
    const catOther = document.getElementById('taxCategoryOtherInput');
    const monthSel = document.getElementById('taxMonthSelect');
    const evEl = document.getElementById('taxEventNameInput');
    const resBox = document.getElementById('taxResultSummary');
    const selAll = document.getElementById('taxSelectAllChk');

    if (emailEl) emailEl.value = (state.user && state.user.email) || '';
    const hintText = String(draft.summary || '') + ' ' + String(draft.category || '');
    if (catSel) {
      catSel.value = /稿費|設計|翻譯|執行業務/.test(hintText) ? '執行業務所得' : '個人所得';
    }
    if (catOther) {
      catOther.value = '';
      catOther.classList.add('hidden');
    }
    if (monthSel) monthSel.value = parseTaxMonthLabel(voucherOrNull);
    if (evEl) evEl.value = String(draft.summary || '').trim();
    if (resBox) { resBox.classList.add('hidden'); resBox.innerHTML = ''; }
    if (selAll) selAll.checked = true;

    const list = Array.isArray(draft.payees) && draft.payees.length > 0 ? draft.payees : [{ payeeName: '', amount: 0, taxOrId: '', phone: '', address: '' }];
    const container = document.getElementById('taxPayeesContainer');
    if (container) {
      container.innerHTML = list.map(function (p, idx) {
        const cleanName = String(p.payeeName || '').replace(/代墊$/, '').trim();
        const isChecked = Boolean(cleanName || Number(p.amount) > 0 || list.length === 1);
        return (
          '<div class="tax-payee-row border border-slate-200 rounded-xl p-3 bg-white space-y-2.5" data-idx="' + idx + '">' +
            '<div class="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-100">' +
              '<label class="inline-flex items-center gap-2 cursor-pointer font-bold text-xs text-slate-800">' +
                '<input type="checkbox" class="tax-row-chk w-4 h-4 rounded border-slate-300" ' + (isChecked ? 'checked' : '') + ' />' +
                '<span>受款人 #' + (idx + 1) + (cleanName ? ' — ' + esc(cleanName) : '') + '</span>' +
              '</label>' +
              '<div class="flex items-center gap-2">' +
                '<span class="tax-row-status text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">待送出</span>' +
                '<button type="button" class="tax-row-prefill-btn px-2 py-1 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-bold">🌐 開啟預填</button>' +
              '</div>' +
            '</div>' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">' +
              '<div>' +
                '<label class="block text-[11px] text-slate-500 mb-0.5">講師姓名 <span class="text-red-500">*</span></label>' +
                '<input type="text" class="form-input text-xs tax-name" value="' + esc(cleanName) + '" placeholder="姓名" />' +
              '</div>' +
              '<div>' +
                '<label class="block text-[11px] text-slate-500 mb-0.5">身分證字號／居留證號 <span class="text-red-500">*</span></label>' +
                '<input type="text" class="form-input text-xs font-mono uppercase tax-id" value="' + esc(p.taxOrId || '') + '" placeholder="例如 A123456789" />' +
              '</div>' +
              '<div>' +
                '<label class="block text-[11px] text-slate-500 mb-0.5">連絡電話 <span class="text-red-500">*</span></label>' +
                '<input type="text" class="form-input text-xs tax-phone" value="' + esc(p.phone || '') + '" placeholder="電話或手機" />' +
              '</div>' +
              '<div>' +
                '<label class="block text-[11px] text-slate-500 mb-0.5">金額 <span class="text-red-500">*</span></label>' +
                '<input type="number" class="form-input text-xs font-mono tax-amount" value="' + (Number(p.amount) > 0 ? Math.round(Number(p.amount)) : '') + '" placeholder="金額" />' +
              '</div>' +
              '<div class="sm:col-span-2 lg:col-span-4">' +
                '<label class="block text-[11px] text-slate-500 mb-0.5">講師地址 <span class="text-red-500">*</span></label>' +
                '<input type="text" class="form-input text-xs tax-address" value="' + esc(p.address || '') + '" placeholder="戶籍／通訊地址" />' +
              '</div>' +
              '<div>' +
                '<label class="block text-[11px] text-slate-500 mb-0.5">是否為外籍講師（選填）</label>' +
                '<select class="form-select text-xs tax-foreign">' +
                  '<option value="">（非外籍免填）</option>' +
                  '<option value="否">否</option>' +
                  '<option value="是">是（需附居留證影本者請點開啟預填）</option>' +
                '</select>' +
              '</div>' +
              '<div class="sm:col-span-1 lg:col-span-3">' +
                '<label class="block text-[11px] text-slate-500 mb-0.5">外籍講師居留證（選填，非外籍免填）</label>' +
                '<input type="text" class="form-input text-xs tax-arc" value="" placeholder="非外籍講師免填" />' +
              '</div>' +
            '</div>' +
          '</div>'
        );
      }).join('');

      container.querySelectorAll('.tax-row-prefill-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const rowEl = btn.closest('.tax-payee-row');
          if (!rowEl) return;
          const payload = readTaxRowPayload(rowEl);
          window.open(buildTaxPrefillUrl(payload), '_blank', 'noopener');
        });
      });
    }

    updateTaxExtStatusUi();
    openModal('taxWithholdingModal');
  }

  function readTaxRowPayload(rowEl) {
    const catSel = document.getElementById('taxCategorySelect');
    const catOther = document.getElementById('taxCategoryOtherInput');
    return {
      emailAddress: (document.getElementById('taxEmailInput').value || '').trim(),
      taxCategory: catSel ? catSel.value : '個人所得',
      taxCategoryOther: catOther ? catOther.value.trim() : '',
      month: (document.getElementById('taxMonthSelect').value || '').trim(),
      eventName: (document.getElementById('taxEventNameInput').value || '').trim(),
      lecturerName: (rowEl.querySelector('.tax-name').value || '').trim(),
      idNumber: (rowEl.querySelector('.tax-id').value || '').trim().toUpperCase(),
      phone: (rowEl.querySelector('.tax-phone').value || '').trim(),
      amount: Math.round(Number(rowEl.querySelector('.tax-amount').value || 0) || 0),
      address: (rowEl.querySelector('.tax-address').value || '').trim(),
      isForeign: (rowEl.querySelector('.tax-foreign').value || '').trim(),
      foreignArc: (rowEl.querySelector('.tax-arc').value || '').trim()
    };
  }

  function buildTaxPrefillUrl(p) {
    const u = new URLSearchParams();
    u.set('usp', 'pp_url');
    if (p.emailAddress) u.set('emailAddress', p.emailAddress);
    if (p.taxCategory === '__other_option__') {
      u.set('entry.1448382428', '__other_option__');
      if (p.taxCategoryOther) u.set('entry.1448382428.other_option_response', p.taxCategoryOther);
    } else if (p.taxCategory) {
      u.set('entry.1448382428', p.taxCategory);
    }
    if (p.month) u.set('entry.1882041603', p.month);
    if (p.lecturerName) u.set('entry.807523756', p.lecturerName);
    if (p.idNumber) u.set('entry.1363422138', p.idNumber);
    if (p.address) u.set('entry.692523530', p.address);
    if (p.phone) u.set('entry.926458297', p.phone);
    if (p.eventName) u.set('entry.1965617479', p.eventName);
    if (p.amount > 0) u.set('entry.2122929599', String(p.amount));
    if (p.isForeign) u.set('entry.859999366', p.isForeign);
    if (p.foreignArc) u.set('entry.1318637620', p.foreignArc);
    return TAX_FORM_VIEW_URL + '?' + u.toString();
  }

  function setTaxRowStatus(rowEl, text, kind) {
    const el = rowEl.querySelector('.tax-row-status');
    if (!el) return;
    el.textContent = text;
    if (kind === 'loading') el.className = 'tax-row-status text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800';
    else if (kind === 'ok') el.className = 'tax-row-status text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800';
    else if (kind === 'err') el.className = 'tax-row-status text-[11px] font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700';
    else el.className = 'tax-row-status text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600';
  }

  async function submitSelectedTaxRowsSilent() {
    if (!state.extBridge || !state.extBridge.ready) {
      showToast('未偵測到南市圖小工具 v5.12+，請先安裝／更新或改點「開啟預填表單」。', 'error');
      return;
    }
    const rows = Array.from(document.querySelectorAll('#taxPayeesContainer .tax-payee-row'))
      .filter(function (r) { const c = r.querySelector('.tax-row-chk'); return c && c.checked; });
    if (rows.length === 0) {
      showToast('請至少勾選 1 位要送出的講師／受款人。', 'error');
      return;
    }

    const payloads = [];
    for (let i = 0; i < rows.length; i++) {
      const p = readTaxRowPayload(rows[i]);
      if (!p.emailAddress || !p.emailAddress.includes('@')) {
        showToast('請填寫有效的「承辦人電子郵件」。', 'error');
        return;
      }
      if (p.taxCategory === '__other_option__' && !p.taxCategoryOther) {
        showToast('所得稅類別選擇「其他」時，請填寫類別說明。', 'error');
        return;
      }
      if (!p.eventName) {
        showToast('請填寫「活動名稱」。', 'error');
        return;
      }
      const missing = [];
      if (!p.lecturerName) missing.push('姓名');
      if (!p.idNumber) missing.push('身分證字號');
      if (!p.phone) missing.push('電話');
      if (!p.address) missing.push('地址');
      if (!p.amount || p.amount <= 0) missing.push('金額');
      if (missing.length > 0) {
        setTaxRowStatus(rows[i], '❌ 缺：' + missing.join('、'), 'err');
        showToast('受款人「' + (p.lecturerName || '#' + (i + 1)) + '」尚缺必填欄位：' + missing.join('、'), 'error');
        return;
      }
      payloads.push({ rowEl: rows[i], payload: p });
    }

    const hasForeign = payloads.some(function (x) { return x.payload.isForeign === '是'; });
    if (hasForeign) {
      if (!confirm('偵測到勾選項目含「外籍講師」，背景自動送出不會上傳居留證掃描檔。\n若需上傳檔案請按「取消」並改點該列的「開啟預填」；若確定僅送出文字資料請按「確定」。')) {
        return;
      }
    }

    const submitBtn = document.getElementById('taxSubmitSilentBtn');
    const resBox = document.getElementById('taxResultSummary');
    if (submitBtn) submitBtn.disabled = true;
    let okCount = 0;
    let failCount = 0;

    for (let i = 0; i < payloads.length; i++) {
      const item = payloads[i];
      setTaxRowStatus(item.rowEl, '⏳ 背景送出中...', 'loading');
      const res = await callExtSubmitTaxForm(item.payload);
      if (res && res.success) {
        okCount++;
        setTaxRowStatus(item.rowEl, '✅ 已背景送出', 'ok');
        const chk = item.rowEl.querySelector('.tax-row-chk');
        if (chk) chk.checked = false;
      } else {
        failCount++;
        const errMsg = (res && res.error) || '送出失敗';
        setTaxRowStatus(item.rowEl, '❌ ' + errMsg, 'err');
      }
    }

    if (submitBtn) submitBtn.disabled = !(state.extBridge && state.extBridge.ready);
    if (resBox) {
      resBox.classList.remove('hidden');
      if (failCount === 0) {
        resBox.className = 'p-3 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-semibold';
        resBox.textContent = '✅ 已全數完成！共背景自動送出 ' + okCount + ' 份「列扣所得」表單（免開網頁）。';
        showToast('已背景自動送出 ' + okCount + ' 份列扣所得表單！', 'success');
      } else {
        resBox.className = 'p-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-950 text-xs font-semibold';
        resBox.textContent = '完成：成功 ' + okCount + ' 份、失敗 ' + failCount + ' 份，請查看上方失敗項目的錯誤訊息或改用「開啟預填」。';
      }
    }
  }

  // =========================================================================
  // --- 啟動入口 ---
  // =========================================================================

  window.addEventListener('DOMContentLoaded', function () {
    document.addEventListener('wheel', function () {
      const ae = document.activeElement;
      if (ae && ae.tagName === 'INPUT' && ae.type === 'number') ae.blur();
    }, { passive: true });
    initExtBridge();
    // 頂部精簡下拉選單（單據工具 / 帳號選單）
    const closeAllUiMenus = function () {
      document.querySelectorAll('.ui-menu-panel').forEach(function (p) { p.classList.add('hidden'); });
    };
    const bindUiMenu = function (btnId, panelId) {
      const btn = document.getElementById(btnId);
      const panel = document.getElementById(panelId);
      if (!btn || !panel) return;
      btn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        const willOpen = panel.classList.contains('hidden');
        closeAllUiMenus();
        if (willOpen) panel.classList.remove('hidden');
      });
      panel.addEventListener('click', function (ev) {
        if (ev.target && ev.target.closest('button, a')) {
          closeAllUiMenus();
        }
      });
    };
    bindUiMenu('headerToolsMenuBtn', 'headerToolsMenu');
    bindUiMenu('headerUserMenuBtn', 'headerUserMenu');
    document.addEventListener('click', closeAllUiMenus);
    const hdrSplitBtn = document.getElementById('headerOpenSplitBtn');
    if (hdrSplitBtn) hdrSplitBtn.addEventListener('click', function () { openExpenseSplitModal([]); });
    const hdrAdvBtn = document.getElementById('headerOpenAdvanceBtn');
    if (hdrAdvBtn) hdrAdvBtn.addEventListener('click', function () { openAdvanceLoanModal(null); });
    // 跨科目分攤模式綁定
    const splitChk = document.getElementById('f_splitModeChk');
    if (splitChk) {
      splitChk.addEventListener('change', function () {
        const box = document.getElementById('splitVoucherBox');
        if (box) box.classList.toggle('hidden', !splitChk.checked);
        if (splitChk.checked) initSplitVoucherRows();
      });
    }
    const addSplitBtn = document.getElementById('addSplitVoucherRowBtn');
    if (addSplitBtn) {
      addSplitBtn.addEventListener('click', function () {
        const container = document.getElementById('splitVoucherRows');
        if (!container) return;
        if (container.querySelectorAll('.split-voucher-row').length >= 4) {
          showToast('跨科目分攤一次最多 4 個科目。', 'error');
          return;
        }
        const curSrc = (document.getElementById('f_source').value || '').trim();
        const tmp = document.createElement('div');
        tmp.innerHTML = buildSplitVoucherRowHtml('', curSrc, '');
        const newRow = tmp.firstElementChild;
        container.appendChild(newRow);
        bindSplitRowEvents(newRow);
        updateSplitVoucherSummary();
      });
    }
    const payeesContainerEl = document.getElementById('payeesContainer');
    if (payeesContainerEl) {
      payeesContainerEl.addEventListener('input', function (ev) {
        if (ev.target && ev.target.classList && ev.target.classList.contains('py-amount')) {
          updateSplitVoucherSummary();
        }
      });
    }
    // 預借款項申請單綁定
    const alDateEl = document.getElementById('al_date');
    if (alDateEl) {
      alDateEl.addEventListener('change', function () {
        if (alDateEl.value) document.getElementById('al_dueDate').value = addDaysToIso(alDateEl.value, 30);
      });
    }
    const alAmtEl = document.getElementById('al_amount');
    if (alAmtEl) alAmtEl.addEventListener('input', updateAdvanceLoanUpper);
    const alPrintBtn = document.getElementById('al_printBtn');
    if (alPrintBtn) {
      alPrintBtn.addEventListener('click', function () {
        openPrintWindowWithHtml(buildAdvanceLoanPrintHtml(readAdvanceLoanFormData()));
      });
    }
    const alSaveBtn = document.getElementById('al_saveJsonBtn');
    if (alSaveBtn) {
      alSaveBtn.addEventListener('click', function () {
        const d = readAdvanceLoanFormData();
        downloadJsonDraft('預借款項申請單_' + (d.voucherCode || d.date) + '.json', d);
      });
    }
    const alLoadBtn = document.getElementById('al_loadJsonBtn');
    const alLoadInp = document.getElementById('al_loadJsonInput');
    if (alLoadBtn && alLoadInp) {
      alLoadBtn.addEventListener('click', function () { alLoadInp.click(); });
      alLoadInp.addEventListener('change', function (e) {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = function () {
          try {
            const d = JSON.parse(String(reader.result || '{}'));
            document.getElementById('al_dept').value = d.dept || '';
            document.getElementById('al_date').value = d.date || todayIso();
            document.getElementById('al_dueDate').value = d.dueDate || addDaysToIso(todayIso(), 30);
            document.getElementById('al_bizPlan').value = d.bizPlan || '';
            document.getElementById('al_workPlan').value = d.workPlan || '';
            document.getElementById('al_useCategory').value = d.useCategory || '';
            document.getElementById('al_voucherDate').value = d.voucherDate || '';
            document.getElementById('al_voucherCode').value = d.voucherCode || '';
            document.getElementById('al_chkCross').checked = d.chkCross !== false;
            document.getElementById('al_chkWire').checked = d.chkWire !== false;
            document.getElementById('al_purpose').value = d.purpose || '';
            document.getElementById('al_amount').value = d.amount || '';
            document.getElementById('al_payee').value = d.payee || '';
            updateAdvanceLoanUpper();
            showToast('已載入預借申請單草稿！', 'success');
          } catch (err) {
            showToast('草稿讀取失敗：' + err.message, 'error');
          }
          e.target.value = '';
        };
        reader.readAsText(f);
      });
    }
    // 預借款項申請單智慧搜尋下拉選單綁定
    const alComboInp = document.getElementById('al_voucherComboInput');
    const alComboTog = document.getElementById('al_voucherComboToggle');
    const alComboDrop = document.getElementById('al_voucherComboDropdown');
    const alClearBtn = document.getElementById('al_clearVoucherBtn');
    const pickAlVoucher = function (v) {
      fillAdvanceLoanFieldsFromVoucher(v);
      if (alComboDrop) alComboDrop.classList.add('hidden');
      showToast('已帶入簽付單：' + (v.voucherCode || ''), 'success');
    };
    if (alComboInp && alComboDrop) {
      alComboInp.addEventListener('input', function () {
        renderVoucherComboItems(alComboDrop, alComboInp.value, pickAlVoucher);
      });
      alComboInp.addEventListener('focus', function () {
        renderVoucherComboItems(alComboDrop, alComboInp.value, pickAlVoucher);
      });
      alComboInp.addEventListener('blur', function () {
        setTimeout(function () { alComboDrop.classList.add('hidden'); }, 150);
      });
    }
    if (alComboTog && alComboInp && alComboDrop) {
      alComboTog.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      alComboTog.addEventListener('click', function () {
        if (!alComboDrop.classList.contains('hidden')) {
          alComboDrop.classList.add('hidden');
          return;
        }
        renderVoucherComboItems(alComboDrop, '', pickAlVoucher);
        alComboInp.focus();
      });
    }
    if (alClearBtn) {
      alClearBtn.addEventListener('click', function () {
        fillAdvanceLoanFieldsFromVoucher(null);
        if (alComboDrop) alComboDrop.classList.add('hidden');
      });
    }

    // 支出科目分攤表綁定（智慧搜尋下拉選單）
    const openEsBtn = document.getElementById('openExpenseSplitFromRecordsBtn');
    if (openEsBtn) openEsBtn.addEventListener('click', function () { openExpenseSplitModal([]); });
    const esComboInp = document.getElementById('es_voucherComboInput');
    const esComboTog = document.getElementById('es_voucherComboToggle');
    const esComboDrop = document.getElementById('es_voucherComboDropdown');
    const pickEsVoucher = function (v) {
      applyVoucherToExpenseSplit(v);
      if (esComboInp) esComboInp.value = '';
      if (esComboDrop) esComboDrop.classList.add('hidden');
    };
    if (esComboInp && esComboDrop) {
      esComboInp.addEventListener('input', function () {
        renderVoucherComboItems(esComboDrop, esComboInp.value, pickEsVoucher);
      });
      esComboInp.addEventListener('focus', function () {
        renderVoucherComboItems(esComboDrop, esComboInp.value, pickEsVoucher);
      });
      esComboInp.addEventListener('blur', function () {
        setTimeout(function () { esComboDrop.classList.add('hidden'); }, 150);
      });
    }
    if (esComboTog && esComboInp && esComboDrop) {
      esComboTog.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
      esComboTog.addEventListener('click', function () {
        if (!esComboDrop.classList.contains('hidden')) {
          esComboDrop.classList.add('hidden');
          return;
        }
        renderVoucherComboItems(esComboDrop, '', pickEsVoucher);
        esComboInp.focus();
      });
    }
    const esAddRowBtn = document.getElementById('es_addRowBtn');
    if (esAddRowBtn) esAddRowBtn.addEventListener('click', function () { addExpenseSplitRow({}); });
    const esPrintBtn = document.getElementById('es_printBtn');
    if (esPrintBtn) {
      esPrintBtn.addEventListener('click', function () {
        openPrintWindowWithHtml(buildExpenseSplitPrintHtml(readExpenseSplitFormData()));
      });
    }
    const esSaveBtn = document.getElementById('es_saveJsonBtn');
    if (esSaveBtn) {
      esSaveBtn.addEventListener('click', function () {
        const d = readExpenseSplitFormData();
        downloadJsonDraft('支出科目分攤表_' + d.printDate + '.json', d);
      });
    }
    const esLoadBtn = document.getElementById('es_loadJsonBtn');
    const esLoadInp = document.getElementById('es_loadJsonInput');
    if (esLoadBtn && esLoadInp) {
      esLoadBtn.addEventListener('click', function () { esLoadInp.click(); });
      esLoadInp.addEventListener('change', function (e) {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = function () {
          try {
            const d = JSON.parse(String(reader.result || '{}'));
            document.getElementById('es_printDate').value = d.printDate || todayIso();
            document.getElementById('es_rocYear').value = d.rocYear || '115';
            document.getElementById('es_month').value = String(d.month || 1);
            document.getElementById('es_copies').value = String(d.copies || 2);
            document.getElementById('es_sharedDesc').value = d.sharedDesc || '';
            document.getElementById('es_note').value = d.note || '';
            const c = document.getElementById('es_rowsContainer');
            c.innerHTML = '';
            (Array.isArray(d.rows) ? d.rows : []).forEach(addExpenseSplitRow);
            if (c.querySelectorAll('.es-row').length === 0) addExpenseSplitRow({});
            updateExpenseSplitTotal();
            showToast('已載入支出科目分攤表草稿！', 'success');
          } catch (err) {
            showToast('草稿讀取失敗：' + err.message, 'error');
          }
          e.target.value = '';
        };
        reader.readAsText(f);
      });
    }
    const openTaxBtn = document.getElementById('openTaxFormFromVoucherBtn');
    if (openTaxBtn) openTaxBtn.addEventListener('click', function () { openTaxWithholdingModal(null); });
    const taxCatSel = document.getElementById('taxCategorySelect');
    if (taxCatSel) {
      taxCatSel.addEventListener('change', function () {
        const oth = document.getElementById('taxCategoryOtherInput');
        if (oth) oth.classList.toggle('hidden', taxCatSel.value !== '__other_option__');
      });
    }
    const taxSelAll = document.getElementById('taxSelectAllChk');
    if (taxSelAll) {
      taxSelAll.addEventListener('change', function () {
        document.querySelectorAll('#taxPayeesContainer .tax-row-chk').forEach(function (c) { c.checked = taxSelAll.checked; });
      });
    }
    const taxSilentBtn = document.getElementById('taxSubmitSilentBtn');
    if (taxSilentBtn) taxSilentBtn.addEventListener('click', submitSelectedTaxRowsSilent);
    const taxPrefillAllBtn = document.getElementById('taxOpenPrefillAllBtn');
    if (taxPrefillAllBtn) {
      taxPrefillAllBtn.addEventListener('click', function () {
        const rows = Array.from(document.querySelectorAll('#taxPayeesContainer .tax-payee-row'))
          .filter(function (r) { const c = r.querySelector('.tax-row-chk'); return c && c.checked; });
        if (rows.length === 0) {
          showToast('請至少勾選 1 位講師／受款人。', 'error');
          return;
        }
        rows.forEach(function (r) {
          window.open(buildTaxPrefillUrl(readTaxRowPayload(r)), '_blank', 'noopener');
        });
      });
    }
    loadConfig();
    bindGlobalEvents();
    tryRestoreSavedSession();
  });
})();
