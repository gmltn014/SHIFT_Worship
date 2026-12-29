/* ==========================================================================
   [00] 전역 상수 및 API 설정 (Constants)
   ========================================================================== */
const SYNC_KEY_STORAGE = 'shift_portal_sync_key';
const SHIFT_PLAYLIST_API_URL = 'https://script.google.com/macros/s/AKfycbxmzVfQVrcLBwPYYvG3C8ox0HToKn-QWfA0Ff5dz3QHJFjlxbgjgQNAysJwp4-y4WIImg/exec';

// Supabase 연동 설정
const SUPABASE_URL = 'https://kglqxpusinxqttunkyld.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtnbHF4cHVzaW54cXR0dW5reWxkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA3NDkzOTEsImV4cCI6MjEwNjMyNTM5MX0.BfGG15jXhFzOJGW0NonWDFgc2LBrK-zMCQYUuulrXSQ';

let supabaseClient = null;
try {
  supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
} catch (e) {
  console.error('Supabase 초기화 오류:', e);
}

// 현재 화면에 로드된 주간 예배 스케줄 데이터
let currentScheduleData = null;

/* ==========================================================================
   [01] 기본 테마 및 메인 탭 전환 (Theme & Tab Navigation)
   ========================================================================== */
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('shift_theme', theme);
}

function switchTab(tabId, clickedBtn) {
  document.querySelectorAll('.tab-content').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));

  const tabs = ['conti', 'archive', 'notice', 'members', 'feedback', 'playground', 'admin', 'wiki'];
  tabs.forEach(t => {
    const sec = document.getElementById('tab-' + t);
    if (sec) sec.style.display = (t === tabId) ? 'block' : 'none';
  });

  const target = document.getElementById('tab-' + tabId);
  if (target) target.classList.add('active');

  // 전달받은 버튼이 없으면 탭 속성이나 ID로 버튼을 찾아 활성화
  if (clickedBtn) {
    clickedBtn.classList.add('active');
  } else {
    const autoBtn =
      document.getElementById('tabBtn' + tabId.charAt(0).toUpperCase() + tabId.slice(1)) ||
      document.querySelector(`.tab-btn[onclick*="'${tabId}'"]`);
    if (autoBtn) autoBtn.classList.add('active');
  }

  // 아카이브 탭 진입 시 현재 월 기준으로 갱신
  if (tabId === 'archive') {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;

    if (typeof currentArchiveYear !== 'undefined') currentArchiveYear = curYear;
    if (typeof currentArchiveMonth !== 'undefined') currentArchiveMonth = curMonth;
    if (typeof updateArchiveHeaderDisplay === 'function') {
      updateArchiveHeaderDisplay(curYear, curMonth);
    }

    if (!window.allScheduleArchive || allScheduleArchive.length === 0) {
      if (typeof loadAllArchiveData === 'function') loadAllArchiveData();
    } else if (typeof renderArchive === 'function') {
      renderArchive();
    }
  }

  if (tabId === 'notice' && (!window.allNotices || allNotices.length === 0)) loadNoticeData();
  if (tabId === 'members' && (!window.allMembersList || allMembersList.length === 0)) loadMembersData();
  if (tabId === 'feedback') loadSuggestionBoxData();
  if (tabId === 'admin') {
    syncAdminUI();
    if (typeof loadMaintenanceAdminState === 'function') loadMaintenanceAdminState();
  }
  if (tabId === 'playground') initGameModule();
  if (tabId === 'wiki') loadWikiGuideFromGitHub();
}

// 초기 테마 적용
applyTheme(localStorage.getItem('shift_theme') || 'light');

/* ==========================================================================
   [02] 관리자 인증 및 방문자 통계 (Admin Auth & Visitor Count)
   ========================================================================== */
const GENERAL_ADMIN_PW = 'shift2026';
const SUPER_ADMIN_PW = 'gmltn014';
const SESSION_KEY = 'shift_admin_authenticated';
const SUPER_SESSION_KEY = 'shift_is_super_admin';

function isAdminAuthenticated() {
  return sessionStorage.getItem(SESSION_KEY) === 'true';
}

function isSuperAdmin() {
  return sessionStorage.getItem(SUPER_SESSION_KEY) === 'true';
}

function authenticateAdmin(inputPw) {
  if (inputPw === SUPER_ADMIN_PW) {
    sessionStorage.setItem(SESSION_KEY, 'true');
    sessionStorage.setItem(SUPER_SESSION_KEY, 'true');
    syncAdminUI();
    if (typeof loadTodayVisitorCount === 'function') loadTodayVisitorCount();
    alert('⚡ 서버 최고관리자(Super Admin)로 인증되었습니다.');
    return true;
  } else if (inputPw === GENERAL_ADMIN_PW) {
    sessionStorage.setItem(SESSION_KEY, 'true');
    sessionStorage.removeItem(SUPER_SESSION_KEY);
    syncAdminUI();
    alert('일반 관리자로 로그인되었습니다.');
    return true;
  } else {
    alert('비밀번호가 올바르지 않습니다.');
    return false;
  }
}

// 오늘 접속자 수 조회 (supabaseClient 참조 버그 수정 완료)
async function loadTodayVisitorCount() {
  const countEl = document.getElementById('todayVisitorCount');
  if (!countEl) return;

  countEl.innerText = '...';

  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const todayStr = `${year}-${month}-${day}`;

  try {
    if (!supabaseClient) {
      countEl.innerText = '0';
      return;
    }

    const { count, error } = await supabaseClient
      .from('site_visits')
      .select('*', { count: 'exact', head: true })
      .eq('visited_date', todayStr);

    if (error) {
      console.error('방문자 수 조회 Supabase 오류:', error);
      countEl.innerText = '0';
      return;
    }

    countEl.innerText = count !== null ? count : 0;
  } catch (err) {
    console.error('방문자 수 조회 스크립트 오류:', err);
    countEl.innerText = '0';
  }
}
window.loadTodayVisitorCount = loadTodayVisitorCount;

function adminLogout() {
  sessionStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SUPER_SESSION_KEY);
  syncAdminUI();
  alert('관리자 모드에서 로그아웃되었습니다.');
}

function syncAdminUI() {
  const isAuth = isAdminAuthenticated();
  const isSuper = isSuperAdmin();
  const loginForm = document.getElementById('adminLoginForm');
  const dashboard = document.getElementById('adminDashboard');
  const superSec = document.getElementById('superAdminSection');
  const roleBadge = document.getElementById('adminRoleBadge');
  const pwInput = document.getElementById('adminPasswordInput');

  if (loginForm && dashboard) {
    if (isAuth) {
      loginForm.style.display = 'none';
      dashboard.style.display = 'block';
      if (pwInput) pwInput.value = '';
      if (roleBadge) {
        roleBadge.innerText = isSuper ? 'SUPER ADMIN' : '일반 관리자';
        roleBadge.style.background = isSuper ? '#3b82f6' : '#d1fae5';
        roleBadge.style.color = isSuper ? '#ffffff' : '#047857';
      }
      if (superSec) {
        superSec.style.display = isSuper ? 'block' : 'none';
      }
      if (isSuper && typeof loadTodayVisitorCount === 'function') {
        loadTodayVisitorCount();
      }
    } else {
      loginForm.style.display = 'block';
      dashboard.style.display = 'none';
      if (superSec) superSec.style.display = 'none';
    }
  }
}

function handleAdminLoginSubmit() {
  const pwInput = document.getElementById('adminPasswordInput');
  const val = pwInput ? pwInput.value.trim() : '';
  if (!val) {
    alert('비밀번호를 입력해 주세요.');
    return;
  }
  authenticateAdmin(val);
}

function checkAdminAuth(onSuccessCallback) {
  if (isAdminAuthenticated()) {
    if (typeof onSuccessCallback === 'function') {
      Promise.resolve(onSuccessCallback()).catch(err => console.error(err));
    }
    return;
  }

  const input = prompt('🔒 관리자 비밀번호를 입력해 주세요:');
  if (input === null) return;

  if (authenticateAdmin(input.trim())) {
    if (typeof onSuccessCallback === 'function') {
      Promise.resolve(onSuccessCallback()).catch(err => console.error(err));
    }
  }
}
