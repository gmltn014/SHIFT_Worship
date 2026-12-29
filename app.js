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

/* ==========================================================================
   [03] 이번 주 콘티 로드 및 화면 렌더링 (Conti Load & Render)
   ========================================================================== */

// 이번 주 일요일 날짜 문자열(YYYY-MM-DD) 계산 (2027년 이후 연도 이월 자동 대응)
function getThisSundayDateString() {
  const now = new Date();
  const dayOfWeek = now.getDay();
  const daysUntilSunday = (7 - dayOfWeek) % 7;
  const thisSunday = new Date(now);
  thisSunday.setDate(now.getDate() + daysUntilSunday);

  const yyyy = thisSunday.getFullYear();
  const mm = String(thisSunday.getMonth() + 1).padStart(2, '0');
  const dd = String(thisSunday.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

// Supabase에서 이번 주 콘티 로드 (없으면 가장 최근 주차 표시)
async function loadCurrentConti() {
  const loadingEl = document.getElementById('contiLoading');
  const containerEl = document.getElementById('contiContainer');

  if (!supabaseClient) {
    if (loadingEl) loadingEl.innerText = 'Supabase 클라이언트를 초기화하지 못했습니다.';
    return;
  }

  try {
    const thisSundayStr = getThisSundayDateString();
    const { data: sundayData, error: sundayError } = await supabaseClient
      .from('schedules')
      .select('*')
      .eq('date', thisSundayStr)
      .maybeSingle();

    if (sundayError) throw sundayError;

    if (sundayData) {
      renderContiView(sundayData);
      if (loadingEl) loadingEl.style.display = 'none';
      if (containerEl) containerEl.style.display = 'block';
      return;
    }

    const { data: latestData, error: latestError } = await supabaseClient
      .from('schedules')
      .select('*')
      .order('date', { ascending: false })
      .limit(1);

    if (latestError) throw latestError;

    if (latestData && latestData.length > 0) {
      renderContiView(latestData[0]);
      if (loadingEl) loadingEl.style.display = 'none';
      if (containerEl) containerEl.style.display = 'block';
      const dateBadge = document.getElementById('viewWorshipDate');
      if (dateBadge) dateBadge.innerText = `${latestData[0].date} (최근 주차)`;
    } else {
      if (loadingEl) loadingEl.innerText = '등록된 예배 일정이 없습니다. 콘티 관리 버튼으로 추가해 주세요.';
    }
  } catch (err) {
    console.error('콘티 로드 실패:', err);
    if (loadingEl) loadingEl.innerText = '데이터 로드 오류: ' + err.message;
  }
}

// 콘티 및 라인업 화면 렌더링
function renderContiView(item) {
  if (!item) return;
  currentScheduleData = item;

  const rawTitle = (item.worship_title || '').trim();
  const isCanceled = /^x_/i.test(rawTitle);
  const cancelReason = isCanceled ? rawTitle.replace(/^x_/i, '').trim() : '';

  const dateEl = document.getElementById('viewWorshipDate');
  const titleEl = document.getElementById('viewWorshipTitle');
  const songBoxes = document.querySelectorAll('#tab-conti .song-box');
  const songBox = songBoxes[0] || null;
  const closingBox = songBoxes[1] || null;
  const actionGroup = document.querySelector('#tab-conti .action-btn-group');
  const lineupSection = document.querySelector('.lineup-header-wrapper');
  const lineupCapture = document.getElementById('lineupCaptureArea');

  let cancelNoticeEl = document.getElementById('contiCancelNotice');
  if (!cancelNoticeEl) {
    cancelNoticeEl = document.createElement('div');
    cancelNoticeEl.id = 'contiCancelNotice';
    cancelNoticeEl.style.cssText = 'background: rgba(239, 68, 68, 0.1); border: 1px solid #ef4444; border-radius: 12px; padding: 24px; text-align: center; margin-top: 14px;';
    const cardHeader = document.querySelector('#tab-conti .card-header');
    if (cardHeader && cardHeader.parentNode) {
      cardHeader.parentNode.insertBefore(cancelNoticeEl, cardHeader.nextSibling);
    }
  }

  if (dateEl) dateEl.innerText = item.date || '';

  if (isCanceled) {
    if (titleEl) titleEl.innerHTML = '<span style="color: #ef4444;">🚫 [예배 없음]</span> ' + (cancelReason || '예배 일정이 취소되었습니다.');
    cancelNoticeEl.innerHTML =
      '<div style="font-size: 2rem; margin-bottom: 8px;">🚫</div>' +
      '<h3 style="font-size: 1.15rem; font-weight: 700; color: #ef4444; margin-bottom: 6px;">해당 주차는 예배가 없습니다</h3>' +
      '<p style="font-size: 0.95rem; color: var(--sub-text);"><strong>안내 사유:</strong> ' + (cancelReason || '사유 미입력') + '</p>';
    cancelNoticeEl.style.display = 'block';
    if (songBox) songBox.style.display = 'none';
    if (closingBox) closingBox.style.display = 'none';
    if (actionGroup) actionGroup.style.display = 'none';
    if (lineupSection) lineupSection.style.display = 'none';
    if (lineupCapture) lineupCapture.style.display = 'none';
    return;
  }

  if (cancelNoticeEl) cancelNoticeEl.style.display = 'none';
  if (songBox) songBox.style.display = 'block';
  if (closingBox) closingBox.style.display = 'block';
  if (actionGroup) actionGroup.style.display = 'grid';
  if (lineupSection) lineupSection.style.display = 'flex';
  if (lineupCapture) lineupCapture.style.display = 'block';

  if (titleEl) titleEl.innerText = rawTitle || (item.date + ' 주일예배');

  const capDate = document.getElementById('captureDate');
  const capTitle = document.getElementById('captureTitle');
  if (capDate) capDate.innerText = item.date || '';
  if (capTitle) capTitle.innerText = rawTitle || (item.date + ' 주일예배');

  // 1. 본 찬양 목록 출력
  const songEl = document.getElementById('viewSongList');
  if (songEl) {
    if (!item.song_list) {
      songEl.innerText = '등록된 곡 목록이 없습니다.';
    } else {
      const songLines = item.song_list.split('\n').map(s => s.trim()).filter(Boolean);
      songEl.innerHTML = songLines.map(line =>
        `<div style="margin-bottom: 6px;"><span>${line}</span></div>`
      ).join('');
    }
  }

  // 2. 결단 찬양 출력
  const closingEl = document.getElementById('viewClosingSong');
  if (closingEl) {
    closingEl.innerText = item.closing_song || '해당 없음';
  }

  setupLinkBtn('btnClosingSheet', item.closing_sheet_url);
  setupLinkBtn('btnClosingYoutube', item.closing_youtube_url);
  setupLinkBtn('btnSheet', item.sheet_url);
  setupLinkBtn('btnYoutube', buildYoutubePlaylistUrl(item.youtube_url));
  setupLinkBtn('btnMonitoring', item.monitoring_url);

  // 3. 세션 라인업 출력
  const setSession = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.innerText = (val && val.trim() !== '' && val.trim() !== 'X') ? val.trim() : '-';
  };

  setSession('viewLeader', item.leader);
  setSession('viewVocal', item.vocal);
  setSession('viewKeyboard1', item.keyboard1);
  setSession('viewKeyboard2', item.keyboard2);
  setSession('viewDrum', item.drum);
  setSession('viewGuitar', item.guitar);
  setSession('viewBass', item.bass);
  setSession('viewSound', item.sound);
  setSession('viewBroadcast', item.broadcast);
  setSession('viewPrompter', item.prompter || item.Prompter);
  setSession('viewVideo', item.video || item.Video);
}

/* ==========================================================================
   [04] 라인업 복사, 이미지 저장, 링크/유튜브 유틸 (Lineup & YouTube Utils)
   ========================================================================== */
function copyLineupText() {
  const getText = (id) => {
    const el = document.getElementById(id);
    return el ? el.innerText.trim() : '-';
  };

  const dateStr = currentScheduleData?.date || getText('viewWorshipDate');
  const kb1 = currentScheduleData?.keyboard1 || getText('viewKeyboard1');
  const kb2 = currentScheduleData?.keyboard2 || getText('viewKeyboard2');
  const kbParts = [];
  if (kb1 && !['X', 'x', '-'].includes(kb1)) kbParts.push(`${kb1} (메인)`);
  if (kb2 && !['X', 'x', '-'].includes(kb2)) kbParts.push(`${kb2} (세컨)`);
  const kbText = kbParts.length > 0 ? kbParts.join(', ') : '-';

  const formattedDate = dateStr
    ? dateStr.replace(/^20(\d{2})[-/.](\d{2})[-/.](\d{2}).*$/, '$1/$2/$3')
    : '날짜 미정';

  const message =
`${formattedDate} 라인업입니다. 수정 필요하시면 말씀해주세요!

SHIFT
(we will Sing Higher and Imagine Forever. Thanks God.)

Worship Leader ${currentScheduleData?.leader || getText('viewLeader') || ''}
Vocal ${currentScheduleData?.vocal || getText('viewVocal') || ''}
Keyboard ${kbText || ''}
Drum ${currentScheduleData?.drum || getText('viewDrum') || ''}
E.Guitar ${currentScheduleData?.guitar || getText('viewGuitar') || ''}
Bass ${currentScheduleData?.bass || getText('viewBass') || ''}

Live Operations
Sound ${currentScheduleData?.sound || getText('viewSound') || ''}
Broadcast ${currentScheduleData?.broadcast || getText('viewBroadcast') || ''}
Prompter ${currentScheduleData?.prompter || currentScheduleData?.Prompter || getText('viewPrompter') || ''}
Post Production
Video Editor ${currentScheduleData?.video || currentScheduleData?.Video || getText('viewVideo') || ''}`;

  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(message).then(() => {
      alert('📋 이번 주 라인업이 복사되었습니다!\n단톡방에 붙여넣기 하세요.');
    }).catch(() => fallbackCopy(message));
  } else {
    fallbackCopy(message);
  }
}

function fallbackCopy(text) {
  const textArea = document.createElement('textarea');
  textArea.value = text;
  textArea.style.position = 'fixed';
  textArea.style.left = '-9999px';
  document.body.appendChild(textArea);
  textArea.focus();
  textArea.select();
  try {
    document.execCommand('copy');
    alert('📋 이번 주 라인업이 복사되었습니다!');
  } catch (err) {
    alert('복사에 실패했습니다.');
  }
  document.body.removeChild(textArea);
}

function downloadLineupImage() {
  const captureEl = document.getElementById('lineupCaptureArea');
  if (!captureEl) return;

  if (typeof html2canvas === 'undefined') {
    alert('이미지 생성 도구를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.');
    return;
  }

  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const dateStr = currentScheduleData?.date || document.getElementById('viewWorshipDate')?.innerText || '예배';

  html2canvas(captureEl, {
    scale: 2,
    backgroundColor: isDark ? '#1e293b' : '#ffffff',
    useCORS: true
  }).then(canvas => {
    const link = document.createElement('a');
    link.download = `${dateStr}_SHIFT_라인업.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }).catch(err => {
    console.error('이미지 저장 오류:', err);
    alert('이미지 생성 중 오류가 발생했습니다.');
  });
}

function setupLinkBtn(elementId, url) {
  const btn = document.getElementById(elementId);
  if (!btn) return;
  if (url && url.trim().length > 0) {
    btn.href = url.trim();
    btn.style.display = 'inline-flex';
  } else {
    btn.style.display = 'none';
  }
}

function extractYoutubeVideoId(urlOrText) {
  if (!urlOrText) return null;
  const regExp = /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/;
  const match = urlOrText.match(regExp);
  if (match && match[1]) return match[1];
  const trimmed = urlOrText.trim();
  if (/^[\w-]{11}$/.test(trimmed)) return trimmed;
  return null;
}

function buildYoutubePlaylistUrl(rawInput) {
  if (!rawInput || rawInput.trim() === '') return '';
  const trimmed = rawInput.trim();
  if (trimmed.includes('list=')) return trimmed;

  const tokens = trimmed.split(/[\r\n,\s]+/);
  const videoIds = [];
  tokens.forEach(token => {
    const id = extractYoutubeVideoId(token);
    if (id && !videoIds.includes(id)) videoIds.push(id);
  });

  if (videoIds.length > 1) return `https://www.youtube.com/watch_videos?video_ids=${videoIds.join(',')}`;
  if (videoIds.length === 1) return `https://www.youtube.com/watch?v=${videoIds[0]}`;
  return trimmed;
}

/* ==========================================================================
   [05] 멤버 데이터 로드 및 파트별 드롭다운 헬퍼 (Members & Part Dropdowns)
   ========================================================================== */
let allMembersList = [];

async function loadMembersData() {
  try {
    const { data, error } = await supabaseClient
      .from('members')
      .select('*')
      .order('name');

    if (error) throw error;
    allMembersList = data || [];

    const loadingEl = document.getElementById('membersLoading');
    if (loadingEl) loadingEl.style.display = 'none';
    renderMembers();
  } catch (err) {
    console.error('명단 로드 실패:', err);
    const loadingEl = document.getElementById('membersLoading');
    if (loadingEl) loadingEl.innerText = '명단 로드 실패: ' + err.message;
  }
}

// 활동 중인 멤버 중 특정 파트에 해당하는 인원만 필터링 (가나다순 정렬)
function getMembersByPart(partKeyword) {
  if (!allMembersList || allMembersList.length === 0) return [];
  const target = (partKeyword || '').toLowerCase().trim();

  return allMembersList.filter(m => {
    if ((m.active || '').trim() !== '활동 중') return false;
    if (!target || target === 'all') return true;

    const source = [
      m.main_category,
      m.category,
      m.main_part,
      m.part_b,
      m.part_tag,
      m.role,
      m.part
    ].filter(Boolean).join(' ').toLowerCase();

    switch (target) {
      case 'leader':
      case '리더':
        return /leader|리더|인도|워십리더/i.test(source);
      case 'vocal':
      case '보컬':
        return /vocal|보컬|싱어/i.test(source);
      case 'keyboard':
      case '건반':
        return /keyboard|건반|피아노|신디/i.test(source);
      case 'drum':
      case '드럼':
        return /drum|드럼/i.test(source);
      case 'guitar':
      case '기타':
        return /guitar|기타|어쿠스틱|일렉/i.test(source);
      case 'bass':
      case '베이스':
        return /bass|베이스/i.test(source);
      case 'sound':
      case '음향':
        return /sound|음향|믹서|엔지니어/i.test(source);
      case 'broadcast':
      case '방송':
      case '중계':
        return /broadcast|방송|중계|카메라/i.test(source);
      case 'prompter':
      case '자막':
      case 'subtitle':
        return /prompter|자막|subtitle|ppt|프롬프터/i.test(source);
      case 'video':
      case '영상':
        return /video|영상|편집|미디어|촬영/i.test(source);
      default:
        return source.includes(target);
    }
  }).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ko'));
}

/**
 * 콘티 라인업 파트별 드롭다운 옵션 HTML 생성기 (중복 제거 및 통합본)
 * - 드롭다운 표시: 객원 멤버는 '이름 [객원]'으로 표시
 * - 저장 값(value): 순수 '이름'만 할당
 */
function generatePartOptionsHtml(keyword, selectedVal = '', includeX = false) {
  let html = includeX
    ? `<option value="X" ${(selectedVal === 'X' || !selectedVal) ? 'selected' : ''}>X (세션 없음)</option>`
    : '<option value="">선택 안 함</option>';

  const cleanSelected = String(selectedVal || '')
    .replace(/\s*\[객원\]/g, '')
    .replace(/\s*\(직접입력\)$/g, '')
    .trim();

  const matchedMembers = getMembersByPart(keyword);
  let isValueMatched = false;

  matchedMembers.forEach(m => {
    const isGuest = m.is_guest === true ||
      String(m.role_type).toLowerCase() === 'guest' ||
      /객원|guest/i.test([m.main_part, m.part, m.part_b, m.part_tag].filter(Boolean).join(' '));

    const optionValue = m.name;
    const optionLabel = isGuest ? `${m.name} [객원]` : m.name;
    const isSelected = cleanSelected === m.name ? 'selected' : '';
    if (isSelected) isValueMatched = true;

    html += `<option value="${optionValue}" ${isSelected}>${optionLabel}</option>`;
  });

  // 기존 DB에 저장된 이름이 목록에 없더라도 유지
  if (cleanSelected && cleanSelected !== 'X' && !isValueMatched) {
    html += `<option value="${cleanSelected}" selected>${cleanSelected}</option>`;
  }

  return html;
}

function populateAllLineupSelects(currentItem = {}) {
  const leaderSel = document.getElementById('adminLeader');
  if (leaderSel) leaderSel.innerHTML = generatePartOptionsHtml('leader', currentItem.leader || '', false);

  const rawVocals = (currentItem.vocal || '').split(/[,/]+/).map(v => v.trim()).filter(Boolean);
  for (let i = 1; i <= 4; i++) {
    const sel = document.getElementById(`adminVocalSelect${i}`);
    if (sel) sel.innerHTML = generatePartOptionsHtml('vocal', rawVocals[i - 1] || '', false);
  }

  const setSession = (id, keyword, val) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = generatePartOptionsHtml(keyword, val || 'X', true);
  };

  setSession('adminKeyboard1', 'keyboard', currentItem.keyboard1 || 'X');
  setSession('adminKeyboard2', 'keyboard', currentItem.keyboard2 || 'X');
  setSession('adminDrum', 'drum', currentItem.drum || 'X');
  setSession('adminGuitar', 'guitar', currentItem.guitar || 'X');
  setSession('adminBass', 'bass', currentItem.bass || 'X');

  const setMedia = (id, keyword, val) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = generatePartOptionsHtml(keyword, val || '', false);
  };

  setMedia('adminSound', 'sound', currentItem.sound || '');
  setMedia('adminBroadcast', 'broadcast', currentItem.broadcast || '');
  setMedia('adminPrompter', 'prompter', currentItem.prompter || currentItem.Prompter || currentItem.subtitle || '');
  setMedia('adminVideo', 'video', currentItem.video || currentItem.Video || '');
}

/* ==========================================================================
   [06] 주간 콘티 및 라인업 관리 모달 (Conti Admin Modal)
   ========================================================================== */
async function openContiAdminModal() {
  checkAdminAuth(async () => {
    try {
      if (!allMembersList || allMembersList.length === 0) {
        await loadMembersData();
      }
      await setupContiAdminForm();
    } catch (e) {
      console.warn('콘티 폼 설정 중 경고:', e);
    }
    const modal = document.getElementById('contiAdminModal');
    if (modal) modal.style.display = 'flex';
  });
}

function closeContiAdminModal() {
  const modal = document.getElementById('contiAdminModal');
  if (modal) modal.style.display = 'none';
}

function generateSongInputFields(count, initialSongs = []) {
  const container = document.getElementById('adminSongInputsContainer');
  if (!container) return;

  container.innerHTML = '';
  for (let i = 1; i <= count; i++) {
    const val = initialSongs[i - 1] || '';
    const row = document.createElement('div');
    row.style.cssText = 'display: flex; align-items: center; gap: 8px;';
    row.innerHTML = `
      <span style="font-size: 0.85rem; font-weight: 700; width: 22px; text-align: right; color: var(--sub-text);">${i}.</span>
      <input type="text" class="admin-song-input" data-index="${i}" value="${val}" placeholder="${i}번째 곡명 및 코드 (예: 시선 - E)" style="flex: 1; padding: 8px 10px; border-radius: 6px; border: 1px solid var(--border-color); background: var(--bg-color); color: var(--text-color); font-size: 0.88rem;">
    `;
    container.appendChild(row);
  }
}

async function setupContiAdminForm() {
  if (!allMembersList || allMembersList.length === 0) {
    await loadMembersData();
  }

  const thisSundayStr = getThisSundayDateString();
  const currentItem = currentScheduleData || {};

  document.getElementById('adminContiDate').value = currentItem.date || thisSundayStr;
  document.getElementById('adminContiTitle').value = currentItem.worship_title || '';
  document.getElementById('adminClosingSong').value = currentItem.closing_song || '';
  document.getElementById('adminYoutubeUrl').value = currentItem.youtube_url || '';
  document.getElementById('adminSheetUrl').value = currentItem.sheet_url || '';
  document.getElementById('adminMonitoringUrl').value = currentItem.monitoring_url || '';

  populateAllLineupSelects(currentItem);

  const rawSongList = currentItem.song_list || '';
  let songs = [];
  if (rawSongList.trim()) {
    songs = rawSongList.split(/\r?\n/).map(line => line.replace(/^\d+[\.\)\-\s]\s*/, '').trim()).filter(Boolean);
  }

  const songCount = songs.length > 0 ? Math.min(Math.max(songs.length, 1), 6) : 4;
  const countSelect = document.getElementById('adminSongCountSelect');
  if (countSelect) countSelect.value = String(songCount);

  generateSongInputFields(songCount, songs);
}

function parseAndFormatYoutubeInput(rawText) {
  if (!rawText || !rawText.trim()) return '';
  const trimmed = rawText.trim();
  if (trimmed.includes('list=')) return trimmed;

  const tokens = trimmed.split(/[\r\n,\s]+/);
  const videoIds = [];
  tokens.forEach(token => {
    const id = extractYoutubeVideoId(token);
    if (id && !videoIds.includes(id)) videoIds.push(id);
  });

  if (videoIds.length > 0) return videoIds.join(', ');
  return trimmed;
}

function formatYoutubeInputHelper() {
  const textarea = document.getElementById('adminYoutubeUrl');
  if (!textarea) return;
  textarea.value = parseAndFormatYoutubeInput(textarea.value);
  alert('유튜브 영상 코드가 정리되었습니다!');
}

async function handleSaveConti(e) {
  e.preventDefault();

  const date = document.getElementById('adminContiDate').value;
  const worship_title = document.getElementById('adminContiTitle').value.trim();
  const closing_song = document.getElementById('adminClosingSong').value.trim();
  const rawYoutube = document.getElementById('adminYoutubeUrl').value.trim();
  const sheet_url = document.getElementById('adminSheetUrl').value.trim();
  const monitoring_url = document.getElementById('adminMonitoringUrl').value.trim();
  const submitBtn = document.getElementById('btnSaveContiSubmit');

  const songInputs = document.querySelectorAll('.admin-song-input');
  const songLines = [];
  songInputs.forEach((input, idx) => {
    const val = input.value.trim();
    if (val) songLines.push(`${idx + 1}. ${val}`);
  });
  const song_list = songLines.join('\n');
  const youtube_url = parseAndFormatYoutubeInput(rawYoutube);

  const vocalArr = [];
  for (let i = 1; i <= 4; i++) {
    const val = document.getElementById(`adminVocalSelect${i}`)?.value.trim();
    if (val && val !== 'X' && !vocalArr.includes(val)) vocalArr.push(val);
  }
  const vocal = vocalArr.length > 0 ? vocalArr.join(', ') : null;

  const getVal = (id) => {
    const val = document.getElementById(id)?.value.trim();
    return val || null;
  };

  const payload = {
    date,
    worship_title: worship_title || null,
    song_list: song_list || null,
    closing_song: closing_song || null,
    youtube_url: youtube_url || null,
    sheet_url: sheet_url || null,
    monitoring_url: monitoring_url || null,
    leader: getVal('adminLeader'),
    vocal: vocal,
    keyboard1: getVal('adminKeyboard1'),
    keyboard2: getVal('adminKeyboard2'),
    drum: getVal('adminDrum'),
    guitar: getVal('adminGuitar'),
    bass: getVal('adminBass'),
    sound: getVal('adminSound'),
    broadcast: getVal('adminBroadcast'),
    prompter: getVal('adminPrompter'),
    video: getVal('adminVideo')
  };

  submitBtn.disabled = true;
  submitBtn.innerText = '저장 중...';

  try {
    const { data: existing, error: checkError } = await supabaseClient
      .from('schedules')
      .select('id')
      .eq('date', date)
      .maybeSingle();
    if (checkError) throw checkError;

    if (existing && existing.id) {
      const { error: updateError } = await supabaseClient.from('schedules').update(payload).eq('id', existing.id);
      if (updateError) throw updateError;
      alert('콘티 및 라인업이 수정되었습니다! ✨');
    } else {
      const { error: insertError } = await supabaseClient.from('schedules').insert([payload]);
      if (insertError) throw insertError;
      alert('새로운 콘티 및 라인업이 등록되었습니다! ✨');
    }

    closeContiAdminModal();
    await loadCurrentConti();
  } catch (err) {
    console.error('콘티 저장 오류:', err);
    alert('저장에 실패했습니다: ' + err.message);
  } finally {
    submitBtn.disabled = false;
    submitBtn.innerText = '저장하기';
  }
}

/* ==========================================================================
   [07] 월간 라인업 일괄 관리 모듈 (Month Lineup Modal)
   ========================================================================== */
let currentMonthSundays = [];
let currentMonthSchedulesMap = {};

async function openMonthLineupModal() {
  checkAdminAuth(async () => {
    if (!allMembersList || allMembersList.length === 0) {
      await loadMembersData();
    }

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const defaultMonth = `${yyyy}-${mm}`;

    const picker = document.getElementById('monthLineupPicker');
    if (picker) picker.value = defaultMonth;

    await loadMonthLineupData(defaultMonth);
    const modal = document.getElementById('monthLineupModal');
    if (modal) modal.style.display = 'flex';
  });
}

function closeMonthLineupModal() {
  const modal = document.getElementById('monthLineupModal');
  if (modal) modal.style.display = 'none';
}

function getAllSundaysInMonth(year, month) {
  const sundays = [];
  const date = new Date(year, month - 1, 1);
  while (date.getMonth() === month - 1) {
    if (date.getDay() === 0) {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, '0');
      const d = String(date.getDate()).padStart(2, '0');
      sundays.push(`${y}-${m}-${d}`);
    }
    date.setDate(date.getDate() + 1);
  }
  return sundays;
}

async function loadMonthLineupData(yearMonthStr) {
  if (!yearMonthStr) return;
  const [y, m] = yearMonthStr.split('-').map(Number);
  currentMonthSundays = getAllSundaysInMonth(y, m);

  const tbody = document.getElementById('monthLineupTableBody');
  if (tbody) tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 20px; color: var(--sub-text);">데이터를 조회 중입니다...</td></tr>';

  try {
    if (!allMembersList || allMembersList.length === 0) {
      await loadMembersData();
    }

    const { data, error } = await supabaseClient
      .from('schedules')
      .select('*')
      .like('date', `${yearMonthStr}%`);

    if (error) throw error;

    currentMonthSchedulesMap = {};
    (data || []).forEach(row => {
      currentMonthSchedulesMap[row.date] = row;
    });

    renderMonthLineupTable();
  } catch (err) {
    console.error('월간 라인업 로드 오류:', err);
    if (tbody) tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; color: #ef4444; padding: 20px;">오류: ${err.message}</td></tr>`;
  }
}

function renderMonthLineupTable() {
  const tbody = document.getElementById('monthLineupTableBody');
  if (!tbody) return;

  tbody.innerHTML = currentMonthSundays.map(dateStr => {
    const item = currentMonthSchedulesMap[dateStr] || {};
    const isCanceled = /^x_/i.test((item.worship_title || '').trim());
    const rawVocals = (item.vocal || '').split(/[,/]+/).map(v => v.trim()).filter(Boolean);

    let vocalHtml = '<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4px;">';
    for (let i = 1; i <= 4; i++) {
      vocalHtml += `
        <select id="m_vocal_${dateStr}_${i}" style="width: 100%; padding: 4px; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-color); color: var(--text-color); font-size: 0.78rem;">
          ${generatePartOptionsHtml('vocal', rawVocals[i - 1] || '', false)}
        </select>
      `;
    }
    vocalHtml += '</div>';

    const prompterVal = item.prompter || item.Prompter || item.subtitle || '';
    const videoVal = item.video || item.Video || '';

    return `
      <tr style="border-bottom: 1px solid var(--border-color); ${isCanceled ? 'background: rgba(239, 68, 68, 0.05);' : ''}">
        <td style="padding: 10px 8px; font-weight: 700; vertical-align: top; text-align: center;">
          <span class="worship-date-badge" style="font-size: 0.75rem; margin-bottom: 2px;">${dateStr}</span>
          ${isCanceled ? '<div style="color: #ef4444; font-size: 0.7rem; font-weight: 700; margin-top: 2px;">🚫 예배 없음</div>' : ''}
        </td>
        <td style="padding: 6px; vertical-align: top;">
          <select id="m_leader_${dateStr}" style="width: 100%; min-width: 85px; padding: 6px 4px; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-color); color: var(--text-color); font-size: 0.8rem;">
            ${generatePartOptionsHtml('leader', item.leader || '', false)}
          </select>
        </td>
        <td style="padding: 6px; vertical-align: top;">${vocalHtml}</td>
        <td style="padding: 6px; vertical-align: top;">
          <select id="m_kb1_${dateStr}" style="width: 100%; padding: 5px; margin-bottom: 4px; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-color); color: var(--text-color); font-size: 0.78rem;">
            ${generatePartOptionsHtml('keyboard', item.keyboard1 || 'X', true)}
          </select>
          <select id="m_kb2_${dateStr}" style="width: 100%; padding: 5px; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-color); color: var(--text-color); font-size: 0.78rem;">
            ${generatePartOptionsHtml('keyboard', item.keyboard2 || 'X', true)}
          </select>
        </td>
        <td style="padding: 6px; vertical-align: top;">
          <select id="m_drum_${dateStr}" style="width: 100%; min-width: 80px; padding: 6px 4px; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-color); color: var(--text-color); font-size: 0.8rem;">
            ${generatePartOptionsHtml('drum', item.drum || 'X', true)}
          </select>
        </td>
        <td style="padding: 6px; vertical-align: top;">
          <select id="m_guitar_${dateStr}" style="width: 100%; padding: 5px; margin-bottom: 4px; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-color); color: var(--text-color); font-size: 0.78rem;">
            ${generatePartOptionsHtml('guitar', item.guitar || 'X', true)}
          </select>
          <select id="m_bass_${dateStr}" style="width: 100%; padding: 5px; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-color); color: var(--text-color); font-size: 0.78rem;">
            ${generatePartOptionsHtml('bass', item.bass || 'X', true)}
          </select>
        </td>
        <td style="padding: 6px; vertical-align: top;">
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4px;">
            <select id="m_sound_${dateStr}" title="음향" style="padding: 4px; font-size: 0.75rem; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-color); color: var(--text-color);">
              ${generatePartOptionsHtml('sound', item.sound || '', false)}
            </select>
            <select id="m_broadcast_${dateStr}" title="방송/중계" style="padding: 4px; font-size: 0.75rem; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-color); color: var(--text-color);">
              ${generatePartOptionsHtml('broadcast', item.broadcast || '', false)}
            </select>
            <select id="m_prompter_${dateStr}" title="자막" style="padding: 4px; font-size: 0.75rem; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-color); color: var(--text-color);">
              ${generatePartOptionsHtml('prompter', prompterVal, false)}
            </select>
            <select id="m_video_${dateStr}" title="영상" style="padding: 4px; font-size: 0.75rem; border-radius: 4px; border: 1px solid var(--border-color); background: var(--bg-color); color: var(--text-color);">
              ${generatePartOptionsHtml('video', videoVal, false)}
            </select>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

async function saveAllMonthLineup() {
  const saveBtn = document.getElementById('btnSaveMonthLineup');
  saveBtn.disabled = true;
  saveBtn.innerText = '저장 중...';

  try {
    for (const dateStr of currentMonthSundays) {
      const leader = document.getElementById(`m_leader_${dateStr}`)?.value.trim() || null;
      const vocalArr = [];
      for (let i = 1; i <= 4; i++) {
        const val = document.getElementById(`m_vocal_${dateStr}_${i}`)?.value.trim();
        if (val && val !== 'X' && !vocalArr.includes(val)) vocalArr.push(val);
      }
      const vocal = vocalArr.length > 0 ? vocalArr.join(', ') : null;

      const keyboard1 = document.getElementById(`m_kb1_${dateStr}`)?.value.trim() || null;
      const keyboard2 = document.getElementById(`m_kb2_${dateStr}`)?.value.trim() || null;
      const drum = document.getElementById(`m_drum_${dateStr}`)?.value.trim() || null;
      const guitar = document.getElementById(`m_guitar_${dateStr}`)?.value.trim() || null;
      const bass = document.getElementById(`m_bass_${dateStr}`)?.value.trim() || null;
      const sound = document.getElementById(`m_sound_${dateStr}`)?.value.trim() || null;
      const broadcast = document.getElementById(`m_broadcast_${dateStr}`)?.value.trim() || null;
      const prompter = document.getElementById(`m_prompter_${dateStr}`)?.value.trim() || null;
      const video = document.getElementById(`m_video_${dateStr}`)?.value.trim() || null;

      const existing = currentMonthSchedulesMap[dateStr];
      const lineupData = {
        date: dateStr,
        leader, vocal, keyboard1, keyboard2,
        drum, guitar, bass, sound, broadcast, prompter, video
      };

      if (existing && existing.id) {
        const { error: updateErr } = await supabaseClient.from('schedules').update(lineupData).eq('id', existing.id);
        if (updateErr) throw updateErr;
      } else {
        lineupData.worship_title = `${dateStr} 주일예배`;
        const { error: insertErr } = await supabaseClient.from('schedules').insert([lineupData]);
        if (insertErr) throw insertErr;
      }
    }

    alert('한 달 라인업이 일괄 저장되었습니다! 🎉');
    closeMonthLineupModal();
    await loadCurrentConti();
  } catch (err) {
    console.error('월간 라인업 저장 오류:', err);
    alert('저장 중 오류: ' + err.message);
  } finally {
    saveBtn.disabled = false;
    saveBtn.innerText = '한 달 라인업 일괄 저장';
  }
}

/* ==========================================================================
   [08] 아카이브 모듈 - 기본 제어 및 월 이동 (Archive Controls)
   ========================================================================== */
let allScheduleArchive = [];
let archiveCurrentYear = new Date().getFullYear();
let archiveCurrentMonth = new Date().getMonth() + 1;
let isArchiveViewAll = false;
let currentArchiveSubTab = 'conti';

function updateArchiveHeaderDisplay(year, month) {
  const headerEl = document.getElementById('archiveCurrentMonthText')
    || document.getElementById('archiveCurrentMonthDisplay')
    || document.getElementById('archiveMonthTitle');
  if (!headerEl) return;

  const now = new Date();
  const validYear = (year && Number(year) > 2000) ? Number(year) : now.getFullYear();
  const validMonth = (month && Number(month) >= 1 && Number(month) <= 12)
    ? Number(month)
    : (now.getMonth() + 1);

  const formattedMonth = String(validMonth).padStart(2, '0');
  headerEl.innerText = `${validYear}년 ${formattedMonth}월`;
}

async function loadAllArchiveData() {
  const loadingEl = document.getElementById('archiveLoading');
  try {
    const { data, error } = await supabaseClient
      .from('schedules')
      .select('*')
      .order('date', { ascending: false });

    if (error) throw error;
    allScheduleArchive = data || [];
    if (loadingEl) loadingEl.style.display = 'none';

    populateLeaderFilterOptions();

    const today = new Date();
    archiveCurrentYear = today.getFullYear();
    archiveCurrentMonth = today.getMonth() + 1;

    updateMonthDisplay();
    renderArchive();
  } catch (err) {
    console.error('아카이브 로드 실패:', err);
    if (loadingEl) loadingEl.innerText = '데이터 로드 실패: ' + err.message;
  }
}

function switchArchiveSubTab(subTab) {
  currentArchiveSubTab = subTab;

  const btnConti = document.getElementById('subtab-btn-conti');
  const btnMembers = document.getElementById('subtab-btn-members');
  const btnSpecial = document.getElementById('subtab-btn-special');

  const listConti = document.getElementById('archiveContiList');
  const listMembers = document.getElementById('archiveMembersList');
  const listSpecial = document.getElementById('archiveSpecialList');
  const btnReq = document.getElementById('btnLineupChangeRequest');

  if (btnConti) btnConti.className = 'btn-action btn-secondary';
  if (btnMembers) btnMembers.className = 'btn-action btn-secondary';
  if (btnSpecial) btnSpecial.className = 'btn-action btn-secondary';

  if (listConti) listConti.style.display = 'none';
  if (listMembers) listMembers.style.display = 'none';
  if (listSpecial) listSpecial.style.display = 'none';
  if (btnReq) btnReq.style.display = 'none';

  if (subTab === 'conti') {
    if (btnConti) btnConti.className = 'btn-action btn-primary';
    if (listConti) listConti.style.display = 'flex';
    if (typeof renderArchive === 'function') renderArchive();
  } else if (subTab === 'members') {
    if (btnMembers) btnMembers.className = 'btn-action btn-primary';
    if (listMembers) listMembers.style.display = 'flex';
    if (btnReq) btnReq.style.display = 'inline-flex';
    if (typeof renderLineupArchive === 'function') {
      renderLineupArchive();
    } else if (typeof renderArchive === 'function') {
      renderArchive();
    }
  } else if (subTab === 'special') {
    if (btnSpecial) btnSpecial.className = 'btn-action btn-primary';
    if (listSpecial) listSpecial.style.display = 'flex';
    if (typeof renderSpecialArchiveList === 'function') renderSpecialArchiveList();
  }
}

function navigateArchiveMonth(delta) {
  isArchiveViewAll = false;
  archiveCurrentMonth += delta;
  if (archiveCurrentMonth > 12) {
    archiveCurrentMonth = 1;
    archiveCurrentYear += 1;
  } else if (archiveCurrentMonth < 1) {
    archiveCurrentMonth = 12;
    archiveCurrentYear -= 1;
  }
  updateMonthDisplay();
  renderArchive();
}

function onMonthPickerChange(val) {
  if (!val) return;
  const [y, m] = val.split('-');
  archiveCurrentYear = parseInt(y, 10);
  archiveCurrentMonth = parseInt(m, 10);
  isArchiveViewAll = false;
  updateMonthDisplay();
  renderArchive();
}

function toggleArchiveViewAll() {
  isArchiveViewAll = !isArchiveViewAll;
  updateMonthDisplay();
  renderArchive();
}

function updateMonthDisplay() {
  const monthText = document.getElementById('archiveCurrentMonthText');
  const viewAllBtn = document.getElementById('archiveViewAllBtn');
  const picker = document.getElementById('archiveMonthPicker');

  const mm = String(archiveCurrentMonth).padStart(2, '0');
  if (picker) picker.value = `${archiveCurrentYear}-${mm}`;

  if (isArchiveViewAll) {
    if (monthText) monthText.innerText = '전체 주차';
    if (viewAllBtn) {
      viewAllBtn.className = 'btn-action btn-primary';
      viewAllBtn.innerText = '월별로 보기';
    }
  } else {
    if (monthText) monthText.innerText = `${archiveCurrentYear}년 ${mm}월`;
    if (viewAllBtn) {
      viewAllBtn.className = 'btn-action btn-secondary';
      viewAllBtn.innerText = '전체 보기';
    }
  }
}

/* ==========================================================================
   [09] 아카이브 필터링 및 콘티 렌더링 (Archive Filter & Render)
   ========================================================================== */

// 아카이브 데이터 필터링 (검색어 / 인도자 / 월별 / 서브탭 기준)
function getFilteredArchiveData() {
  if (typeof allScheduleArchive === 'undefined' || !Array.isArray(allScheduleArchive)) {
    return [];
  }

  const keyword = (document.getElementById('archiveSearchInput')?.value || '').trim().toLowerCase();
  const selectedLeader = (document.getElementById('archiveLeaderFilter')?.value || '').trim();
  const includeClosing = document.getElementById('archiveIncludeClosingSong')?.checked ?? true;

  const y = typeof archiveCurrentYear !== 'undefined' ? archiveCurrentYear : new Date().getFullYear();
  const m = typeof archiveCurrentMonth !== 'undefined'
    ? String(archiveCurrentMonth).padStart(2, '0')
    : String(new Date().getMonth() + 1).padStart(2, '0');
  const targetPrefix = `${y}-${m}`;
  const isViewAll = typeof isArchiveViewAll !== 'undefined' ? isArchiveViewAll : false;

  return allScheduleArchive.filter(item => {
    if (!item) return false;

    const sType = item.service_type || 'sunday';
    const isSpecial = sType !== 'sunday';

    // 1. 검색어가 없을 때: 각 서브탭별 데이터 및 월별 필터 적용
    if (!keyword) {
      if (typeof currentArchiveSubTab !== 'undefined' && currentArchiveSubTab === 'special') {
        if (!isSpecial) return false;
        if (typeof currentSpecialFilter !== 'undefined' && currentSpecialFilter !== 'all') {
          if (!sType.includes(currentSpecialFilter)) return false;
        }
      } else {
        if (isSpecial) return false;
      }

      if (!isViewAll && item.date && !item.date.startsWith(targetPrefix)) {
        return false;
      }
    }

    // 2. 인도자 필터
    if (selectedLeader && (item.leader || '').trim() !== selectedLeader) {
      return false;
    }

    // 3. 검색어가 있을 때: 주일 + 특별예배 전체 스캔
    if (keyword) {
      const rawTitle = item.worship_title || item.worship_ti || '';
      const closingSong = item.closing_song || item.closing_so || '';

      const targets = [item.date, rawTitle, item.song_list, item.leader, sType];
      if (includeClosing && closingSong) targets.push(closingSong);

      targets.push(
        item.vocal, item.keyboard1, item.keyboard2,
        item.drum, item.guitar, item.bass,
        item.sound, item.broadcast, item.prompter, item.video
      );

      if (item.memo) targets.push(item.memo);

      const matchText = targets.filter(Boolean).join(' ').toLowerCase();
      if (!matchText.includes(keyword)) return false;
    }

    return true;
  });
}

// 서브탭별 아카이브 렌더링 분기
function renderArchive() {
  const loadingEl = document.getElementById('archiveLoading');
  if (loadingEl) loadingEl.style.display = 'none';

  const keyword = (document.getElementById('archiveSearchInput')?.value || '').trim();
  const filtered = (typeof getFilteredArchiveData === 'function')
    ? getFilteredArchiveData()
    : (allScheduleArchive || []);

  const contiContainer = document.getElementById('archiveContiList');
  const membersContainer = document.getElementById('archiveMembersList');
  const specialContainer = document.getElementById('archiveSpecialList');

  if (contiContainer) contiContainer.style.display = 'none';
  if (membersContainer) membersContainer.style.display = 'none';
  if (specialContainer) specialContainer.style.display = 'none';

  // 검색어가 있는 경우: 서브탭 무시하고 통합 검색 결과 출력
  if (keyword) {
    if (contiContainer) {
      contiContainer.style.display = 'flex';
      if (typeof renderIntegratedSearchResultsView === 'function') {
        renderIntegratedSearchResultsView(filtered, keyword, contiContainer);
      } else if (typeof renderContiArchive === 'function') {
        renderContiArchive(filtered, keyword);
      }
    }
    return;
  }

  // 검색어가 없는 경우: 서브탭별 기본 렌더링
  if (currentArchiveSubTab === 'conti') {
    if (contiContainer) contiContainer.style.display = 'flex';
    if (typeof renderContiArchive === 'function') renderContiArchive(filtered);
  } else if (currentArchiveSubTab === 'members') {
    if (membersContainer) membersContainer.style.display = 'flex';
    if (typeof renderMembersArchive === 'function') renderMembersArchive(filtered);
  } else if (currentArchiveSubTab === 'special') {
    if (specialContainer) specialContainer.style.display = 'flex';
    if (typeof renderSpecialArchiveList === 'function') renderSpecialArchiveList(filtered);
  }
}

// 특별 예배 필터 칩 클릭 핸들러
function filterSpecialArchive(category, btnElement) {
  currentSpecialFilter = category;

  const chips = document.querySelectorAll('.special-filter-chip');
  chips.forEach(chip => chip.classList.remove('active'));
  if (btnElement) btnElement.classList.add('active');

  if (typeof renderSpecialArchiveList === 'function') {
    renderSpecialArchiveList();
  }
}

// 주일예배 콘티 아카이브 아코디언 목록 렌더링
function renderContiArchive(list) {
  const container = document.getElementById('archiveContiList');
  if (!container) return;

  const rawList = list || (typeof allScheduleArchive !== 'undefined' ? allScheduleArchive : []);
  const sundayOnlyList = rawList.filter(item => {
    const sType = (item.service_type || 'sunday').toLowerCase();
    const title = (item.worship_title || item.title || '').toLowerCase();
    const isSpecial = sType !== 'sunday' || /특별|수련회|심야|금요|새벽|성탄|송구영신/.test(title);
    return !isSpecial;
  });

  if (!sundayOnlyList || sundayOnlyList.length === 0) {
    container.innerHTML = '<div style="text-align: center; padding: 30px; color: var(--sub-text);">해당 기간의 예배 기록이 없습니다.</div>';
    return;
  }

  const htmlArray = sundayOnlyList.map((item, idx) => {
    try {
      const rawTitle = (item.worship_title || '').trim();
      const isCanceled = /^x_/i.test(rawTitle);
      const cancelReason = isCanceled ? rawTitle.replace(/^x_/i, '').trim() : '';

      let computedYt = '';
      try {
        if (typeof buildYoutubePlaylistUrl === 'function' && item.youtube_url) {
          computedYt = buildYoutubePlaylistUrl(item.youtube_url);
        } else {
          computedYt = item.youtube_url || '';
        }
      } catch (e) {
        computedYt = item.youtube_url || '';
      }

      const hasSessionScore = Boolean(item.session_score_url && item.session_score_url.trim() && item.session_score_url !== '-');
      const songText = (item.song_list || '').trim();
      const songListHtml = songText
        ? `<div style="white-space: pre-wrap; line-height: 1.6;">${songText}</div>`
        : '<div style="color: var(--sub-text);">등록된 곡이 없습니다.</div>';

      return `
        <div class="archive-item-card" style="${isCanceled ? 'border-left: 4px solid #ef4444;' : ''}">
          <div class="archive-item-header" onclick="toggleArchiveAccordion(${idx})">
            <div>
              <span class="worship-date-badge" style="${isCanceled ? 'background-color: #fee2e2; color: #b91c1c;' : ''}">
                ${item.date || ''} ${isCanceled ? '• 예배 없음' : ''}
              </span>
              <strong style="font-size: 1.05rem; display: block; margin-top: 4px; ${isCanceled ? 'color: #ef4444;' : ''}">
                ${isCanceled ? `🚫 [예배 없음] ${cancelReason || '취소'}` : (rawTitle || (item.date ? item.date + ' 주일예배' : '주일예배'))}
              </strong>
              <span style="font-size: 0.82rem; color: var(--sub-text);">
                ${isCanceled ? '⚠️ 취소 사유 확인' : `인도: ${item.leader || '-'}`}
              </span>
            </div>
            <button type="button" class="accordion-toggle-btn" id="acc-btn-${idx}">▼</button>
          </div>

          <div class="archive-item-body" id="acc-body-${idx}" style="display: none;">
            ${isCanceled ? `
              <div style="background: rgba(239, 68, 68, 0.08); border-radius: 8px; padding: 14px; margin: 12px 0; border: 1px dashed #ef4444;">
                <strong style="color: #ef4444; display: block; margin-bottom: 4px;">🚫 예배 미진행 안내</strong>
                <div style="font-size: 0.92rem; color: var(--text-color);">${cancelReason || '사유가 없습니다.'}</div>
              </div>
            ` : `
              <div style="margin: 12px 0 8px 0;">
                <div style="font-weight: 700; font-size: 0.9rem; margin-bottom: 6px;">📋 찬양 콘티</div>
                <div style="font-size: 0.88rem; line-height: 1.6;">${songListHtml}</div>
              </div>

              ${item.closing_song ? `
                <div style="margin: 8px 0; font-size: 0.88rem; display: flex; align-items: center;">
                  <strong>🕊️ 결단찬양:</strong>&nbsp;<span>${item.closing_song}</span>
                </div>` : ''}

              <div class="action-btn-group" style="margin-top: 12px; gap: 6px; display: flex; flex-wrap: wrap;">
                ${item.sheet_url ? `<a href="${item.sheet_url}" target="_blank" rel="noopener noreferrer" class="btn-action btn-primary" style="font-size: 0.8rem; padding: 6px 10px; text-decoration: none;">📑 악보</a>` : ''}
                ${computedYt ? `<a href="${computedYt}" target="_blank" rel="noopener noreferrer" class="btn-action btn-secondary" style="font-size: 0.8rem; padding: 6px 10px; text-decoration: none;">🎧 음원</a>` : ''}
                <button type="button" class="btn-action ${hasSessionScore ? 'btn-primary' : 'btn-secondary'}" onclick="if(typeof openArchiveSessionScore==='function')openArchiveSessionScore('${item.date}')" style="font-size: 0.8rem; padding: 6px 10px; display: inline-flex; align-items: center; gap: 4px;">
                  <span>🎼</span> 세션 악보 ${hasSessionScore ? '✓' : ''}
                </button>
                <button type="button" class="btn-action btn-secondary" onclick="if(typeof openArchiveEditModal==='function')openArchiveEditModal('${item.date}')" style="font-size: 0.8rem; padding: 6px 10px; display: inline-flex; align-items: center; gap: 4px;">
                  <span>✏️</span> 수정
                </button>
              </div>
            `}
          </div>
        </div>
      `;
    } catch (err) {
      console.error('아이템 생성 에러:', err);
      return '';
    }
  });

  container.innerHTML = htmlArray.join('');
}

/* ==========================================================================
   [10] 주일 + 특별 예배 통합 검색 결과 렌더러 (Integrated Search View)
   ========================================================================== */
function renderIntegratedSearchResultsView(list, keyword, container) {
  if (!container) return;

  if (!list || list.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 48px 16px; color: var(--sub-text); background: var(--card-bg, #fff); border-radius: 12px; border: 1px dashed var(--border-color);">
        <div style="font-size: 1.8rem; margin-bottom: 8px;">🔎</div>
        <div style="font-size: 0.95rem; font-weight: 700;">'${keyword}'에 대한 검색 결과가 없습니다.</div>
        <div style="font-size: 0.8rem; margin-top: 4px; opacity: 0.8;">주일 콘티 및 특별 예배 전체 기록에서 일치하는 찬양 또는 섬김이를 찾지 못했습니다.</div>
      </div>
    `;
    return;
  }

  const htmlArray = list.map((item) => {
    const sType = item.service_type || 'sunday';
    const isSpecial = sType !== 'sunday';
    const rawTitle = item.worship_title || item.worship_ti || '';
    const date = item.date || '날짜 미정';
    const leader = item.leader || '미정';

    // 출처 뱃지 스타일 분기
    const badgeLabel = isSpecial ? sType : '주일예배';
    const badgeStyle = isSpecial
      ? 'background: rgba(139, 92, 246, 0.15); color: #8b5cf6; border: 1px solid rgba(139, 92, 246, 0.3);'
      : 'background: rgba(59, 130, 246, 0.15); color: #2563eb; border: 1px solid rgba(59, 130, 246, 0.3);';

    // 유튜브 전곡 연속재생 URL 처리
    const rawYt = (item.youtube_url || item.youtube_u || '').trim();
    const hasUrlPattern = /https?|\/|\?|=|&|youtu/i.test(rawYt);
    const rawTokens = rawYt ? rawYt.split(/[\n,\s]+/).map(v => v.trim()).filter(Boolean) : [];
    const isPure11CodeFormat = !hasUrlPattern && rawTokens.length > 0 && rawTokens.every(t => /^[a-zA-Z0-9_-]{11}$/.test(t));

    let playlistUrl = '';
    if (isPure11CodeFormat) {
      playlistUrl = (typeof buildYoutubePlaylistUrl === 'function')
        ? buildYoutubePlaylistUrl(rawTokens.join(','))
        : `https://www.youtube.com/watch_videos?video_ids=${rawTokens.join(',')}`;
    } else if (rawYt) {
      playlistUrl = (typeof buildYoutubePlaylistUrl === 'function') ? buildYoutubePlaylistUrl(rawYt) : rawYt;
    }

    // 곡 목록 파싱 (검색어 하이라이팅)
    const songText = item.song_list || '';
    const songLines = songText ? songText.split('\n').map(s => s.trim()).filter(Boolean) : [];
    const songsHtml = songLines.length > 0
      ? songLines.map((line, sIdx) => {
          const isMatched = line.toLowerCase().includes(keyword.toLowerCase());
          return `
            <li style="display: flex; align-items: center; padding: 5px 0; border-bottom: 1px dashed var(--border-color); font-size: 0.85rem; ${isMatched ? 'font-weight: 700; color: #8b5cf6;' : ''}">
              <span style="width: 22px; color: var(--sub-text); font-size: 0.75rem;">${sIdx + 1}.</span>
              <span>${line}</span>
              ${isMatched ? '<span style="font-size: 0.7rem; margin-left: 6px; background: rgba(139, 92, 246, 0.12); padding: 1px 5px; border-radius: 4px;">일치</span>' : ''}
            </li>
          `;
        }).join('')
      : '<div style="font-size: 0.8rem; color: var(--sub-text); padding: 4px 0;">등록된 곡 정보가 없습니다.</div>';

    // 결단 찬양 / 특송 표기 분기
    const closingSong = item.closing_song || item.closing_so || '';
    const closingYt = (item.closing_youtube_url || item.closing_yo || '').trim();
    const closingLabel = isSpecial ? '🎤 특송' : '🕊️ 결단';
    const isClosingMatched = closingSong.toLowerCase().includes(keyword.toLowerCase());

    return `
      <div class="card" style="border-radius: 12px; border: 1px solid var(--border-color); background: var(--card-bg, #fff); padding: 16px; margin-bottom: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.04);">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 10px; border-bottom: 1px solid var(--border-color); padding-bottom: 10px;">
          <div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="${badgeStyle} font-size: 0.72rem; font-weight: 700; padding: 2px 8px; border-radius: 12px;">
                ${badgeLabel}
              </span>
              <span style="font-size: 0.82rem; color: var(--sub-text); font-weight: 600;">${date}</span>
            </div>
            <h4 style="margin: 6px 0 0 0; font-size: 1.05rem; font-weight: 700; color: var(--text-color);">
              ${rawTitle || `${date} ${badgeLabel}`}
            </h4>
          </div>
          <div style="text-align: right; font-size: 0.82rem; color: var(--sub-text);">
            인도: <strong style="color: var(--text-color);">${leader}</strong>
          </div>
        </div>

        <div style="margin-bottom: 10px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
            <span style="font-size: 0.75rem; font-weight: 600; color: var(--sub-text);">🎵 콘티 목록</span>
            ${playlistUrl ? `
              <a href="${playlistUrl}" target="_blank" rel="noopener noreferrer" style="font-size: 0.75rem; color: #ef4444; text-decoration: none; font-weight: 700; display: inline-flex; align-items: center; gap: 4px; background: rgba(239, 68, 68, 0.08); padding: 3px 8px; border-radius: 6px;">
                <span>▶</span> 전곡 연속재생
              </a>` : ''}
          </div>
          <ul style="list-style: none; padding: 0; margin: 0;">
            ${songsHtml}
          </ul>
        </div>

        ${closingSong ? `
          <div style="margin-top: 10px; padding: 8px 12px; background: var(--bg-color); border-radius: 8px; border: 1px solid var(--border-color); display: flex; justify-content: space-between; align-items: center; font-size: 0.82rem; ${isClosingMatched ? 'border-color: #8b5cf6;' : ''}">
            <div>
              <strong>${closingLabel}:</strong> <span style="${isClosingMatched ? 'color: #8b5cf6; font-weight: 700;' : ''}">${closingSong}</span>${isClosingMatched ? '<span style="font-size: 0.7rem; margin-left: 6px; background: rgba(139, 92, 246, 0.12); padding: 1px 5px; border-radius: 4px;">일치</span>' : ''}
            </div>
            ${closingYt ? `<a href="${closingYt.includes('http') ? closingYt : 'https://youtu.be/' + closingYt}" target="_blank" rel="noopener noreferrer" style="color: #ef4444; text-decoration: none; font-weight: 600; font-size: 0.75rem; padding: 2px 6px; background: rgba(239, 68, 68, 0.08); border-radius: 4px;">▶ 영상</a>` : ''}
          </div>
        ` : ''}

        ${item.memo ? `
          <div style="margin-top: 10px; padding: 8px 12px; background: rgba(139, 92, 246, 0.06); border-radius: 8px; border-left: 3px solid #8b5cf6; font-size: 0.78rem; color: var(--text-color); line-height: 1.4;">
            <strong>💡 메모:</strong> ${item.memo}
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div style="font-size: 0.82rem; color: var(--sub-text); margin-bottom: 10px; display: flex; justify-content: space-between; align-items: center;">
      <div>'<strong>${keyword}</strong>' 통합 검색 결과: <strong>${list.length}</strong>건 (주일 + 특별예배)</div>
      <button type="button" onclick="document.getElementById('archiveSearchInput').value=''; renderArchive();" style="border: none; background: none; color: #8b5cf6; cursor: pointer; font-size: 0.78rem; font-weight: 600;">초기화 ✕</button>
    </div>
    ${htmlArray}
  `;
}

/* ==========================================================================
   [11] 아카이브 아코디언, 섬김이 내역, 인도자 필터, 빠른 수정 모달
   ========================================================================== */
function toggleArchiveAccordion(idx) {
  const bodyEl = document.getElementById(`acc-body-${idx}`);
  const btnEl = document.getElementById(`acc-btn-${idx}`);
  if (!bodyEl) return;

  const isHidden = bodyEl.style.display === 'none' || getComputedStyle(bodyEl).display === 'none';
  if (isHidden) {
    bodyEl.style.display = 'block';
    if (btnEl) btnEl.innerText = '▲';
  } else {
    bodyEl.style.display = 'none';
    if (btnEl) btnEl.innerText = '▼';
  }
}

function renderMembersArchive(list) {
  const container = document.getElementById('archiveMembersList');
  if (!container) return;

  if (!list || list.length === 0) {
    container.innerHTML = '<div style="text-align: center; padding: 30px; color: var(--sub-text);">해당 기간의 섬김이 기록이 없습니다.</div>';
    return;
  }

  container.innerHTML = list.map(item => {
    const rawTitle = (item.worship_title || '').trim();
    const isCanceled = /^x_/i.test(rawTitle);
    const cancelReason = isCanceled ? rawTitle.replace(/^x_/i, '').trim() : '';

    if (isCanceled) {
      return `
        <div class="card" style="margin-bottom: 12px; padding: 16px; border-left: 4px solid #ef4444;">
          <div style="border-bottom: 1px solid var(--border-color); padding-bottom: 8px; margin-bottom: 10px;">
            <span class="worship-date-badge" style="background-color: #fee2e2; color: #b91c1c;">${item.date}</span>
            <strong style="font-size: 1rem; margin-left: 6px; color: #ef4444;">🚫 [예배 없음] ${cancelReason}</strong>
          </div>
        </div>
      `;
    }

    const rawKb1 = item.keyboard1 ? String(item.keyboard1).trim() : '';
    const rawKb2 = item.keyboard2 ? String(item.keyboard2).trim() : '';
    let kbHtml = '-';
    if ((rawKb1 && rawKb1 !== 'X') || (rawKb2 && rawKb2 !== 'X')) {
      const lines = [];
      if (rawKb1 && rawKb1 !== 'X') lines.push(`<div>${rawKb1} (메인)</div>`);
      if (rawKb2 && rawKb2 !== 'X') lines.push(`<div>${rawKb2} (세컨)</div>`);
      kbHtml = lines.join('');
    }

    return `
      <div class="card" style="margin-bottom: 12px; padding: 16px;">
        <div style="border-bottom: 1px solid var(--border-color); padding-bottom: 8px; margin-bottom: 10px;">
          <span class="worship-date-badge">${item.date}</span>
          <strong style="font-size: 1rem; margin-left: 6px;">${rawTitle || item.date + ' 라인업'}</strong>
        </div>
        <div class="members-history-grid">
          <div class="members-history-item" style="grid-column: 1 / -1; background: var(--card-sub-bg);">
            <span>인도자 / 보컬</span>
            <strong>🎤 ${item.leader || '-'} / 👥 ${item.vocal || '-'}</strong>
          </div>
          <div class="members-history-item"><span>건반</span>${kbHtml}</div>
          <div class="members-history-item"><span>드럼</span>${item.drum || '-'}</div>
          <div class="members-history-item"><span>기타</span>${item.guitar || '-'}</div>
          <div class="members-history-item"><span>베이스</span>${item.bass || '-'}</div>
          <div class="members-history-item"><span>음향</span>${item.sound || '-'}</div>
          <div class="members-history-item"><span>방송</span>${item.broadcast || '-'}</div>
          <div class="members-history-item"><span>자막</span>${item.prompter || item.Prompter || '-'}</div>
          <div class="members-history-item"><span>영상</span>${item.video || item.Video || '-'}</div>
        </div>
      </div>
    `;
  }).join('');
}

function populateLeaderFilterOptions() {
  const leaderSelect = document.getElementById('archiveLeaderFilter');
  if (!leaderSelect) return;

  const currentVal = leaderSelect.value;
  const leaderSet = new Set();

  allScheduleArchive.forEach(item => {
    const isCanceled = /^x_/i.test((item.worship_title || '').trim());
    if (!isCanceled && item.leader && item.leader.trim() !== '' && item.leader.trim() !== '-') {
      leaderSet.add(item.leader.trim());
    }
  });

  leaderSelect.innerHTML = '<option value="">전체 인도자</option>';
  Array.from(leaderSet).sort().forEach(leader => {
    const opt = document.createElement('option');
    opt.value = leader;
    opt.textContent = leader;
    leaderSelect.appendChild(opt);
  });

  leaderSelect.value = currentVal;
}

// 아카이브 콘티 빠른 수정 모달 열기/닫기/저장
function openArchiveEditModal(targetDate) {
  const filteredList = (typeof getFilteredArchiveData === 'function') ? getFilteredArchiveData() : [];
  let targetItem = filteredList.find(i => i.date === targetDate);

  if (!targetItem && Array.isArray(allScheduleArchive)) {
    targetItem = allScheduleArchive.find(i => i.date === targetDate);
  }

  if (!targetItem) {
    alert('해당 주차 정보를 불러올 수 없습니다.');
    return;
  }

  document.getElementById('editArchiveDate').value = targetItem.date || '';
  document.getElementById('editArchiveTitle').value = targetItem.worship_title || '';
  document.getElementById('editArchiveSongList').value = targetItem.song_list || '';
  document.getElementById('editArchiveYoutube').value = targetItem.youtube_url || '';
  document.getElementById('editArchiveClosingSong').value = targetItem.closing_song || '';
  document.getElementById('editArchiveClosingYoutube').value = targetItem.closing_youtube_url || '';

  const modalEl = document.getElementById('modalArchiveEdit');
  if (modalEl) modalEl.style.display = 'flex';
}

function closeArchiveEditModal() {
  const modalEl = document.getElementById('modalArchiveEdit');
  if (modalEl) modalEl.style.display = 'none';
}

async function saveArchiveEditData() {
  const targetDate = document.getElementById('editArchiveDate').value;
  if (!targetDate) return;

  const saveBtn = document.getElementById('btnSaveArchiveEdit');
  if (saveBtn) {
    saveBtn.innerText = '저장 중...';
    saveBtn.disabled = true;
  }

  try {
    const updatePayload = {
      worship_title: document.getElementById('editArchiveTitle').value.trim(),
      song_list: document.getElementById('editArchiveSongList').value.trim(),
      youtube_url: document.getElementById('editArchiveYoutube').value.trim(),
      closing_song: document.getElementById('editArchiveClosingSong').value.trim(),
      closing_youtube_url: document.getElementById('editArchiveClosingYoutube').value.trim()
    };

    const { error } = await supabaseClient
      .from('schedules')
      .update(updatePayload)
      .eq('date', targetDate);

    if (error) throw error;

    alert('콘티 정보가 성공적으로 수정되었습니다!');
    closeArchiveEditModal();

    if (typeof loadAllArchiveData === 'function') {
      await loadAllArchiveData();
    } else if (typeof renderArchive === 'function') {
      renderArchive();
    }

    if (typeof loadCurrentConti === 'function') {
      loadCurrentConti();
    }
  } catch (err) {
    console.error('아카이브 수정 실패:', err);
    alert('저장 중 오류가 발생했습니다: ' + (err.message || '다시 시도해 주세요.'));
  } finally {
    if (saveBtn) {
      saveBtn.innerText = '저장하기';
      saveBtn.disabled = false;
    }
  }
}

/* ==========================================================================
   [12] 특별 예배 아카이브 필터 및 렌더링 (Special Archive)
   ========================================================================== */
let specialArchiveData = [];
let currentSpecialFilter = 'all';

// 특별 예배 아카이브 목록 렌더링
function renderSpecialArchiveList(dataToRender) {
  const container = document.getElementById('specialArchiveCardsContainer');
  const countBadge = document.getElementById('specialArchiveCountBadge');
  if (!container) return;

  const allList = typeof allScheduleArchive !== 'undefined' ? allScheduleArchive : [];

  // 현재 화면에서 선택된 연월(YYYY-MM) 감지
  let targetYearMonth = '';
  let displayMonthText = '';

  const yearSelect = document.getElementById('archiveYearSelect') || document.getElementById('selectYear') || document.getElementById('yearSelect');
  const monthSelect = document.getElementById('archiveMonthSelect') || document.getElementById('selectMonth') || document.getElementById('monthSelect');
  const titleDisplay = document.querySelector('.archive-current-month') || document.getElementById('archiveMonthDisplay') || document.getElementById('currentMonthDisplay');

  if (yearSelect && monthSelect) {
    const yVal = yearSelect.value;
    const mVal = String(monthSelect.value).replace(/[^0-9]/g, '').padStart(2, '0');
    targetYearMonth = `${yVal}-${mVal}`;
    displayMonthText = mVal;
  } else if (titleDisplay && titleDisplay.innerText) {
    const match = titleDisplay.innerText.match(/(\d{4})[^\d]+(\d{1,2})/);
    if (match) {
      targetYearMonth = `${match[1]}-${match[2].padStart(2, '0')}`;
      displayMonthText = match[2].padStart(2, '0');
    }
  }

  if (!targetYearMonth) {
    let y = typeof archiveCurrentYear !== 'undefined' ? archiveCurrentYear :
      typeof archiveYear !== 'undefined' ? archiveYear :
      typeof selectedYear !== 'undefined' ? selectedYear :
      typeof currentYear !== 'undefined' ? currentYear : null;

    let m = typeof archiveCurrentMonth !== 'undefined' ? archiveCurrentMonth :
      typeof archiveMonth !== 'undefined' ? archiveMonth :
      typeof selectedMonth !== 'undefined' ? selectedMonth :
      typeof currentMonth !== 'undefined' ? currentMonth : null;

    if (typeof currentArchiveDate !== 'undefined') {
      if (typeof currentArchiveDate === 'string' && /^\d{4}-\d{2}/.test(currentArchiveDate)) {
        targetYearMonth = currentArchiveDate.substring(0, 7);
      } else if (currentArchiveDate instanceof Date) {
        y = currentArchiveDate.getFullYear();
        m = currentArchiveDate.getMonth() + 1;
      }
    }

    if (!targetYearMonth) {
      const now = new Date();
      y = y || now.getFullYear();
      m = m || (now.getMonth() + 1);
      targetYearMonth = `${y}-${String(m).padStart(2, '0')}`;
      displayMonthText = String(m).padStart(2, '0');
    }
  }

  // 특별예배 + 현재 선택된 연월 + 상단 칩 필터링
  const targetData = dataToRender || allList.filter(item => {
    const sType = (item.service_type || 'sunday').toLowerCase();
    const title = (item.worship_title || item.title || '').toLowerCase();
    const isSpecial = sType !== 'sunday' || /특별|수련회|심야|금요|새벽|성탄|송구영신/.test(title);
    if (!isSpecial) return false;

    const itemDate = (item.date || item.worship_date || '').trim();
    if (targetYearMonth && !itemDate.startsWith(targetYearMonth)) return false;

    if (typeof currentSpecialFilter !== 'undefined' && currentSpecialFilter !== 'all') {
      const matchCategory = (item.service_type || '').includes(currentSpecialFilter) || title.includes(currentSpecialFilter);
      if (!matchCategory) return false;
    }

    return true;
  });

  if (countBadge) {
    countBadge.innerText = `기록 ${targetData.length}건`;
  }

  if (targetData.length === 0) {
    const emptyMonth = displayMonthText || (targetYearMonth ? targetYearMonth.split('-')[1] : '');
    container.innerHTML = `
      <div style="text-align: center; padding: 40px; color: var(--sub-text);">
        <div style="font-size: 1.8rem; margin-bottom: 8px;">🕊️</div>
        <div>${emptyMonth ? emptyMonth + '월 ' : ''}등록된 특별 예배 기록이 없습니다.</div>
      </div>
    `;
    return;
  }

  container.innerHTML = targetData.map(item => {
    const category = item.service_type || '특별예배';
    const date = item.date || '날짜 미정';
    const worshipTitle = item.worship_title || item.worship_ti || `${date} ${category}`;
    const leader = item.leader || '미정';

    const contiUrl = (item.sheet_url || '').trim();
    const sessionScoreUrl = (item.session_score_url || '').trim();
    const specialScoreUrl = (item.closing_sheet_url || '').trim();
    const rawSpecialYt = (item.closing_youtube_url || item.closing_yo || '').trim();

    let specialSongPlayUrl = rawSpecialYt;
    if (rawSpecialYt && !/list=/i.test(rawSpecialYt)) {
      let closingVid = null;
      if (typeof extractYoutubeVideoId === 'function') {
        closingVid = extractYoutubeVideoId(rawSpecialYt);
      } else if (/^[a-zA-Z0-9_-]{11}$/.test(rawSpecialYt)) {
        closingVid = rawSpecialYt;
      }
      if (closingVid && /^[a-zA-Z0-9_-]{11}$/.test(closingVid)) {
        specialSongPlayUrl = `https://youtu.be/${closingVid}`;
      }
    }

    const lineupRoles = [
      { label: '인도', val: item.leader },
      { label: '보컬', val: item.vocal },
      { label: '메인건반', val: item.keyboard1 },
      { label: '세컨건반', val: item.keyboard2 },
      { label: '드럼', val: item.drum },
      { label: '기타', val: item.guitar },
      { label: '베이스', val: item.bass },
      { label: '음향', val: item.sound },
      { label: '방송', val: item.broadcast },
      { label: '프롬프터', val: item.prompter },
      { label: '영상', val: item.video }
    ];

    const lineupChipsHtml = lineupRoles
      .filter(r => r.val && r.val.trim())
      .map(r => `<span style="display: inline-block; background: var(--bg-color); border: 1px solid var(--border-color); padding: 3px 8px; border-radius: 6px; font-size: 0.75rem; color: var(--text-color); font-weight: 500;"><strong>${r.label}</strong> ${r.val}</span>`)
      .join('');

    const rawYt = (item.youtube_url || item.youtube_u || '').trim();
    const playlistUrl = (rawYt && typeof buildYoutubePlaylistUrl === 'function')
      ? buildYoutubePlaylistUrl(rawYt)
      : rawYt;

    const songText = item.song_list || '';
    const songLines = songText ? songText.split('\n').map(s => s.trim()).filter(Boolean) : [];
    const songsHtml = songLines.length > 0
      ? songLines.map((line, sIdx) => `
          <li style="display: flex; align-items: center; padding: 6px 0; border-bottom: 1px dashed var(--border-color); font-size: 0.85rem;">
            <span style="font-weight: 700; width: 22px; color: var(--sub-text); font-size: 0.75rem;">${sIdx + 1}.</span>
            <span style="font-weight: 600; color: var(--text-color);">${line}</span>
          </li>
        `).join('')
      : '<div style="font-size: 0.8rem; color: var(--sub-text); padding: 4px 0;">등록된 곡 정보가 없습니다.</div>';

    const specialSong = item.closing_song || item.closing_so || '';

    return `
      <div class="card" style="border-radius: 12px; border: 1px solid var(--border-color); background: var(--card-bg, #fff); padding: 16px; box-shadow: 0 2px 8px rgba(0,0,0,0.04);">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px; border-bottom: 1px solid var(--border-color); padding-bottom: 10px;">
          <div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="background: rgba(139, 92, 246, 0.15); color: #8b5cf6; border: 1px solid rgba(139, 92, 246, 0.3); font-size: 0.72rem; font-weight: 700; padding: 2px 8px; border-radius: 12px;">
                ${category}
              </span>
              <span style="font-size: 0.82rem; color: var(--sub-text); font-weight: 600;">${date}</span>
            </div>
            <h4 style="margin: 6px 0 0 0; font-size: 1.05rem; font-weight: 700; color: var(--text-color);">
              ${worshipTitle}
            </h4>
          </div>
          <div style="text-align: right; font-size: 0.82rem; color: var(--sub-text);">
            인도: <strong style="color: var(--text-color);">${leader}</strong>
          </div>
        </div>

        <div style="margin-bottom: 14px;">
          <div style="font-size: 0.75rem; font-weight: 600; color: var(--sub-text); margin-bottom: 6px;">👥 섬김이 라인업</div>
          <div style="display: flex; flex-wrap: wrap; gap: 4px;">
            ${lineupChipsHtml || '<span style="font-size: 0.75rem; color: var(--sub-text);">라인업 정보 없음</span>'}
          </div>
        </div>

        <div style="margin-bottom: 12px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
            <span style="font-size: 0.75rem; font-weight: 600; color: var(--sub-text);">🎵 찬양 순서</span>
            ${playlistUrl ? `
              <a href="${playlistUrl}" target="_blank" rel="noopener noreferrer" style="font-size: 0.75rem; color: #ef4444; text-decoration: none; font-weight: 700; display: inline-flex; align-items: center; gap: 4px; background: rgba(239, 68, 68, 0.08); padding: 3px 8px; border-radius: 6px;">
                <span>▶</span> 전곡 연속재생
              </a>` : ''}
          </div>
          <ul style="list-style: none; padding: 0; margin: 0;">
            ${songsHtml}
          </ul>
        </div>

        ${specialSong ? `
          <div style="margin-top: 10px; padding: 8px 12px; background: var(--bg-color); border-radius: 8px; border: 1px solid var(--border-color); display: flex; justify-content: space-between; align-items: center; font-size: 0.82rem;">
            <div>
              <strong>🎤 특송:</strong> <span>${specialSong}</span>
            </div>
          </div>
        ` : ''}

        ${item.memo ? `
          <div style="margin-top: 10px; padding: 8px 12px; background: rgba(139, 92, 246, 0.06); border-radius: 8px; border-left: 3px solid #8b5cf6; font-size: 0.78rem; color: var(--text-color); line-height: 1.4;">
            <strong>💡 송폼/진행 메모:</strong> ${item.memo}
          </div>
        ` : ''}

        <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 14px; padding-top: 12px; border-top: 1px dashed var(--border-color);">
          <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
            ${contiUrl ? `
              <a href="${contiUrl}" target="_blank" rel="noopener noreferrer"
                 style="display: inline-flex; align-items: center; gap: 4px; padding: 6px 12px; background: rgba(139, 92, 246, 0.12); color: #8b5cf6; border: 1px solid rgba(139, 92, 246, 0.35); border-radius: 6px; font-size: 0.8rem; font-weight: 700; text-decoration: none;">
                📋 콘티 열람
              </a>
            ` : `
              <span style="font-size: 0.76rem; color: var(--sub-text); padding: 5px 8px; background: rgba(125, 125, 125, 0.08); border-radius: 4px;">
                콘티 없음
              </span>
            `}

            ${sessionScoreUrl ? `
              <a href="${sessionScoreUrl}" target="_blank" rel="noopener noreferrer"
                 style="display: inline-flex; align-items: center; gap: 4px; padding: 6px 12px; background: rgba(59, 130, 246, 0.12); color: #2563eb; border: 1px solid rgba(59, 130, 246, 0.35); border-radius: 6px; font-size: 0.8rem; font-weight: 700; text-decoration: none;">
                🎼 세션 악보
              </a>
            ` : `
              <span style="font-size: 0.76rem; color: var(--sub-text); padding: 5px 8px; background: rgba(125, 125, 125, 0.08); border-radius: 4px;">
                세션 악보 없음
              </span>
            `}
          </div>

          <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
            ${specialScoreUrl ? `
              <a href="${specialScoreUrl}" target="_blank" rel="noopener noreferrer"
                 style="display: inline-flex; align-items: center; gap: 4px; padding: 6px 12px; background: rgba(16, 185, 129, 0.12); color: #059669; border: 1px solid rgba(16, 185, 129, 0.35); border-radius: 6px; font-size: 0.8rem; font-weight: 700; text-decoration: none;">
                📄 특송 악보
              </a>
            ` : `
              <button type="button"
                      onclick="typeof openContiDetailModal === 'function' ? openContiDetailModal('${date}') : alert('등록된 특송 악보가 없습니다.')"
                      style="display: inline-flex; align-items: center; padding: 6px 12px; font-size: 0.8rem; font-weight: 700; border-radius: 6px; border: 1px solid var(--border-color); background: var(--bg-color); color: var(--text-color); cursor: pointer;">
                📄 특송 악보
              </button>
            `}

            ${specialSongPlayUrl ? `
              <a href="${specialSongPlayUrl}" target="_blank" rel="noopener noreferrer"
                 style="display: inline-flex; align-items: center; gap: 4px; padding: 6px 12px; background: rgba(239, 68, 68, 0.12); color: #dc2626; border: 1px solid rgba(239, 68, 68, 0.35); border-radius: 6px; font-size: 0.8rem; font-weight: 700; text-decoration: none;">
                ▶️ 특송 영상
              </a>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

async function loadSpecialArchiveData() {
  const container = document.getElementById('specialArchiveCardsContainer');
  if (container) {
    container.innerHTML = '<div style="text-align: center; padding: 30px; color: var(--sub-text); font-size: 0.85rem;">특별 예배 데이터를 불러오는 중입니다...</div>';
  }

  try {
    if (typeof supabaseClient === 'undefined') {
      throw new Error('Supabase 클라이언트가 초기화되지 않았습니다.');
    }

    const { data, error } = await supabaseClient
      .from('schedules')
      .select('*')
      .neq('service_type', 'sunday')
      .order('date', { ascending: false });

    if (error) throw error;

    specialArchiveData = data || [];
    renderSpecialArchiveList();
  } catch (err) {
    console.error('특별 예배 로드 실패:', err);
    if (container) {
      container.innerHTML = `<div style="text-align: center; padding: 30px; color: #ef4444; font-size: 0.85rem;">데이터를 불러오지 못했습니다. (${err.message})</div>`;
    }
  }
}

/* ==========================================================================
   [13] 공지사항 및 업데이트 노트 모듈 (Notice & Update Notes)
   ========================================================================== */
let allNotices = [];
let currentNoticeSubTab = 'main';

// Supabase에서 공지사항 전체 로드
async function loadNoticeData() {
  const loadingEl = document.getElementById('noticeLoading');
  try {
    const { data, error } = await supabaseClient
      .from('notice')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    allNotices = data || [];
    if (loadingEl) loadingEl.style.display = 'none';

    syncAppVersionFromNotices();
    renderNotices();
  } catch (err) {
    console.error('공지 로드 오류:', err);
    if (loadingEl) loadingEl.innerText = '공지 로드 실패: ' + err.message;
  }
}

// 최신 업데이트 노트의 버전명을 헤더/푸터 뱃지에 자동 동기화
function syncAppVersionFromNotices() {
  for (const item of allNotices) {
    const title = item.title || '';
    const match = title.match(/v\d+\.\d+(\.\d+)?/i);
    if (match) {
      const verText = match[0];

      const bubble = document.getElementById('headerVersionBadge');
      if (bubble) bubble.innerText = verText;

      const footerVer = document.getElementById('footerVersionText');
      if (footerVer) footerVer.innerText = verText;

      break;
    }
  }
}

// 공지 제목에서 태그/스타일/정제된 제목 추출
function parseNoticeMetadata(title) {
  const raw = (title || '').trim();
  let tag = '공지';
  let tagClass = 'tag-notice';
  let borderClass = 'border-notice';

  // 1단계: 제목 맨 앞의 [대괄호] 태그 최우선 판별
  if (/^\[업데이트\]/i.test(raw)) {
    tag = '업데이트';
    tagClass = 'tag-update';
    borderClass = 'border-update';
  } else if (/^\[UI\s*개선\]/i.test(raw)) {
    tag = 'UI 개선';
    tagClass = 'tag-ui';
    borderClass = 'border-ui';
  } else if (/^\[일정\]/i.test(raw)) {
    tag = '일정';
    tagClass = 'tag-schedule';
    borderClass = 'border-schedule';
  } else if (/^\[공지\]/i.test(raw)) {
    tag = '공지';
    tagClass = 'tag-notice';
    borderClass = 'border-notice';
  }
  // 2단계: 대괄호가 없는 경우 보조 판별
  else if (/^v\d+\.\d+/i.test(raw)) {
    tag = '업데이트';
    tagClass = 'tag-update';
    borderClass = 'border-update';
  } else if (/업데이트\s*노트/i.test(raw)) {
    tag = '업데이트';
    tagClass = 'tag-update';
    borderClass = 'border-update';
  }

  const cleanTitle = raw.replace(/^\[[^\]]+\]\s*/, '').trim();
  return { tag, tagClass, borderClass, cleanTitle };
}

function formatNoticeDate(isoString) {
  return isoString ? isoString.split('T')[0] : '';
}

function switchNoticeSubTab(subTab) {
  currentNoticeSubTab = subTab;
  const btnMain = document.getElementById('subtab-btn-mainNotice');
  const btnUpdate = document.getElementById('subtab-btn-updateNotice');
  const listMain = document.getElementById('mainNoticeList');
  const listUpdate = document.getElementById('updateNoticeList');

  if (subTab === 'main') {
    if (btnMain) btnMain.className = 'btn-action btn-primary';
    if (btnUpdate) btnUpdate.className = 'btn-action btn-secondary';
    if (listMain) listMain.style.display = 'flex';
    if (listUpdate) listUpdate.style.display = 'none';
  } else {
    if (btnMain) btnMain.className = 'btn-action btn-secondary';
    if (btnUpdate) btnUpdate.className = 'btn-action btn-primary';
    if (listMain) listMain.style.display = 'none';
    if (listUpdate) listUpdate.style.display = 'flex';
  }
  renderNotices();
}

function renderNotices() {
  if (currentNoticeSubTab === 'main') {
    renderMainNotices();
  } else {
    renderUpdateNotices();
  }
}

function renderMainNotices() {
  const container = document.getElementById('mainNoticeList');
  if (!container) return;

  const mainItems = allNotices.filter(item => {
    const { tag } = parseNoticeMetadata(item.title);
    return tag === '공지' || tag === '일정';
  });

  if (mainItems.length === 0) {
    container.innerHTML = '<div style="text-align: center; padding: 30px; color: var(--sub-text);">등록된 주요 공지가 없습니다.</div>';
    return;
  }

  const sorted = [...mainItems].sort((a, b) => {
    if (a.is_pinned && !b.is_pinned) return -1;
    if (!a.is_pinned && b.is_pinned) return 1;
    return new Date(b.created_at) - new Date(a.created_at);
  });

  container.innerHTML = sorted.map(item => {
    const { tag, tagClass, borderClass, cleanTitle } = parseNoticeMetadata(item.title);
    const dateStr = formatNoticeDate(item.created_at);

    return `
      <div class="notice-card ${item.is_pinned ? 'pinned' : ''} ${borderClass}">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
          <div>
            ${item.is_pinned ? '<span style="color: var(--accent-color); font-weight: 700; font-size: 0.82rem; margin-right: 4px;">📌 필독</span>' : ''}
            <span class="notice-tag ${tagClass}">${tag}</span>
            <strong style="font-size: 1.05rem; vertical-align: middle;">${cleanTitle}</strong>
          </div>
        </div>
        <div style="font-size: 0.82rem; color: var(--sub-text); margin-bottom: 12px;">
          작성: ${item.author || '관리자'} • ${dateStr}
        </div>
        <div style="font-size: 0.92rem; line-height: 1.7; white-space: pre-wrap; color: var(--text-color);">${(item.content || '').trim()}</div>
      </div>
    `;
  }).join('');
}

function renderUpdateNotices() {
  const container = document.getElementById('updateNoticeList');
  if (!container) return;

  const updateItems = allNotices.filter(item => {
    const { tag } = parseNoticeMetadata(item.title);
    return tag === '업데이트' || tag === 'UI 개선';
  });

  if (updateItems.length === 0) {
    container.innerHTML = '<div style="text-align: center; padding: 30px; color: var(--sub-text);">등록된 업데이트 노트가 없습니다.</div>';
    return;
  }

  const sorted = [...updateItems].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  container.innerHTML = sorted.map((item, idx) => {
    const { tag, tagClass, borderClass, cleanTitle } = parseNoticeMetadata(item.title);
    const dateStr = formatNoticeDate(item.created_at);
    const isLatest = (idx === 0);

    if (isLatest) {
      return `
        <div class="notice-card ${borderClass}" style="box-shadow: 0 2px 8px rgba(0,0,0,0.06);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
            <div>
              <span style="background: #ef4444; color: #fff; font-size: 0.72rem; font-weight: 700; padding: 2px 6px; border-radius: 4px; margin-right: 4px;">LATEST</span>
              <span class="notice-tag ${tagClass}">${tag}</span>
              <strong style="font-size: 1.05rem;">${cleanTitle}</strong>
            </div>
          </div>
          <div style="font-size: 0.82rem; color: var(--sub-text); margin-bottom: 12px;">배포일: ${dateStr}</div>
          <div style="font-size: 0.92rem; line-height: 1.7; white-space: pre-wrap; background: var(--card-sub-bg); padding: 14px; border-radius: 8px;">${(item.content || '').trim()}</div>
        </div>
      `;
    } else {
      return `
        <div class="archive-item-card ${borderClass}">
          <div class="archive-item-header" onclick="toggleUpdateAccordion(${idx})">
            <div>
              <span class="notice-tag ${tagClass}">${tag}</span>
              <strong style="font-size: 0.95rem;">${cleanTitle}</strong>
              <span style="font-size: 0.8rem; color: var(--sub-text); margin-left: 6px;">(${dateStr})</span>
            </div>
            <button type="button" class="accordion-toggle-btn" id="update-acc-btn-${idx}">▼</button>
          </div>
          <div class="archive-item-body" id="update-acc-body-${idx}" style="display: none;">
            <div style="padding-top: 10px; font-size: 0.9rem; line-height: 1.6; white-space: pre-wrap;">${(item.content || '').trim()}</div>
          </div>
        </div>
      `;
    }
  }).join('');
}

function toggleUpdateAccordion(idx) {
  const body = document.getElementById(`update-acc-body-${idx}`);
  const btn = document.getElementById(`update-acc-btn-${idx}`);
  if (!body || !btn) return;

  const isHidden = body.style.display === 'none' || getComputedStyle(body).display === 'none';
  if (isHidden) {
    body.style.display = 'block';
    btn.innerText = '▲';
  } else {
    body.style.display = 'none';
    btn.innerText = '▼';
  }
}

function goToUpdateNotes() {
  switchTab('notice');
  switchNoticeSubTab('update');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ==========================================================================
   [14] 시프트 명단 탭 렌더링 및 팀원 관리 CRUD (Members Tab - 명단 확인 전용)
   ========================================================================== */
let selectedMemberCategory = 'ALL';

function filterMembersCategory(category, btn) {
  selectedMemberCategory = category;
  document.querySelectorAll('.member-cat-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderMembers();
}

function handleMemberSearch() {
  renderMembers();
}

function getFilteredMembers() {
  if (!allMembersList || allMembersList.length === 0) return [];

  const keyword = (document.getElementById('memberSearchInput')?.value || '').trim().toLowerCase();
  const currentTab = (typeof selectedMemberCategory !== 'undefined' && selectedMemberCategory)
    ? String(selectedMemberCategory).trim().toUpperCase()
    : 'ALL';

  return allMembersList.filter(item => {
    const rawActive = (item.active || '').trim();
    if (rawActive && !/활동|정상|재직|Y|true/i.test(rawActive) && /휴식|비활동|퇴단|졸업/i.test(rawActive)) {
      return false;
    }

    const checkText = [
      item.main_category,
      item.category,
      item.main_part,
      item.part,
      item.part_b,
      item.part_tag
    ].filter(Boolean).join(' ').toLowerCase();

    const isAdmin = /admin|관리자|시스템|웹마스터/i.test(checkText);

    if (currentTab !== 'ALL' && currentTab !== '전체') {
      if (isAdmin) return false;

      if (currentTab === 'WORSHIP' || currentTab === '워십') {
        if (!/worship|워십|인도|싱어|보컬|리더/i.test(checkText)) return false;
      } else if (currentTab === 'SESSION' || currentTab === '세션') {
        if (!/session|세션|건반|피아노|신디|드럼|베이스|기타|일렉|어쿠스틱/i.test(checkText)) return false;
      } else if (currentTab === 'LIVEOPS' || currentTab === '라이브옵스' || currentTab === 'LIVE') {
        if (!/live|라이브|음향|방송|중계|자막|엔지니어|카메라/i.test(checkText)) return false;
      } else if (currentTab === 'MEDIA' || currentTab === '미디어' || currentTab === 'POST') {
        if (!/post|media|미디어|포스트|영상|디자인|사진|편집/i.test(checkText)) return false;
      } else {
        const itemCat = (item.main_category || '').trim().toUpperCase();
        if (itemCat !== currentTab) return false;
      }
    }

    if (keyword) {
      const searchSource = `${item.name || ''} ${checkText}`.toLowerCase();
      if (!searchSource.includes(keyword)) return false;
    }

    return true;
  });
}

function getMemberPartBadgeStyle(item) {
  const fullText = [
    item.main_part,
    item.part,
    item.main_category,
    item.category,
    item.part_b,
    item.role
  ].filter(Boolean).join(' ').toLowerCase();

  if (/건반|피아노|드럼|베이스|기타|일렉|어쿠스틱|신디|session/i.test(fullText)) {
    return { bg: 'rgba(59, 130, 246, 0.12)', color: '#2563eb', border: '#3b82f6', badgeClass: 'badge-session' };
  } else if (/음향|방송|중계|자막|엔지니어|카메라|라이브|live/i.test(fullText)) {
    return { bg: 'rgba(16, 185, 129, 0.12)', color: '#059669', border: '#10b981', badgeClass: 'badge-liveops' };
  } else if (/영상|디자인|미디어|편집|사진|media|post/i.test(fullText)) {
    return { bg: 'rgba(249, 115, 22, 0.12)', color: '#ea580c', border: '#f97316', badgeClass: 'badge-media' };
  } else {
    return { bg: 'rgba(139, 92, 246, 0.12)', color: '#7c3aed', border: '#8b5cf6', badgeClass: 'badge-worship' };
  }
}

// 시프트 명단 카드 렌더링 (프로필/롤링페이퍼 버튼 제거 - 명단 확인 전용)
function renderMembers() {
  const grid = document.getElementById('membersGrid');
  const countBadge = document.getElementById('memberCountBadge');
  if (!grid) return;

  const filtered = getFilteredMembers();
  if (countBadge) countBadge.innerText = `활동 중 ${filtered.length}명`;

  if (filtered.length === 0) {
    grid.innerHTML = '<div style="grid-column: 1 / -1; text-align: center; padding: 40px; color: var(--sub-text);">해당 조건의 팀원이 없습니다.</div>';
    return;
  }

  const isDark = document.body.classList.contains('dark-mode') ||
    document.documentElement.classList.contains('dark-mode') ||
    document.documentElement.getAttribute('data-theme') === 'dark';

  grid.innerHTML = filtered.map(item => {
    const isGuest = item.is_guest === true ||
      String(item.role_type).toLowerCase() === 'guest' ||
      /객원|guest/i.test([item.main_part, item.part, item.part_b, item.part_tag].filter(Boolean).join(' '));

    const checkText = [
      item.main_category,
      item.category,
      item.main_part,
      item.part,
      item.part_b,
      item.part_tag
    ].filter(Boolean).join(' ').toLowerCase();

    const isAdmin = /admin|관리자|시스템|웹마스터/i.test(checkText);

    let badgeBg = 'rgba(139, 92, 246, 0.15)';
    let badgeColor = '#8b5cf6';
    let borderColor = 'rgba(139, 92, 246, 0.3)';
    let badgeClass = 'badge-worship';
    let borderClass = 'border-worship';

    const guestTextColor = isDark ? '#fbbf24' : '#b45309';
    const guestBadgeBg = isDark ? 'rgba(245, 158, 11, 0.22)' : 'rgba(245, 158, 11, 0.18)';
    const guestBadgeBorder = isDark ? 'rgba(245, 158, 11, 0.55)' : 'rgba(245, 158, 11, 0.4)';

    if (isAdmin) {
      badgeClass = 'badge-admin';
      borderClass = 'border-admin';
      if (isDark) {
        badgeBg = 'rgba(255, 255, 255, 0.08)';
        badgeColor = '#f3f4f6';
        borderColor = 'rgba(255, 255, 255, 0.25)';
      } else {
        badgeBg = '#18181b';
        badgeColor = '#ffffff';
        borderColor = '#18181b';
      }
    } else if (/session|세션|건반|피아노|신디|드럼|베이스|기타|일렉|어쿠스틱/i.test(checkText)) {
      badgeBg = 'rgba(59, 130, 246, 0.15)';
      badgeColor = '#3b82f6';
      borderColor = 'rgba(59, 130, 246, 0.35)';
      badgeClass = 'badge-session';
      borderClass = 'border-session';
    } else if (/live|라이브|옵스|음향|방송|중계|자막|엔지니어|카메라/i.test(checkText)) {
      badgeBg = 'rgba(16, 185, 129, 0.15)';
      badgeColor = '#10b981';
      borderColor = 'rgba(16, 185, 129, 0.35)';
      badgeClass = 'badge-liveops';
      borderClass = 'border-liveops';
    } else if (/post|media|미디어|포스트|영상|디자인|사진|편집/i.test(checkText)) {
      badgeBg = 'rgba(249, 115, 22, 0.15)';
      badgeColor = '#f97316';
      borderColor = 'rgba(249, 115, 22, 0.35)';
      badgeClass = 'badge-postprod';
      borderClass = 'border-postprod';
    }

    let cardCustomStyle = `border-left: 4px solid ${borderColor};`;
    if (isAdmin) {
      cardCustomStyle = isDark
        ? 'border-left: 4px solid #d1d5db; background: linear-gradient(135deg, rgba(24, 24, 27, 0.95) 0%, rgba(9, 9, 11, 0.85) 100%); border-top: 1px solid rgba(255, 255, 255, 0.15); border-right: 1px solid rgba(255, 255, 255, 0.1); border-bottom: 1px solid rgba(255, 255, 255, 0.1); box-shadow: 0 4px 15px rgba(0, 0, 0, 0.4);'
        : 'border-left: 4px solid #18181b; background: linear-gradient(135deg, rgba(24, 24, 27, 0.04) 0%, rgba(39, 39, 42, 0.08) 100%); border-top: 1px solid rgba(24, 24, 27, 0.15); border-right: 1px solid rgba(24, 24, 27, 0.15); border-bottom: 1px solid rgba(24, 24, 27, 0.15); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);';
    } else if (isGuest) {
      cardCustomStyle = isDark
        ? 'border-left: 4px solid #f59e0b; background: linear-gradient(135deg, rgba(245, 158, 11, 0.14) 0%, rgba(35, 30, 22, 0.7) 100%); border-top: 1px dashed rgba(245, 158, 11, 0.5); border-right: 1px solid rgba(245, 158, 11, 0.3); border-bottom: 1px solid rgba(245, 158, 11, 0.3);'
        : 'border-left: 4px solid #f59e0b; background: linear-gradient(135deg, rgba(254, 243, 199, 0.5) 0%, rgba(255, 251, 235, 0.25) 100%); border-top: 1px dashed rgba(245, 158, 11, 0.4); border-right: 1px solid rgba(245, 158, 11, 0.25); border-bottom: 1px solid rgba(245, 158, 11, 0.25);';
    }

    let tagsHtml = '';
    if (item.part_tag && item.part_tag.trim() !== '') {
      tagsHtml = item.part_tag.split(/[,\s]+/).map(t => {
        const clean = t.startsWith('#') ? t : `#${t}`;
        return `<span class="member-tag-pill">${clean}</span>`;
      }).join('');
    } else {
      if (item.main_part) tagsHtml += `<span class="member-tag-pill">#${item.main_part}</span>`;
      if (item.part_b) tagsHtml += `<span class="member-tag-pill">#${item.part_b}</span>`;
    }

    if (isGuest) {
      tagsHtml = `<span class="member-tag-pill" style="background: ${guestBadgeBg}; color: ${guestTextColor}; font-weight: 700; border: 1px solid ${guestBadgeBorder};">#객원지원</span> ` + tagsHtml;
    }

    let categoryText = item.main_category || (item.main_part ? item.main_part : 'TEAM');
    let displayBadgeBg = badgeBg;
    let displayBadgeColor = badgeColor;
    let displayBadgeBorder = borderColor;

    if (isAdmin) {
      categoryText = '⚙️ 시스템 관리';
    } else if (isGuest) {
      categoryText = `🤝 객원 (${item.main_part || '세션'})`;
      displayBadgeBg = guestBadgeBg;
      displayBadgeColor = guestTextColor;
      displayBadgeBorder = guestBadgeBorder;
    }

    return `
      <div class="member-card ${borderClass} ${isGuest ? 'member-card-guest' : ''} ${isAdmin ? 'member-card-admin' : ''}" style="${cardCustomStyle}">
        <div>
          <div class="member-card-header">
            <span class="member-name">${item.name}</span>
            <span class="member-category-pill ${badgeClass}" style="background: ${displayBadgeBg} !important; color: ${displayBadgeColor} !important; border: 1px solid ${displayBadgeBorder} !important; font-weight: 700;">
              ${categoryText}
            </span>
          </div>
          <div style="font-size: 0.85rem; color: var(--sub-text); margin-top: 4px;">
            주파트: <strong style="color: var(--text-color);">${item.main_part || '-'}</strong>
            ${item.part_b ? `<span style="font-size: 0.78rem; margin-left: 4px;">(${item.part_b})</span>` : ''}
          </div>
          <div style="margin-top: 6px;">${tagsHtml}</div>
        </div>
      </div>
    `;
  }).join('');
}

// 팀원 관리 모달 CRUD
function openMemberAdminModal() {
  checkAdminAuth(() => {
    resetMemberForm();
    renderMemberAdminTable();
    const modal = document.getElementById('memberAdminModal');
    if (modal) modal.style.display = 'flex';
  });
}

function closeMemberAdminModal() {
  const modal = document.getElementById('memberAdminModal');
  if (modal) modal.style.display = 'none';
  resetMemberForm();
}

function resetMemberForm() {
  document.getElementById('editMemberId').value = '';
  document.getElementById('formMemberName').value = '';
  document.getElementById('formMemberCategory').value = 'Worship';
  document.getElementById('formMemberMainPart').value = '';
  document.getElementById('formMemberPartB').value = '';
  document.getElementById('formMemberTag').value = '';
  document.getElementById('formMemberActive').value = '활동 중';
  document.getElementById('formMemberCall').value = '';
  document.getElementById('memberFormTitle').innerText = '➕ 새 팀원 등록';
  document.getElementById('btnSaveMember').innerText = '저장하기';
}

function renderMemberAdminTable() {
  const tbody = document.getElementById('memberAdminTableBody');
  if (!tbody) return;

  if (allMembersList.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 20px; color: var(--sub-text);">등록된 팀원이 없습니다.</td></tr>';
    return;
  }

  tbody.innerHTML = allMembersList.map(item => `
    <tr style="border-bottom: 1px solid var(--border-color);">
      <td style="padding: 8px; font-weight: 600;">${item.name}</td>
      <td style="padding: 8px;">${item.main_category || '-'}</td>
      <td style="padding: 8px;">${item.main_part || '-'}</td>
      <td style="padding: 8px;"><span style="font-size: 0.75rem; padding: 2px 6px; border-radius: 4px; background: var(--card-sub-bg);">${item.active || '활동 중'}</span></td>
      <td style="padding: 8px; text-align: right; white-space: nowrap;">
        <button type="button" onclick="editMemberSetup(${item.member_id})" style="padding: 4px 8px; font-size: 0.75rem; border-radius: 4px; border: 1px solid var(--border-color); background: var(--card-bg); color: var(--text-color); cursor: pointer; margin-right: 4px;">수정</button>
        <button type="button" onclick="deleteMemberData(${item.member_id}, '${item.name}')" style="padding: 4px 8px; font-size: 0.75rem; border-radius: 4px; border: 1px solid #ef4444; background: rgba(239,68,68,0.1); color: #ef4444; cursor: pointer;">삭제</button>
      </td>
    </tr>
  `).join('');
}

function editMemberSetup(memberId) {
  const member = allMembersList.find(m => m.member_id === memberId);
  if (!member) return;

  document.getElementById('editMemberId').value = member.member_id;
  document.getElementById('formMemberName').value = member.name || '';
  document.getElementById('formMemberCategory').value = member.main_category || 'Worship';
  document.getElementById('formMemberMainPart').value = member.main_part || '';
  document.getElementById('formMemberPartB').value = member.part_b || '';
  document.getElementById('formMemberTag').value = member.part_tag || '';
  document.getElementById('formMemberActive').value = member.active || '활동 중';
  document.getElementById('formMemberCall').value = member.call || '';

  document.getElementById('memberFormTitle').innerText = `✏️ 팀원 정보 수정 (${member.name})`;
  document.getElementById('btnSaveMember').innerText = '수정 완료';
}

async function saveMemberData() {
  const memberId = document.getElementById('editMemberId').value;
  const name = document.getElementById('formMemberName').value.trim();
  const main_category = document.getElementById('formMemberCategory').value;
  const main_part = document.getElementById('formMemberMainPart').value.trim();
  const part_b = document.getElementById('formMemberPartB').value.trim();
  const part_tag = document.getElementById('formMemberTag').value.trim();
  const active = document.getElementById('formMemberActive').value;
  const call = document.getElementById('formMemberCall').value.trim();
  const saveBtn = document.getElementById('btnSaveMember');

  if (!name) {
    alert('이름을 입력해 주세요.');
    return;
  }

  const payload = {
    name, main_category,
    main_part: main_part || null,
    part_b: part_b || null,
    part_tag: part_tag || null,
    active,
    call: call || null
  };

  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.innerText = '저장 중...';
  }

  try {
    if (memberId) {
      const { error } = await supabaseClient.from('members').update(payload).eq('member_id', memberId);
      if (error) throw error;
      alert(`'${name}' 팀원 정보가 수정되었습니다.`);
    } else {
      const { error } = await supabaseClient.from('members').insert([payload]);
      if (error) throw error;
      alert(`'${name}' 팀원이 새로 등록되었습니다.`);
    }

    await loadMembersData();
    renderMemberAdminTable();
    resetMemberForm();
  } catch (err) {
    console.error('멤버 저장 오류:', err);
    alert('저장에 실패했습니다: ' + err.message);
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.innerText = '저장하기';
    }
  }
}

async function deleteMemberData(memberId, memberName) {
  if (!confirm(`정말로 '${memberName}' 팀원을 삭제하시겠습니까?`)) return;

  try {
    const { error } = await supabaseClient.from('members').delete().eq('member_id', memberId);
    if (error) throw error;

    alert(`'${memberName}' 팀원이 삭제되었습니다.`);
    await loadMembersData();
    renderMemberAdminTable();
    resetMemberForm();
  } catch (err) {
    console.error('멤버 삭제 오류:', err);
    alert('삭제에 실패했습니다: ' + err.message);
  }
}

/* ==========================================================================
   [15] 익명의견함 모듈 (Anonymous Feedback / Suggestion Box)
   ========================================================================== */
let allSuggestions = [];
const MY_SUGGESTIONS_KEY = 'shift_my_suggestion_ids';

function getMySuggestionIds() {
  try {
    return JSON.parse(localStorage.getItem(MY_SUGGESTIONS_KEY) || '[]');
  } catch (e) {
    return [];
  }
}

function saveMySuggestionId(newId) {
  const ids = getMySuggestionIds();
  if (!ids.includes(newId)) {
    ids.push(newId);
    localStorage.setItem(MY_SUGGESTIONS_KEY, JSON.stringify(ids));
  }
}

async function loadSuggestionBoxData() {
  try {
    const { data, error } = await supabaseClient
      .from('suggestion_box')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) throw error;
    allSuggestions = data || [];
    renderMySuggestions();
    renderCompletedSuggestions();
  } catch (err) {
    console.error('의견함 데이터 로드 오류:', err);
  }
}

async function handleFeedbackSubmit(e) {
  e.preventDefault();

  const categoryEl = document.getElementById('feedbackCategory');
  const contentEl = document.getElementById('feedbackContent');
  const btn = document.getElementById('btnSubmitFeedback');

  const category = categoryEl.value;
  const content = contentEl.value.trim();

  if (!content) {
    alert('의견 내용을 입력해 주세요.');
    return;
  }

  btn.disabled = true;
  btn.innerText = '전송 중...';

  try {
    const { data, error } = await supabaseClient
      .from('suggestion_box')
      .insert([{ category, content, status: '접수됨' }])
      .select();

    if (error) throw error;

    if (data && data.length > 0) {
      saveMySuggestionId(data[0].id);
      if (typeof pushSyncDataToCloud === 'function') {
        await pushSyncDataToCloud();
      }
    }

    alert('소중한 의견이 익명으로 안전하게 접수되었습니다! 🙏');
    contentEl.value = '';
    await loadSuggestionBoxData();
  } catch (err) {
    console.error('의견 제출 실패:', err);
    alert('오류 발생: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.innerText = '✉️ 익명으로 의견 보내기';
  }
}

function getStatusClass(status) {
  switch (status) {
    case '접수됨': return 'status-received';
    case '검토중': return 'status-reviewing';
    case '반영완료': return 'status-completed';
    case '보류': return 'status-hold';
    default: return 'status-received';
  }
}

function renderMySuggestions() {
  const section = document.getElementById('myFeedbackSection');
  const container = document.getElementById('myFeedbackList');
  if (!section || !container) return;

  const myIds = getMySuggestionIds();
  const myItems = allSuggestions.filter(item => myIds.includes(item.id));

  if (myItems.length === 0) {
    section.style.display = 'none';
    return;
  }

  section.style.display = 'block';
  container.innerHTML = myItems.map(item => {
    const dateStr = item.created_at ? item.created_at.split('T')[0] : '';
    return `
      <div style="background: var(--card-bg); padding: 12px; border-radius: 8px; border: 1px solid var(--border-color);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
          <span style="font-size: 0.8rem; font-weight: 700; color: var(--accent-color);">[${item.category}]</span>
          <span class="status-tag ${getStatusClass(item.status)}">${item.status || '접수됨'}</span>
        </div>
        <div style="font-size: 0.88rem; line-height: 1.5; color: var(--text-color);">${item.content}</div>
        ${item.admin_comment ? `
          <div class="admin-comment-box">
            <strong style="color: var(--accent-color); font-size: 0.78rem; display: block; margin-bottom: 2px;">💬 관리자 답변</strong>
            ${item.admin_comment}
          </div>
        ` : ''}
        <div style="font-size: 0.75rem; color: var(--sub-text); text-align: right; margin-top: 4px;">작성일: ${dateStr}</div>
      </div>
    `;
  }).join('');
}

function renderCompletedSuggestions() {
  const container = document.getElementById('completedFeedbackList');
  if (!container) return;

  const completed = allSuggestions.filter(item => item.status === '반영완료');

  if (completed.length === 0) {
    container.innerHTML = '<div style="text-align: center; padding: 30px; color: var(--sub-text); background: var(--card-sub-bg); border-radius: 10px;">아직 반영 완료된 의견이 없습니다. 좋은 의견을 남겨주시면 정성껏 검토하겠습니다!</div>';
    return;
  }

  container.innerHTML = completed.map(item => {
    const dateStr = item.created_at ? item.created_at.split('T')[0] : '';
    return `
      <div class="card" style="border-left: 4px solid #10b981; margin-bottom: 0;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <span class="notice-tag tag-notice">${item.category}</span>
          <span class="status-tag status-completed">✅ 반영완료</span>
        </div>
        <div style="font-size: 0.92rem; line-height: 1.6; color: var(--text-color); margin-bottom: 10px; white-space: pre-wrap;">${item.content}</div>
        ${item.admin_comment ? `
          <div class="admin-comment-box" style="background: var(--card-sub-bg);">
            <strong style="color: #047857; font-size: 0.8rem; display: block; margin-bottom: 3px;">💬 관리자 코멘트</strong>
            <div style="font-size: 0.88rem; color: var(--text-color);">${item.admin_comment}</div>
          </div>
        ` : ''}
        <div style="font-size: 0.75rem; color: var(--sub-text); margin-top: 8px; text-align: right;">반영 처리일: ${dateStr}</div>
      </div>
    `;
  }).join('');
}

// 의견함 관리자 모달 CRUD
function openFeedbackAdminModal() {
  checkAdminAuth(() => {
    renderAdminFeedbackList();
    const modal = document.getElementById('feedbackAdminModal');
    if (modal) modal.style.display = 'flex';
  });
}

function closeFeedbackAdminModal() {
  const modal = document.getElementById('feedbackAdminModal');
  if (modal) modal.style.display = 'none';
}

function renderAdminFeedbackList() {
  const container = document.getElementById('adminFeedbackList');
  if (!container) return;

  if (allSuggestions.length === 0) {
    container.innerHTML = '<div style="text-align: center; padding: 30px; color: var(--sub-text);">들어온 의견이 없습니다.</div>';
    return;
  }

  container.innerHTML = allSuggestions.map(item => `
    <div style="background: var(--card-sub-bg); padding: 14px; border-radius: 10px; border: 1px solid var(--border-color);">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
        <span style="font-weight: 700; font-size: 0.85rem; color: var(--accent-color);">[${item.category}]</span>
        <span class="status-tag ${getStatusClass(item.status)}">${item.status}</span>
      </div>
      <p style="font-size: 0.92rem; line-height: 1.6; margin-bottom: 10px; white-space: pre-wrap;">${item.content}</p>
      <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px;">
        <button type="button" onclick="updateSuggestionStatus(${item.id}, '접수됨')" class="btn-action btn-secondary" style="padding: 4px 8px; font-size: 0.75rem;">접수됨</button>
        <button type="button" onclick="updateSuggestionStatus(${item.id}, '검토중')" class="btn-action btn-secondary" style="padding: 4px 8px; font-size: 0.75rem; border-color: #d97706; color: #d97706;">🔍 검토중</button>
        <button type="button" onclick="updateSuggestionStatus(${item.id}, '반영완료')" class="btn-action btn-secondary" style="padding: 4px 8px; font-size: 0.75rem; border-color: #10b981; color: #10b981;">✅ 반영완료</button>
        <button type="button" onclick="updateSuggestionStatus(${item.id}, '보류')" class="btn-action btn-secondary" style="padding: 4px 8px; font-size: 0.75rem; border-color: #64748b; color: #64748b;">⏸️ 보류</button>
        <button type="button" onclick="deleteSuggestion(${item.id})" class="btn-action btn-secondary" style="padding: 4px 8px; font-size: 0.75rem; border-color: #ef4444; color: #ef4444; margin-left: auto;">삭제</button>
      </div>
      <div style="display: flex; gap: 6px;">
        <input type="text" id="comment-input-${item.id}" value="${item.admin_comment || ''}" placeholder="답변 입력..." style="flex: 1; padding: 6px 10px; border-radius: 6px; border: 1px solid var(--border-color); background: var(--card-bg); color: var(--text-color); font-size: 0.82rem;">
        <button type="button" onclick="saveAdminComment(${item.id})" class="btn-action btn-primary" style="padding: 6px 12px; font-size: 0.8rem;">저장</button>
      </div>
    </div>
  `).join('');
}

async function updateSuggestionStatus(id, newStatus) {
  try {
    const { error } = await supabaseClient.from('suggestion_box').update({ status: newStatus }).eq('id', id);
    if (error) throw error;
    await loadSuggestionBoxData();
    renderAdminFeedbackList();
  } catch (err) {
    alert('상태 변경 실패: ' + err.message);
  }
}

async function saveAdminComment(id) {
  const input = document.getElementById(`comment-input-${id}`);
  const comment = input ? input.value.trim() : '';

  try {
    const { error } = await supabaseClient.from('suggestion_box').update({ admin_comment: comment || null }).eq('id', id);
    if (error) throw error;
    alert('코멘트가 저장되었습니다.');
    await loadSuggestionBoxData();
    renderAdminFeedbackList();
  } catch (err) {
    alert('저장 실패: ' + err.message);
  }
}

async function deleteSuggestion(id) {
  if (!confirm('이 의견을 정말 삭제하시겠습니까?')) return;
  try {
    const { error } = await supabaseClient.from('suggestion_box').delete().eq('id', id);
    if (error) throw error;
    await loadSuggestionBoxData();
    renderAdminFeedbackList();
  } catch (err) {
    alert('삭제 실패: ' + err.message);
  }
}

/* ==========================================================================
   [16] 통합 환경설정, 기기 동기화, 글꼴, Wake Lock (Settings & Sync)
   ========================================================================== */
function openSettingsModal() {
  if (typeof closeNotificationModal === 'function') closeNotificationModal();
  const modal = document.getElementById('settingsModal');
  if (!modal) return;
  modal.style.display = 'flex';

  // 1. 기기 동기화 코드 세팅
  let myCode = localStorage.getItem(SYNC_KEY_STORAGE);
  if (!myCode || myCode === '-' || myCode.trim() === '') {
    const randPart = Math.random().toString(36).substring(2, 8).toUpperCase();
    myCode = 'SHIFT-' + randPart;
    localStorage.setItem(SYNC_KEY_STORAGE, myCode);
  }

  const codeDisplay = document.getElementById('mySyncCodeDisplay');
  if (codeDisplay) codeDisplay.innerText = myCode;

  // 2. 테마 반영
  const currentTheme = localStorage.getItem('shift_theme') || 'light';
  const themeSelect = document.getElementById('settingThemeSelect');
  if (themeSelect) themeSelect.value = currentTheme;

  // 3. 글꼴 반영
  const currentFont = localStorage.getItem('shift_font') || 'Pretendard';
  const fontSelect = document.getElementById('settingFontSelect');
  if (fontSelect) fontSelect.value = currentFont;

  // 4. 브라우저 알림 권한 체크 반영
  const notiToggle = document.getElementById('settingNotificationToggle');
  if (notiToggle) {
    notiToggle.checked = ('Notification' in window && Notification.permission === 'granted');
  }
}

function closeSettingsModal() {
  const modal = document.getElementById('settingsModal');
  if (modal) modal.style.display = 'none';
}

async function copySyncCode(event) {
  const codeDisplay = document.getElementById('mySyncCodeDisplay');
  let code = codeDisplay ? codeDisplay.innerText.trim() : '';
  if (!code || code === '-') {
    code = localStorage.getItem(SYNC_KEY_STORAGE) || '';
  }

  if (!code || code === '-') {
    const randPart = Math.random().toString(36).substring(2, 8).toUpperCase();
    code = 'SHIFT-' + randPart;
    localStorage.setItem(SYNC_KEY_STORAGE, code);
    if (codeDisplay) codeDisplay.innerText = code;
  }

  const copyBtn = (event && event.target) ? event.target : document.querySelector('button[onclick*="copySyncCode"]');
  const originalBtnText = copyBtn ? copyBtn.innerText : '📋 코드 복사';
  if (copyBtn) {
    copyBtn.disabled = true;
    copyBtn.innerText = '☁️ 저장 중...';
  }

  try {
    let mySuggestionIds = [];
    try {
      const storedIds = localStorage.getItem(MY_SUGGESTIONS_KEY);
      if (storedIds) {
        mySuggestionIds = JSON.parse(storedIds);
        if (!Array.isArray(mySuggestionIds)) mySuggestionIds = [];
      }
    } catch (e) {
      mySuggestionIds = [];
    }

    const currentSettings = {
      theme: localStorage.getItem('shift_theme') || 'light',
      font: localStorage.getItem('shift_font') || 'Pretendard',
      my_suggestion_ids: mySuggestionIds,
      updated_at: new Date().toISOString()
    };

    const { error } = await supabaseClient
      .from('user_sync')
      .upsert({
        sync_code: code,
        settings: currentSettings,
        updated_at: new Date().toISOString()
      }, { onConflict: 'sync_code' });

    if (error) throw error;

    let copied = false;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(code);
        copied = true;
      } catch (clipErr) {
        console.warn('클립보드 폴백:', clipErr);
      }
    }

    if (!copied) fallbackCopy(code);

    alert(`🎉 [ ${code} ]\n설정과 작성한 건의글 기록이 클라우드에 백업 및 복사되었습니다!\n다른 기기에서 붙여넣고 [불러오기]를 눌러주세요.`);
  } catch (err) {
    console.error('동기화 저장 오류:', err);
    alert(`⚠️ 서버 저장 실패\n\n${err.message}`);
  } finally {
    if (copyBtn) {
      copyBtn.disabled = false;
      copyBtn.innerText = originalBtnText;
    }
  }
}

async function handleApplySyncCode(event) {
  if (event && event.preventDefault) event.preventDefault();

  const inputEl = document.getElementById('syncCodeInput');
  const code = inputEl ? inputEl.value.trim().toUpperCase() : '';

  if (!code) {
    alert('동기화 코드를 입력해 주세요.');
    if (inputEl) inputEl.focus();
    return;
  }

  const btn = (event && event.target) ? event.target : document.getElementById('btnRestoreSync');
  const originalBtnText = btn ? btn.innerText : '불러오기';
  if (btn) {
    btn.disabled = true;
    btn.innerText = '조회 중...';
  }

  try {
    const { data, error } = await supabaseClient
      .from('user_sync')
      .select('*')
      .ilike('sync_code', code)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      throw new Error(`[ ${code} ]에 해당하는 동기화 기록이 없습니다.\n코드를 생성한 기기에서 먼저 [코드 복사]를 눌러 저장해 주세요.`);
    }

    localStorage.setItem(SYNC_KEY_STORAGE, data.sync_code);

    if (data.settings) {
      const settings = typeof data.settings === 'string' ? JSON.parse(data.settings) : data.settings;
      if (settings.theme) applyTheme(settings.theme);
      if (settings.font && typeof applyFont === 'function') applyFont(settings.font);
      if (settings.my_suggestion_ids && Array.isArray(settings.my_suggestion_ids)) {
        localStorage.setItem(MY_SUGGESTIONS_KEY, JSON.stringify(settings.my_suggestion_ids));
      }
    }

    alert('🎉 기기 동기화가 완료되었습니다!\n개인 설정 및 건의글 처리 현황 조회를 위해 포털을 새로고침합니다.');
    location.reload();
  } catch (err) {
    console.error('동기화 불러오기 실패:', err);
    alert('불러오기 실패: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerText = originalBtnText;
    }
  }
}

async function pushSyncDataToCloud() {
  const syncKey = localStorage.getItem(SYNC_KEY_STORAGE);
  if (!syncKey || syncKey === '-') return;

  try {
    if (!supabaseClient) return;

    let mySuggestions = [];
    try {
      const stored = localStorage.getItem(MY_SUGGESTIONS_KEY);
      if (stored) mySuggestions = JSON.parse(stored);
    } catch (e) {
      mySuggestions = [];
    }

    const currentSettings = {
      theme: localStorage.getItem('shift_theme') || 'light',
      font: localStorage.getItem('shift_font') || 'Pretendard',
      my_suggestion_ids: mySuggestions,
      updated_at: new Date().toISOString()
    };

    await supabaseClient
      .from('user_sync')
      .upsert({
        sync_code: syncKey,
        settings: currentSettings,
        updated_at: new Date().toISOString()
      }, { onConflict: 'sync_code' });
  } catch (err) {
    console.warn('백그라운드 동기화 실패:', err);
  }
}

// PWA 홈 화면 추가 안내
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
});

function triggerPWAInstall() {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(() => { deferredPrompt = null; });
  } else {
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    if (isIOS) {
      alert('📱 [아이폰 홈 화면 추가 안내]\n\n사파리 하단의 [공유] ➔ [홈 화면에 추가]를 선택해 주세요.');
    } else {
      alert('📱 [안드로이드/PC 앱 추가 안내]\n\n브라우저 우측 상단 [더보기(점 3개)] ➔ [홈 화면에 추가]를 선택해 주세요.');
    }
  }
}

// 글꼴 변경 적용
function applyFont(fontKey) {
  let selectedFont = '';

  switch (fontKey) {
    case 'NanumSquareRound':
      selectedFont = "'NanumSquareRound', sans-serif";
      break;
    case 'GangwonEdu':
      selectedFont = "'GangwonEdu', cursive, sans-serif";
      break;
    case 'Escoredream':
      selectedFont = "'Escoredream', sans-serif";
      break;
    case 'Pretendard':
    default:
      fontKey = 'Pretendard';
      selectedFont = "'Pretendard', -apple-system, BlinkMacSystemFont, system-ui, sans-serif";
      break;
  }

  let fontTag = document.getElementById('shift-font-enforcer');
  if (!fontTag) {
    fontTag = document.createElement('style');
    fontTag.id = 'shift-font-enforcer';
    document.head.appendChild(fontTag);
  }

  fontTag.innerHTML = `
    html, body, button, input, select, textarea, span, p, div, strong, a, h1, h2, h3, h4, h5, h6 {
      font-family: ${selectedFont} !important;
    }
  `;

  localStorage.setItem('shift_font', fontKey);
  const sel = document.getElementById('settingFontSelect');
  if (sel && sel.value !== fontKey) {
    sel.value = fontKey;
  }
}

// 화면 켜짐 유지 (Wake Lock API)
let wakeLockSentinel = null;
async function toggleWakeLock(enable) {
  if (!('wakeLock' in navigator)) {
    if (enable) alert('현재 브라우저에서는 화면 켜짐 유지(Wake Lock) 기능을 지원하지 않습니다.');
    const el = document.getElementById('settingWakeLockToggle');
    if (el) el.checked = false;
    return;
  }

  try {
    if (enable) {
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinel.addEventListener('release', () => {
        wakeLockSentinel = null;
      });
    } else if (wakeLockSentinel) {
      await wakeLockSentinel.release();
      wakeLockSentinel = null;
    }
  } catch (err) {
    console.warn('Wake Lock 설정 실패:', err);
  }
}

// 캐시 초기화 및 강제 새로고침
async function forceAppRefresh() {
  if (!confirm('포털 캐시를 초기화하고 최신 상태로 새로고침하시겠습니까?')) {
    return;
  }

  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      for (const registration of registrations) {
        await registration.unregister();
      }
    }

    if ('caches' in window) {
      const cacheNames = await caches.keys();
      for (const name of cacheNames) {
        await caches.delete(name);
      }
    }

    const cleanUrl = window.location.origin + window.location.pathname + '?reload=' + Date.now();
    window.location.replace(cleanUrl);
  } catch (err) {
    console.error('캐시 초기화 중 오류:', err);
    window.location.reload();
  }
}

/* ==========================================================================
   [17] 세션 악보 모달 및 구글 드라이브 연동 (Session Score & Drive Upload)
   ========================================================================== */
const SESSION_DRIVE_UPLOAD_URL = 'https://script.google.com/macros/s/AKfycbwGcd0ZCNVTPjS-9ugT7m7rd2zQOJa3tSu5ffbwWhHgUSIEG6FiIlwl5JgaHMgTmKzc/exec';
let currentWeekSchedule = null;

async function openSessionScoreModal() {
  const modal = document.getElementById('sessionScoreModal');
  const titleEl = document.getElementById('sessionModalTitle');

  if (!modal) return;
  modal.style.display = 'flex';

  let targetSchedule = currentScheduleData;
  if (!targetSchedule) {
    const thisSundayStr = getThisSundayDateString();
    targetSchedule = { date: thisSundayStr, worship_title: '주일예배', session_score_url: '' };
  }

  currentWeekSchedule = targetSchedule;
  if (titleEl) titleEl.innerText = `${targetSchedule.date} 세션 악보`;
  renderSessionScoreContent(targetSchedule.session_score_url || '');
}

function closeSessionScoreModal() {
  const modal = document.getElementById('sessionScoreModal');
  if (modal) modal.style.display = 'none';
}

function renderSessionScoreContent(scoreUrl) {
  const body = document.getElementById('sessionScoreBody');
  if (!body) return;

  if (scoreUrl && typeof scoreUrl === 'string' && scoreUrl.trim().length > 0 && scoreUrl !== '-') {
    const url = scoreUrl.trim();
    let previewUrl = url;
    let downloadUrl = url;

    const fileIdMatch = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (fileIdMatch && fileIdMatch[1]) {
      const fileId = fileIdMatch[1];
      previewUrl = `https://drive.google.com/file/d/${fileId}/preview`;
      downloadUrl = `https://drive.google.com/uc?export=download&id=${fileId}`;
    }

    body.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; flex-wrap: wrap; gap: 8px;">
        <span style="font-size: 0.88rem; color: #10b981; font-weight: 700;">✅ 등록된 세션 악보가 있습니다</span>
        <div style="display: flex; gap: 8px;">
          <a href="${url}" target="_blank" rel="noopener noreferrer" class="btn-action btn-secondary" style="font-size: 0.8rem; padding: 6px 12px;">
            🔍 드라이브 열기
          </a>
          <a href="${downloadUrl}" target="_blank" rel="noopener noreferrer" class="btn-action btn-primary" style="font-size: 0.8rem; padding: 6px 12px;">
            ⬇️ 다운로드
          </a>
        </div>
      </div>
      <div style="width: 100%; height: 420px; border-radius: 10px; overflow: hidden; border: 1px solid var(--border-color); background: #000; margin-bottom: 14px;">
        <iframe src="${previewUrl}" style="width: 100%; height: 100%; border: none;" allow="autoplay"></iframe>
      </div>
      <details style="font-size: 0.82rem; color: var(--sub-text); margin-top: 10px;">
        <summary style="cursor: pointer; font-weight: 600;">🔄 다른 악보 파일로 변경(재업로드)하기</summary>
        <div style="margin-top: 12px; padding: 14px; background: rgba(0,0,0,0.1); border-radius: 8px;">
          <input type="file" id="sessionScoreFileInput" accept="application/pdf,image/*" style="font-size: 0.82rem; width: 100%; margin-bottom: 8px;">
          <button type="button" id="btnUploadSessionScore" onclick="handleSessionScoreUpload()" class="btn-action btn-primary" style="width: 100%; padding: 10px; font-weight: 700; border-radius: 8px;">
            📤 새 악보로 교체 업로드
          </button>
          <div id="sessionUploadStatus" style="font-size: 0.8rem; text-align: center; margin-top: 8px; display: none;"></div>
        </div>
      </details>
    `;
  } else {
    body.innerHTML = `
      <div style="text-align: center; padding: 32px 18px; background: rgba(255, 255, 255, 0.03); border-radius: 12px; border: 1px dashed var(--border-color); margin-bottom: 10px;">
        <div style="font-size: 2.8rem; margin-bottom: 10px; line-height: 1;">📑</div>
        <h4 style="font-size: 1.05rem; font-weight: 700; margin: 0 0 8px 0;">등록된 세션 악보가 없습니다</h4>
        <p style="font-size: 0.84rem; color: var(--sub-text); margin: 0 0 20px 0; line-height: 1.6;">
          악보 파일(PDF 또는 이미지)을 첨부하시면 팀 드라이브에 저장되고 포털에 자동 연동됩니다.
        </p>
        <div style="display: flex; flex-direction: column; gap: 10px; max-width: 420px; margin: 0 auto; text-align: left;">
          <input type="file" id="sessionScoreFileInput" accept="application/pdf,image/*" style="font-size: 0.82rem; padding: 8px; border: 1px solid var(--border-color); border-radius: 8px; background: var(--bg-color); color: var(--text-color); width: 100%;">
          <button type="button" id="btnUploadSessionScore" onclick="handleSessionScoreUpload()" class="btn-action btn-primary" style="padding: 12px; font-size: 0.9rem; font-weight: 700; width: 100%; border-radius: 8px;">
            📤 구글 드라이브에 저장 & 링크 연동
          </button>
          <div id="sessionUploadStatus" style="font-size: 0.8rem; text-align: center; margin-top: 6px; display: none;"></div>
        </div>
      </div>
    `;
  }
}

async function openArchiveSessionScore(dateStr) {
  const modal = document.getElementById('sessionScoreModal');
  const titleEl = document.getElementById('sessionModalTitle');
  const bodyEl = document.getElementById('sessionScoreBody');

  if (!modal) return;
  modal.style.display = 'flex';
  if (bodyEl) bodyEl.innerHTML = '<div style="text-align: center; padding: 30px; color: var(--sub-text);">악보 정보를 불러오는 중입니다... ⏳</div>';

  try {
    const { data, error } = await supabaseClient
      .from('schedules')
      .select('*')
      .eq('date', dateStr)
      .single();

    if (error) throw error;
    currentWeekSchedule = data;
    if (titleEl) titleEl.innerText = `${data.date} 세션 악보`;
    renderSessionScoreContent(data.session_score_url || '');
  } catch (err) {
    console.error('아카이브 악보 로드 실패:', err);
    if (bodyEl) {
      bodyEl.innerHTML = `<div style="text-align: center; padding: 24px; color: #ef4444;">데이터 로드 오류: ${err.message}</div>`;
    }
  }
}

async function handleSessionScoreUpload() {
  const fileInput = document.getElementById('sessionScoreFileInput');
  const statusEl = document.getElementById('sessionUploadStatus');
  const btn = document.getElementById('btnUploadSessionScore');

  if (!fileInput.files || fileInput.files.length === 0) {
    alert('업로드할 악보 파일(PDF 또는 이미지)을 선택해 주세요.');
    return;
  }

  const file = fileInput.files[0];
  if (file.size > 25 * 1024 * 1024) {
    alert('파일 크기가 너무 큽니다. 25MB 이하의 파일을 선택해 주세요.');
    return;
  }

  btn.disabled = true;
  btn.innerText = '드라이브 전송 중...';
  statusEl.style.display = 'block';
  statusEl.style.color = 'var(--sub-text)';
  statusEl.innerText = `⏳ "${file.name}" 파일을 업로드하는 중입니다...`;

  try {
    const base64Data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

    const targetDate = currentWeekSchedule.date;
    const worshipTitle = currentWeekSchedule.worship_title || '예배';

    const payload = {
      date: targetDate,
      worshipTitle: worshipTitle,
      originalName: file.name,
      mimeType: file.type,
      base64Data: base64Data
    };

    const response = await fetch(SESSION_DRIVE_UPLOAD_URL, {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }
    });

    const res = await response.json();
    if (!res.success || !res.viewUrl) {
      throw new Error(res.message || '드라이브 업로드에 실패했습니다.');
    }

    statusEl.innerText = '⚡ Supabase DB 링크 동기화 중...';

    const { error: dbError } = await supabaseClient
      .from('schedules')
      .update({ session_score_url: res.viewUrl })
      .eq('date', targetDate);

    if (dbError) throw dbError;

    currentWeekSchedule.session_score_url = res.viewUrl;
    alert(`🎉 세션 악보가 성공적으로 등록되었습니다!\n파일명: ${res.fileName}`);
    renderSessionScoreContent(res.viewUrl);
  } catch (err) {
    console.error('세션 악보 업로드 오류:', err);
    statusEl.style.color = '#ef4444';
    statusEl.innerText = `❌ 업로드 실패: ${err.message}`;
    alert(`오류 발생: ${err.message}`);
  } finally {
    btn.disabled = false;
    btn.innerText = '📤 구글 드라이브에 저장 & 링크 연동';
  }
}

/* ==========================================================================
   [18] 최고관리자 업데이트 노트 발행 모달 (Super Admin Update Note)
   ========================================================================== */
function openUpdateNoteCreatorModal() {
  if (typeof isSuperAdmin === 'function' && !isSuperAdmin()) {
    alert('서버 최고관리자만 접근할 수 있습니다.');
    return;
  }

  const modal = document.getElementById('updateNoteModal');
  if (!modal) {
    console.error('updateNoteModal 요소를 찾을 수 없습니다.');
    return;
  }

  if (modal.parentElement !== document.body) {
    document.body.appendChild(modal);
  }

  const verInput = document.getElementById('newVersionTag');
  const summaryInput = document.getElementById('newVersionSummary');
  const detailsInput = document.getElementById('newVersionContent');
  const catSelect = document.getElementById('newVersionCategory');

  if (verInput) verInput.value = '';
  if (summaryInput) summaryInput.value = '';
  if (detailsInput) detailsInput.value = '';
  if (catSelect) catSelect.selectedIndex = 0;

  modal.style.display = 'flex';
}

function closeUpdateNoteModal() {
  const modal = document.getElementById('updateNoteModal');
  if (modal) modal.style.display = 'none';
}

async function handleCreateUpdateNote(e) {
  if (e) e.preventDefault();

  const version = document.getElementById('newVersionTag')?.value.trim() || '';
  const category = document.getElementById('newVersionCategory')?.value || '[업데이트]';
  const summary = document.getElementById('newVersionSummary')?.value.trim() || '';
  const details = document.getElementById('newVersionContent')?.value.trim() || '';
  const btn = document.getElementById('btnPublishNote');

  if (!version) {
    alert('버전명을 입력해주세요.');
    return;
  }
  if (!summary) {
    alert('업데이트 요약을 입력해주세요.');
    return;
  }
  if (!details) {
    alert('세부 변경 내역을 입력해주세요.');
    return;
  }

  const title = `${category} ${version} - ${summary}`;
  const formattedContent = `[배포 버전]: ${version}\n[업데이트 개요]: ${summary}\n\n───────────────\n📌 주요 변경 내역\n───────────────\n${details}`;

  if (btn) {
    btn.disabled = true;
    btn.innerText = '발행 중...';
  }

  try {
    const { error } = await supabaseClient
      .from('notice')
      .insert([{
        title,
        content: formattedContent,
        author: '서버 관리자',
        is_pinned: false
      }]);

    if (error) throw error;

    alert(`🎉 ${version} 업데이트 노트가 성공적으로 배포되었습니다!`);
    closeUpdateNoteModal();

    if (typeof loadNoticeData === 'function') {
      await loadNoticeData();
    }
  } catch (err) {
    console.error('발행 실패:', err);
    alert('발행 실패: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerText = '등록 및 배포';
    }
  }
}

/* ==========================================================================
   [19] SHIFT 놀이터 서브탭 및 게임 모듈 제어 (SNS / 포춘쿠키 제거 완료)
   ========================================================================== */
let currentRouletteType = 'penalty';
let rouletteItems = [];
let rouletteAngle = 0;
let isSpinning = false;
const rouletteColors = ['#f43f5e', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#ec4899', '#64748b'];

function switchPlaygroundSubTab(subTab) {
  ['game', 'prayer', 'music'].forEach(tab => {
    const btn = document.getElementById(`pg-subtab-${tab}`);
    const content = document.getElementById(`pg-content-${tab}`);
    if (btn) btn.className = (tab === subTab) ? 'btn-action btn-primary' : 'btn-action btn-secondary';
    if (content) content.style.display = (tab === subTab) ? 'block' : 'none';
  });

  if (subTab === 'game') initGameModule();
  if (subTab === 'prayer' && typeof loadPrayerForestData === 'function') loadPrayerForestData();
  if (subTab !== 'music' && typeof isMetroPlaying !== 'undefined' && isMetroPlaying && typeof toggleMetronome === 'function') {
    toggleMetronome();
  }
}

async function initGameModule() {
  if (!allMembersList || allMembersList.length === 0) {
    await loadMembersData();
  }
  populateRouletteTargetSelect();
  populateRouletteMemberCheckboxes();
  populateLadderMemberCheckboxes();
  updateRouletteWheel();
}

function switchGameMode(mode, btnEl) {
  const modes = ['roulette', 'ladder'];
  modes.forEach(m => {
    const panel = document.getElementById(`game-panel-${m}`);
    if (panel) panel.style.display = (m === mode) ? 'block' : 'none';
  });

  if (btnEl) {
    document.querySelectorAll('#pg-content-game .member-cat-btn').forEach(b => b.classList.remove('active'));
    btnEl.classList.add('active');
  }

  if (mode === 'timer' && typeof resetTimerGameUI === 'function') resetTimerGameUI();
}

/* ==========================================================================
   [20] 놀이터 미니게임 & 메트로놈 엔진
        (룰렛 / 사다리타기 / 비주얼 탭 메트로놈)
        * SNS 취향표(loadSnsFeedData 등) 제거 완료
   ========================================================================== */

/* ---------------------------------------------------
   20-1. 🎡 룰렛 게임
--------------------------------------------------- */
function setRouletteType(type) {
  currentRouletteType = type;
  const btnPen = document.getElementById('btnModePenalty');
  const btnMem = document.getElementById('btnModeMember');
  const boxPen = document.getElementById('rouletteSetupPenalty');
  const boxMem = document.getElementById('rouletteSetupMember');

  if (type === 'penalty') {
    if (btnPen) btnPen.className = 'btn-action btn-primary';
    if (btnMem) btnMem.className = 'btn-action btn-secondary';
    if (boxPen) boxPen.style.display = 'block';
    if (boxMem) boxMem.style.display = 'none';
  } else {
    if (btnPen) btnPen.className = 'btn-action btn-secondary';
    if (btnMem) btnMem.className = 'btn-action btn-primary';
    if (boxPen) boxPen.style.display = 'none';
    if (boxMem) boxMem.style.display = 'block';
  }
  updateRouletteWheel();
}

function getActiveMembers() {
  if (!allMembersList) return [];
  return allMembersList.filter(m => (m.active || '').trim() === '활동 중');
}

function populateRouletteTargetSelect() {
  const select = document.getElementById('rouletteTargetMemberSelect');
  if (!select) return;
  const actives = getActiveMembers();
  select.innerHTML = actives.map(m => `<option value="${m.name}">${m.name} (${m.main_part || '팀원'})</option>`).join('');
}

function populateRouletteMemberCheckboxes() {
  const container = document.getElementById('rouletteMemberCheckboxList');
  if (!container) return;
  const actives = getActiveMembers();
  container.innerHTML = actives.map(m => `
    <label style="display: flex; align-items: center; gap: 4px; font-size: 0.8rem; cursor: pointer; user-select: none;">
      <input type="checkbox" class="roulette-member-cb" value="${m.name}" checked onchange="updateRouletteWheel()">
      ${m.name}
    </label>
  `).join('');
}

function toggleAllRouletteMembers(checked) {
  document.querySelectorAll('.roulette-member-cb').forEach(cb => cb.checked = checked);
  updateRouletteWheel();
}

function updateRouletteWheel() {
  if (currentRouletteType === 'penalty') {
    const input = document.getElementById('roulettePenaltiesInput')?.value || '';
    rouletteItems = input.split(/[,/]+/).map(v => v.trim()).filter(Boolean);
    if (rouletteItems.length === 0) rouletteItems = ['벌칙 없음'];
  } else {
    const cbs = document.querySelectorAll('.roulette-member-cb:checked');
    rouletteItems = Array.from(cbs).map(cb => cb.value);
    if (rouletteItems.length === 0) rouletteItems = ['선택된 멤버 없음'];
  }
  drawRouletteWheel();
}

function drawRouletteWheel() {
  const canvas = document.getElementById('rouletteCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const numSegments = rouletteItems.length;
  const radius = canvas.width / 2;
  const anglePerSegment = (2 * Math.PI) / numSegments;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < numSegments; i++) {
    const segAngle = rouletteAngle + i * anglePerSegment;
    ctx.beginPath();
    ctx.moveTo(radius, radius);
    ctx.arc(radius, radius, radius - 4, segAngle, segAngle + anglePerSegment);
    ctx.closePath();
    ctx.fillStyle = rouletteColors[i % rouletteColors.length];
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.translate(radius, radius);
    ctx.rotate(segAngle + anglePerSegment / 2);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(rouletteItems[i], radius - 20, 5);
    ctx.restore();
  }
}

function spinRoulette() {
  if (isSpinning) return;
  if (rouletteItems.length < 2) {
    alert('룰렛 항목이 최소 2개 이상이어야 합니다.');
    return;
  }

  isSpinning = true;
  const spinBtn = document.getElementById('btnSpinRoulette');
  if (spinBtn) spinBtn.disabled = true;

  const fullSpins = 5 + Math.floor(Math.random() * 5);
  const extraAngle = Math.random() * 2 * Math.PI;
  const targetAngle = rouletteAngle + (fullSpins * 2 * Math.PI) + extraAngle;

  let start = null;
  const duration = 4000;

  function animate(time) {
    if (!start) start = time;
    const progress = Math.min((time - start) / duration, 1);
    const easeOut = 1 - Math.pow(1 - progress, 3);
    rouletteAngle = targetAngle * easeOut;
    drawRouletteWheel();

    if (progress < 1) {
      requestAnimationFrame(animate);
    } else {
      isSpinning = false;
      if (spinBtn) spinBtn.disabled = false;

      const num = rouletteItems.length;
      const arc = (2 * Math.PI) / num;
      const normalized = (3 * Math.PI / 2 - (rouletteAngle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      const winIndex = Math.floor(normalized / arc);
      const winner = rouletteItems[winIndex];

      if (currentRouletteType === 'penalty') {
        const targetMember = document.getElementById('rouletteTargetMemberSelect')?.value || '선택된 멤버';
        alert(`🎉 [벌칙 룰렛 결과]\n\n'${targetMember}' 님의 벌칙:\n▶ [ ${winner} ] 당첨! 👏`);
      } else {
        const fixedPenalty = document.getElementById('rouletteFixedPenaltyInput')?.value || '벌칙';
        alert(`🎉 [랜덤 룰렛 결과]\n\n${fixedPenalty} 수행자:\n▶ [ ${winner} ] 님 당첨! 축하합니다! 👏`);
      }
    }
  }
  requestAnimationFrame(animate);
}

/* ---------------------------------------------------
   20-2. 🪜 사다리타기
--------------------------------------------------- */
function populateLadderMemberCheckboxes() {
  const container = document.getElementById('ladderMemberCheckboxList');
  if (!container) return;
  const actives = getActiveMembers();
  container.innerHTML = actives.map(m => `
    <label style="display: flex; align-items: center; gap: 4px; font-size: 0.8rem; cursor: pointer; user-select: none;">
      <input type="checkbox" class="ladder-member-cb" value="${m.name}" checked>
      ${m.name}
    </label>
  `).join('');
}

function toggleAllLadderMembers(checked) {
  document.querySelectorAll('.ladder-member-cb').forEach(cb => cb.checked = checked);
}

function buildAndStartLadder() {
  const cbs = document.querySelectorAll('.ladder-member-cb:checked');
  const selectedMembers = Array.from(cbs).map(cb => cb.value);
  const rawResults = (document.getElementById('ladderResultsInput')?.value || '').split(',').map(v => v.trim()).filter(Boolean);
  const box = document.getElementById('ladderResultBox');

  if (selectedMembers.length < 2) {
    alert('사다리에 참가할 멤버를 최소 2명 이상 선택해 주세요.');
    return;
  }

  let finalResults = [...rawResults];
  while (finalResults.length < selectedMembers.length) {
    finalResults.push('통과 🍀');
  }
  if (finalResults.length > selectedMembers.length) {
    finalResults = finalResults.slice(0, selectedMembers.length);
  }

  const shuffledResults = [...finalResults].sort(() => Math.random() - 0.5);
  if (box) box.style.display = 'block';

  const rowsHtml = selectedMembers.map((m, idx) => {
    const resText = shuffledResults[idx];
    const isPenalty = resText.includes('당첨') || resText.includes('청소') || resText.includes('간식');
    const color = isPenalty ? '#ef4444' : 'var(--accent-color)';

    return `
      <div style="display: flex; justify-content: space-between; align-items: center; font-size: 0.85rem; border-bottom: 1px dashed var(--border-color); padding: 5px 0;">
        <span><strong>${m}</strong></span>
        <span>➔</span>
        <span style="color: ${color}; font-weight: 700;">${resText}</span>
      </div>
    `;
  }).join('');

  if (box) {
    box.innerHTML = `
      <h4 style="font-size: 0.95rem; font-weight: 700; margin-bottom: 8px;">🪜 사다리 매칭 결과</h4>
      <div style="display: flex; flex-direction: column; gap: 6px;">
        ${rowsHtml}
      </div>
    `;
  }
}

/* ---------------------------------------------------
   20-3. 🥁 비주얼 탭 메트로놈
--------------------------------------------------- */
let audioCtx = null;
let metroBpm = 120;
let isMetroPlaying = false;
let metroTimerId = null;
let tapTimes = [];

function setMetroBpm(val) {
  metroBpm = parseInt(val, 10);
  const valEl = document.getElementById('metroBpmVal');
  const sliderEl = document.getElementById('metroSlider');
  if (valEl) valEl.innerText = metroBpm;
  if (sliderEl) sliderEl.value = metroBpm;
  if (isMetroPlaying) restartMetronome();
}

function adjustMetroBpm(delta) {
  setMetroBpm(Math.min(Math.max(metroBpm + delta, 40), 220));
}

function toggleMetronome() {
  isMetroPlaying = !isMetroPlaying;
  const btn = document.getElementById('btnToggleMetro');

  if (isMetroPlaying) {
    if (btn) {
      btn.innerText = '⏹️ 정지';
      btn.classList.replace('btn-primary', 'btn-secondary');
    }
    startMetronomeTimer();
  } else {
    if (btn) {
      btn.innerText = '▶️ 시작하기';
      btn.classList.replace('btn-secondary', 'btn-primary');
    }
    stopMetronomeTimer();
  }
}

async function startMetronomeTimer() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }
  const intervalMs = (60 / metroBpm) * 1000;
  metroTimerId = setInterval(triggerMetronomeTick, intervalMs);
  triggerMetronomeTick();
}

function stopMetronomeTimer() {
  if (metroTimerId) {
    clearInterval(metroTimerId);
    metroTimerId = null;
  }
}

function restartMetronome() {
  stopMetronomeTimer();
  startMetronomeTimer();
}

function triggerMetronomeTick() {
  const ring = document.getElementById('metronomePulseRing');
  if (ring) {
    ring.style.transform = 'scale(1.25)';
    ring.style.opacity = '0.9';
    setTimeout(() => {
      ring.style.transform = 'scale(0.95)';
      ring.style.opacity = '0.2';
    }, 100);
  }

  if (audioCtx) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.frequency.setValueAtTime(880, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.05);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.05);
  }
}

function handleTapTempo() {
  const now = Date.now();
  tapTimes.push(now);
  if (tapTimes.length > 4) tapTimes.shift();

  if (tapTimes.length >= 2) {
    const diffs = [];
    for (let i = 1; i < tapTimes.length; i++) {
      diffs.push(tapTimes[i] - tapTimes[i - 1]);
    }
    const avgDiff = diffs.reduce((a, b) => a + b) / diffs.length;
    if (avgDiff > 0) {
      const calcBpm = Math.round(60000 / avgDiff);
      if (calcBpm >= 40 && calcBpm <= 220) setMetroBpm(calcBpm);
    }
  }
}

/* ==========================================================================
   [21] 공통 모달 이벤트 및 탭 이동 헬퍼 (Common Modal & Tab Jump)
   ========================================================================== */

// 모달 배경 클릭 시 닫기
window.addEventListener('click', function (event) {
  if (event.target.classList.contains('modal-overlay')) {
    event.target.style.display = 'none';
  }
});

// 다른 탭으로 바로 이동
function jumpToPortalTab(targetTabId) {
  const tabMapping = {
    'thisweek': 'conti',
    'conti': 'conti',
    'archive': 'archive',
    'notice': 'notice',
    'members': 'members',
    'feedback': 'feedback',
    'playground': 'playground',
    'admin': 'admin',
    'wiki': 'wiki'
  };

  const actualTab = tabMapping[targetTabId] || targetTabId;
  const targetBtn = Array.from(document.querySelectorAll('.tab-btn')).find(b => {
    const fn = b.getAttribute('onclick') || '';
    return fn.includes(`'${actualTab}'`);
  });

  switchTab(actualTab, targetBtn);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ==========================================================================
   [22] 인앱 알림 피드 (In-App Notifications)
   ========================================================================== */
const LAST_READ_NOTI_KEY = 'shift_last_read_noti_id';
let cachedNotifications = [];
let selectedNotiCategory = '콘티';
let selectedNotiAction = '추가';

// 1. 최신 알림 및 빨간 점 체크
async function checkUnreadNotifications() {
  if (!supabaseClient) return;

  try {
    const { data, error } = await supabaseClient
      .from('portal_notifications')
      .select('*')
      .order('id', { ascending: false })
      .limit(10);

    if (error) throw error;
    cachedNotifications = data || [];

    const dotEl = document.getElementById('headerNotiDot');
    if (!dotEl) return;

    if (cachedNotifications.length > 0) {
      const latestId = cachedNotifications[0].id;
      const lastReadId = parseInt(localStorage.getItem(LAST_READ_NOTI_KEY) || '0', 10);
      dotEl.style.display = (latestId > lastReadId) ? 'block' : 'none';
    } else {
      dotEl.style.display = 'none';
    }
  } catch (err) {
    console.warn('알림 확인 실패:', err);
  }
}

// 2. 알림함 모달 열기 & 읽음 처리
async function openNotificationModal() {
  const modal = document.getElementById('notificationModal');
  if (!modal) return;

  // 겹침 방지: 설정 모달이 열려있다면 먼저 닫기
  const settingsModal = document.getElementById('settingsModal') || document.querySelector('.settings-modal');
  if (settingsModal) {
    settingsModal.style.display = 'none';
    settingsModal.classList.remove('show', 'active');
  }

  modal.style.display = 'flex';
  modal.style.zIndex = '1060';
  modal.classList.add('show');

  // 관리자 발송 버튼 노출 여부
  const adminWrap = document.getElementById('adminNotiSendWrap');
  if (adminWrap) {
    adminWrap.style.display = (typeof isAdminAuthenticated === 'function' && isAdminAuthenticated()) ? 'block' : 'none';
  }

  const container = document.getElementById('notificationListContainer');
  if (container && cachedNotifications.length === 0) {
    container.innerHTML = '<div style="text-align: center; padding: 30px; color: var(--sub-text);">알림을 불러오는 중... ⏳</div>';
  }

  await renderNotificationList();

  if (cachedNotifications.length > 0) {
    const latestId = cachedNotifications[0].id;
    localStorage.setItem(LAST_READ_NOTI_KEY, String(latestId));
    const dotEl = document.getElementById('headerNotiDot');
    if (dotEl) dotEl.style.display = 'none';
  }
}

function closeNotificationModal() {
  const modal = document.getElementById('notificationModal');
  if (!modal) return;
  modal.style.display = 'none';
  modal.classList.remove('show');
}

// 3. 알림 목록 렌더링
async function renderNotificationList() {
  const container = document.getElementById('notificationListContainer');
  if (!container) return;

  if (cachedNotifications.length === 0) {
    await checkUnreadNotifications();
  }

  if (cachedNotifications.length === 0) {
    container.innerHTML = '<div style="text-align: center; padding: 30px; color: var(--sub-text);">등록된 알림이 없습니다.</div>';
    return;
  }

  container.innerHTML = cachedNotifications.map((noti, idx) => {
    const isLatest = (idx === 0);
    const dateStr = noti.created_at ? noti.created_at.split('T')[0] : '';
    const isUrgent = (noti.category === '라인업변경요청');

    let badgeColor = '#3b82f6';
    if (isUrgent) badgeColor = '#ef4444';
    else if (noti.category === '콘티') badgeColor = '#10b981';
    else if (noti.category === '결단찬양') badgeColor = '#8b5cf6';

    const cleanMessage = (noti.message || '')
      .split('\n')
      .map(line => line.trim())
      .join('\n')
      .trim();

    return `
      <div class="noti-item-card ${isLatest ? 'latest-noti' : ''}">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
          <div style="display: flex; align-items: center; gap: 6px;">
            <span style="background: ${badgeColor}; color: #fff; font-size: 0.72rem; font-weight: 700; padding: 2px 6px; border-radius: 4px;">
              ${noti.category} ${noti.action_type ? `• ${noti.action_type}` : ''}
            </span>
            <strong style="font-size: 0.92rem; color: var(--text-color);">${noti.title}</strong>
          </div>
          <span style="font-size: 0.72rem; color: var(--sub-text);">${dateStr}</span>
        </div>
        <div style="font-size: 0.85rem; color: var(--text-color); line-height: 1.5; white-space: pre-wrap;">${cleanMessage}</div>
        <div style="font-size: 0.72rem; color: var(--sub-text); text-align: right; margin-top: 4px;">
          작성: ${noti.sender_name || '관리자'}
        </div>
      </div>
    `;
  }).join('');
}

/* ==========================================================================
   [23] [관리자] 알림 생성 모달 및 전송 로직 (Admin Notification Sender)
   ========================================================================== */
function openAdminSendNotiModal() {
  const modal = document.getElementById('adminSendNotiModal');
  if (modal) modal.style.display = 'flex';
  const firstCatBtn = document.querySelector('#adminSendNotiModal .noti-cat-btn');
  selectAdminNotiCategory('콘티', firstCatBtn);
}

function closeAdminSendNotiModal() {
  const modal = document.getElementById('adminSendNotiModal');
  if (modal) modal.style.display = 'none';
}

function selectAdminNotiCategory(cat, btn) {
  selectedNotiCategory = cat;
  document.querySelectorAll('#adminSendNotiModal .noti-cat-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');

  const actionBox = document.getElementById('notiActionTypeBtnGroup');
  if (!actionBox) return;

  if (cat === '공지/업데이트') {
    actionBox.innerHTML = `
      <button type="button" class="member-cat-btn active noti-action-btn" onclick="selectAdminNotiAction('업데이트', this)">📝 업데이트</button>
      <button type="button" class="member-cat-btn noti-action-btn" onclick="selectAdminNotiAction('공지', this)">📢 일반공지</button>
    `;
    selectedNotiAction = '업데이트';
  } else {
    actionBox.innerHTML = `
      <button type="button" class="member-cat-btn active noti-action-btn" onclick="selectAdminNotiAction('추가', this)">➕ 추가</button>
      <button type="button" class="member-cat-btn noti-action-btn" onclick="selectAdminNotiAction('변경', this)">🔄 변경</button>
    `;
    selectedNotiAction = '추가';
  }
}

function selectAdminNotiAction(action, btn) {
  selectedNotiAction = action;
  document.querySelectorAll('#adminSendNotiModal .noti-action-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
}

// 알림 전송 공통 로직 (10개 초과 시 오래된 알림 자동 삭제)
async function sendNotificationAndTrim({ type, category, action_type, title, message, sender_name }) {
  if (!supabaseClient) throw new Error('Supabase 미연결');

  const { error: insErr } = await supabaseClient
    .from('portal_notifications')
    .insert([{ type, category, action_type, title, message, sender_name }]);

  if (insErr) throw insErr;

  try {
    const { data: allItems } = await supabaseClient
      .from('portal_notifications')
      .select('id')
      .order('id', { ascending: false });

    if (allItems && allItems.length > 10) {
      const deleteIds = allItems.slice(10).map(item => item.id);
      await supabaseClient
        .from('portal_notifications')
        .delete()
        .in('id', deleteIds);
    }
  } catch (trimErr) {
    console.warn('알림 정리 실패:', trimErr);
  }
}

async function submitAdminNotification() {
  const customMsg = document.getElementById('adminNotiCustomMsg')?.value.trim();
  const btn = document.getElementById('btnSubmitAdminNoti');

  if (!customMsg) {
    alert('세부 안내 메시지를 입력해 주세요.');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerText = '등록 중...';
  }

  try {
    const title = `[${selectedNotiCategory}] ${selectedNotiAction} 알림`;
    await sendNotificationAndTrim({
      type: 'admin',
      category: selectedNotiCategory,
      action_type: selectedNotiAction,
      title: title,
      message: customMsg,
      sender_name: isSuperAdmin() ? '서버 관리자' : '찬양팀 관리자'
    });

    alert('새 알림이 성공적으로 등록되었습니다!');
    const msgInput = document.getElementById('adminNotiCustomMsg');
    if (msgInput) msgInput.value = '';
    closeAdminSendNotiModal();
    await checkUnreadNotifications();
    await renderNotificationList();
  } catch (err) {
    alert('알림 등록 실패: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerText = '알림 등록';
    }
  }
}

/* ==========================================================================
   [24] [팀원 전용] 라인업 변경 요청 모달 및 등록 (Lineup Change Request)
   ========================================================================== */
function openLineupChangeModal() {
  const thisSunday = getThisSundayDateString();
  const dateInput = document.getElementById('reqTargetDate');
  if (dateInput) dateInput.value = thisSunday;
  const modal = document.getElementById('lineupChangeModal');
  if (modal) modal.style.display = 'flex';
}

function closeLineupChangeModal() {
  const modal = document.getElementById('lineupChangeModal');
  if (modal) modal.style.display = 'none';
}

async function handleLineupChangeRequest(e) {
  e.preventDefault();
  const name = document.getElementById('reqMemberName')?.value.trim();
  const part = document.getElementById('reqCurrentPart')?.value.trim();
  const targetDate = document.getElementById('reqTargetDate')?.value;
  const reason = document.getElementById('reqReason')?.value.trim();
  const btn = document.getElementById('btnSubmitLineupReq');

  if (btn) {
    btn.disabled = true;
    btn.innerText = '요청 등록 중...';
  }

  try {
    const title = `🚨 [라인업 변경 요청] ${name} (${part})`;
    const message = `일시: ${targetDate}\n파트: ${part}\n사유: ${reason}`;

    await sendNotificationAndTrim({
      type: 'request',
      category: '라인업변경요청',
      action_type: '대타요청',
      title: title,
      message: message,
      sender_name: name
    });

    alert('라인업 변경 요청이 포털 알림에 긴급 등록되었습니다.\n동역자들의 확인을 기다려주세요! 🙏');
    closeLineupChangeModal();

    const nameInput = document.getElementById('reqMemberName');
    const partInput = document.getElementById('reqCurrentPart');
    const reasonInput = document.getElementById('reqReason');
    if (nameInput) nameInput.value = '';
    if (partInput) partInput.value = '';
    if (reasonInput) reasonInput.value = '';

    await checkUnreadNotifications();
  } catch (err) {
    alert('요청 등록 실패: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerText = '요청 등록하기';
    }
  }
}

/* ==========================================================================
   [25] SHIFT 기도제목 숲 모듈 (Prayer Forest)
   ========================================================================== */
const MY_PRAYER_KEYS_STORAGE = 'shift_my_prayer_keys';

// 1. 내가 쓴 글 삭제 식별키 관리 (로컬스토리지)
function getMyPrayerKeys() {
  try {
    return JSON.parse(localStorage.getItem(MY_PRAYER_KEYS_STORAGE) || '[]');
  } catch (e) {
    return [];
  }
}

function saveMyPrayerKey(key) {
  const keys = getMyPrayerKeys();
  if (!keys.includes(key)) {
    keys.push(key);
    localStorage.setItem(MY_PRAYER_KEYS_STORAGE, JSON.stringify(keys));
  }
}

// 2. 중보기도 체크 시 실명 강제 & 안내
function handleIntercessoryToggle(isIntercessory) {
  const anonSelect = document.getElementById('prayerIsAnonymous');
  const authorInput = document.getElementById('prayerAuthorName');

  if (isIntercessory) {
    if (anonSelect) {
      anonSelect.value = 'false';
      anonSelect.disabled = true;
    }
    if (authorInput) {
      authorInput.placeholder = '본인 실명 입력';
      authorInput.value = '';
      authorInput.focus();
    }
    alert('🚨 중보기도 요청은 책임감 있는 중보를 위해 [실명]으로만 등록됩니다.');
  } else {
    if (anonSelect) anonSelect.disabled = false;
    if (authorInput) authorInput.placeholder = '이름 입력';
  }
}

function handlePrayerAnonChange(val) {
  const isAnon = (val === 'true');
  const authorInput = document.getElementById('prayerAuthorName');
  if (!authorInput) return;

  if (isAnon) {
    authorInput.value = '익명의 예배자';
  } else {
    authorInput.value = '';
    authorInput.placeholder = '본인 이름 입력';
  }
}

// 3. 기도제목 데이터 로드 및 렌더링 (댓글 조인)
async function loadPrayerForestData() {
  const feedEl = document.getElementById('prayerFeedList');
  if (!feedEl) return;

  try {
    if (!supabaseClient) return;

    const { data: prayers, error: pError } = await supabaseClient
      .from('prayer_forest')
      .select('*')
      .order('is_intercessory', { ascending: false })
      .order('created_at', { ascending: false });

    if (pError) throw pError;

    const { data: comments, error: cError } = await supabaseClient
      .from('prayer_comments')
      .select('*')
      .order('created_at', { ascending: true });

    if (cError) throw cError;

    if (!prayers || prayers.length === 0) {
      feedEl.innerHTML = '<div style="text-align: center; padding: 40px; color: var(--sub-text);">아직 등록된 기도제목이 없습니다. 첫 기도의 씨앗을 심어보세요! 🌱</div>';
      return;
    }

    const myKeys = getMyPrayerKeys();

    feedEl.innerHTML = prayers.map(p => {
      const isMyPost = myKeys.includes(p.delete_key);
      const postComments = (comments || []).filter(c => String(c.prayer_id) === String(p.id));
      const commentCount = postComments.length;

      let prayBadgeHtml = '';
      if (commentCount > 0) {
        prayBadgeHtml = `
          <span style="display: inline-flex; align-items: center; gap: 4px; background: rgba(16, 185, 129, 0.12); color: #059669; font-size: 0.76rem; font-weight: 700; padding: 2px 8px; border-radius: 12px;">
            🙏 함께 기도 중 (${commentCount}) ❤️
          </span>
        `;
      }

      const dateStr = p.created_at ? p.created_at.split('T')[0] : '';
      const deleteBtnHtml = isMyPost
        ? `<button type="button" onclick="deleteMyPrayer(${p.id}, '${p.delete_key || ''}')" style="background: none; border: none; font-size: 0.75rem; color: #ef4444; cursor: pointer; text-decoration: underline;">삭제</button>`
        : '';

      const badgeHtml = p.is_intercessory
        ? '<span style="background: #ef4444; color: #fff; font-size: 0.72rem; font-weight: 800; padding: 2px 7px; border-radius: 4px;">🚨 긴급 중보기도</span>'
        : '<span style="background: #10b981; color: #fff; font-size: 0.72rem; font-weight: 700; padding: 2px 6px; border-radius: 4px;">🌱 기도제목</span>';

      let commentsHtml = '';
      if (postComments.length > 0) {
        commentsHtml = postComments.map(c => {
          const datePart = (c.created_at && c.created_at.includes('T')) ? c.created_at.split('T')[0] : (c.created_at || '');
          return `
            <div class="prayer-comment-item">
              <div style="display: flex; justify-content: space-between; margin-bottom: 2px;">
                <strong style="color: var(--accent-color); font-size: 0.78rem;">${c.author || '익명'}</strong>
                <span style="font-size: 0.68rem; color: var(--sub-text);">${datePart}</span>
              </div>
              <div>${c.comment || ''}</div>
            </div>
          `;
        }).join('');
      }

      const commentBoxDisplay = (commentCount > 0) ? 'display: flex;' : 'display: none;';

      return `
        <div class="prayer-card ${p.is_intercessory ? 'intercessory' : ''}">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
            <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
              ${badgeHtml}
              <strong style="font-size: 0.95rem;">${p.author}</strong>
              <span style="font-size: 0.72rem; color: var(--sub-text);">${dateStr}</span>
              ${prayBadgeHtml}
            </div>
            ${deleteBtnHtml}
          </div>
          <div style="font-size: 0.92rem; line-height: 1.6; color: var(--text-color); white-space: pre-wrap; margin-bottom: 10px;">${p.content}</div>
          <div style="display: flex; justify-content: flex-end;">
            <button type="button" class="btn-action btn-secondary" onclick="toggleCommentBox(${p.id})" style="padding: 4px 10px; font-size: 0.78rem;">
              💬 함께 기도하기 (댓글 ${commentCount})
            </button>
          </div>
          <div id="commentSection-${p.id}" class="prayer-comments-wrap" style="${commentBoxDisplay}">
            <div id="commentList-${p.id}">
              ${commentsHtml}
            </div>
            <div style="display: flex; gap: 6px; margin-top: 10px; flex-wrap: wrap; align-items: center;">
              <div style="display: flex; gap: 4px; flex: 1 1 145px; min-width: 140px; max-width: 220px;">
                <input type="text" id="commentAuthor-${p.id}" placeholder="작성자(랜덤 익명)" style="flex: 1; min-width: 0; padding: 7px 8px; border-radius: 6px; border: 1px solid var(--border-color); background: var(--bg-color); color: var(--text-color); font-size: 0.8rem;">
                <button type="button" onclick="fillRandomNickname('commentAuthor-${p.id}')" title="랜덤 익명" class="btn-action btn-secondary" style="padding: 0 8px; font-size: 0.82rem; flex-shrink: 0; height: 34px; display: inline-flex; align-items: center; justify-content: center;">🎲</button>
              </div>
              <input type="text" id="commentText-${p.id}" placeholder="기도로 함께할게요! 🙏" style="flex: 2 1 180px; min-width: 160px; padding: 7px 10px; border-radius: 6px; border: 1px solid var(--border-color); background: var(--bg-color); color: var(--text-color); font-size: 0.82rem;">
              <button type="button" id="btnCommentSubmit-${p.id}" onclick="submitPrayerComment(${p.id})" class="btn-action btn-primary" style="padding: 7px 12px; font-size: 0.8rem; font-weight: 700; flex-shrink: 0; height: 34px; white-space: nowrap;">기도하기</button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    console.error('기도제목 로드 실패:', err);
    feedEl.innerHTML = '<div style="text-align: center; padding: 30px; color: #ef4444; font-size: 0.85rem;">기도제목을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</div>';
  }
}

// 4. 새 기도제목 제출
async function handlePrayerSubmit(e) {
  e.preventDefault();

  let author = document.getElementById('prayerAuthorName') ? document.getElementById('prayerAuthorName').value.trim() : '';
  const isAnon = document.getElementById('prayerIsAnonymous') ? (document.getElementById('prayerIsAnonymous').value === 'true') : false;
  const isIntercessory = document.getElementById('prayerIsIntercessory') ? document.getElementById('prayerIsIntercessory').checked : false;
  const content = document.getElementById('prayerContent') ? document.getElementById('prayerContent').value.trim() : '';
  const btn = document.getElementById('btnSubmitPrayer');

  if (!content) {
    alert('기도제목 내용을 입력해 주세요.');
    return;
  }

  if (isIntercessory && (isAnon || !author || author === '익명의 예배자')) {
    alert('중보기도 요청은 본인 실명으로만 등록 가능합니다.');
    return;
  }

  if (isAnon && !author) {
    author = (typeof getRandomAnonymousName === 'function')
      ? await getRandomAnonymousName()
      : '은혜충만 예배자';
  }

  if (btn) {
    btn.disabled = true;
    btn.innerText = '등록 중...';
  }

  const deleteKey = 'pk_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);

  try {
    const { error } = await supabaseClient.from('prayer_forest').insert([{
      author: author,
      is_anonymous: isAnon,
      is_intercessory: isIntercessory,
      content: content,
      delete_key: deleteKey
    }]);

    if (error) throw error;

    saveMyPrayerKey(deleteKey);

    if (isIntercessory && typeof sendNotificationAndTrim === 'function') {
      await sendNotificationAndTrim({
        type: 'request',
        category: '중보기도',
        action_type: '긴급요청',
        title: `🚨 [중보기도 요청] ${author} 팀원의 기도제목`,
        message: `SHIFT 찬양팀의 멤버가 중보기도를 요청하였습니다. 확인해주세요.\n\n▶ 내용: "${content.substring(0, 50)}${content.length > 50 ? '...' : ''}"`,
        sender_name: author
      });
    }

    alert('소중한 기도제목이 숲에 등록되었습니다. 함께 기도합니다! 🙏');

    if (document.getElementById('prayerContent')) document.getElementById('prayerContent').value = '';
    if (!isAnon && document.getElementById('prayerAuthorName')) document.getElementById('prayerAuthorName').value = '';
    if (document.getElementById('prayerIsIntercessory')) document.getElementById('prayerIsIntercessory').checked = false;

    handleIntercessoryToggle(false);
    await loadPrayerForestData();
  } catch (err) {
    console.error('기도제목 등록 실패:', err);
    alert('등록 오류: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerText = '🌱 기도제목 올리기';
    }
  }
}

// 5. 댓글창 열기/닫기 토글
function toggleCommentBox(prayerId) {
  const box = document.getElementById('commentSection-' + prayerId);
  if (!box) return;
  box.style.display = (box.style.display === 'none' || getComputedStyle(box).display === 'none') ? 'flex' : 'none';
}

// 6. 기도 응원 댓글 등록
async function submitPrayerComment(prayerId) {
  const authorInput = document.getElementById(`commentAuthor-${prayerId}`);
  const textInput = document.getElementById(`commentText-${prayerId}`);
  const submitBtn = document.getElementById(`btnCommentSubmit-${prayerId}`);

  const author = authorInput?.value.trim() || '동역자';
  const comment = textInput?.value.trim();

  if (!comment) {
    alert('기도와 격려의 메시지를 입력해 주세요.');
    return;
  }

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerText = '등록 중...';
  }

  try {
    const { error } = await supabaseClient.from('prayer_comments').insert([{
      prayer_id: prayerId,
      author,
      comment
    }]);

    if (error) throw error;

    if (textInput) textInput.value = '';
    await loadPrayerForestData();
  } catch (err) {
    alert('댓글 등록 오류: ' + err.message);
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerText = '기도하기';
    }
  }
}

// 7. 본인 기도제목 삭제
async function deleteMyPrayer(prayerId, deleteKey) {
  if (!confirm('작성하신 기도제목을 삭제하시겠습니까? (달린 응원 댓글도 함께 삭제됩니다)')) return;

  try {
    const { error } = await supabaseClient
      .from('prayer_forest')
      .delete()
      .eq('id', prayerId)
      .eq('delete_key', deleteKey);

    if (error) throw error;

    alert('기도제목이 삭제되었습니다.');
    await loadPrayerForestData();
  } catch (err) {
    alert('삭제 실패: ' + err.message);
  }
}

/* ==========================================================================
   [26] 공용 랜덤 닉네임 엔진 (nicknames.json 연동 - 기도제목 숲 댓글 등)
        * 생일 D-Day 및 롤링페이퍼/하트(응원) 모듈 제거 완료
   ========================================================================== */
let cachedNicknameData = null;

const FALLBACK_NICKNAMES = {
  adjectives: ['은혜충만', '칼박을꿈꾸는', '목청터진', '절대음감', '물마시는', '따뜻한'],
  nouns: ['예배자', '싱어', '드러머', '건반러', '찬양팀원', '어린양']
};

async function loadNicknameDictionary() {
  if (cachedNicknameData) return cachedNicknameData;
  try {
    let res = await fetch('nicknames.json');
    if (!res.ok) res = await fetch('./nicknames.json');
    if (!res.ok) throw new Error('로드 실패');
    cachedNicknameData = await res.json();
  } catch (err) {
    console.warn('⚠️ nicknames.json 로드 실패, 기본 단어 풀 사용:', err);
    cachedNicknameData = FALLBACK_NICKNAMES;
  }
  return cachedNicknameData;
}

// 1) 랜덤 닉네임 문자열 반환 함수
async function getRandomAnonymousName() {
  const dict = await loadNicknameDictionary();
  const adjs = (dict.adjectives && dict.adjectives.length > 0) ? dict.adjectives : FALLBACK_NICKNAMES.adjectives;
  const nouns = (dict.nouns && dict.nouns.length > 0) ? dict.nouns : FALLBACK_NICKNAMES.nouns;

  const randomAdj = adjs[Math.floor(Math.random() * adjs.length)];
  const randomNoun = nouns[Math.floor(Math.random() * nouns.length)];

  return `${randomAdj} ${randomNoun}`;
}

// 2) 지정한 인풋창에 즉시 랜덤 닉네임 주입 함수 (버튼 onclick 용)
async function fillRandomNickname(targetInputId) {
  const inputEl = document.getElementById(targetInputId);
  if (!inputEl) return;

  try {
    const generatedName = await getRandomAnonymousName();

    inputEl.value = generatedName;
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    inputEl.dispatchEvent(new Event('change', { bubbles: true }));

    const prevBorder = inputEl.style.borderColor;
    inputEl.style.borderColor = 'var(--accent-color, #3b82f6)';

    setTimeout(() => {
      inputEl.style.borderColor = prevBorder || '';
    }, 300);
  } catch (err) {
    console.error('랜덤 닉네임 생성 실패:', err);
  }
}

/* ==========================================================================
   [27] GitHub 위키 가이드 마크다운 원격 로더 (3대 서브탭 & 자동 박스화)
   ========================================================================== */
const WIKI_SUBTABS = {
  portal: {
    name: '포털 가이드',
    url: 'https://raw.githubusercontent.com/gmltn014/SHIFT_Worship/refs/heads/main/docs/wiki-guide.md',
    isLoaded: false,
    cache: null,
    showQuickJump: true
  },
  rules: {
    name: '사역 운영 룰북',
    url: 'https://raw.githubusercontent.com/gmltn014/SHIFT_Worship/refs/heads/main/docs/guide-rules.md',
    isLoaded: false,
    cache: null,
    showQuickJump: false
  },
  manual: {
    name: '파트별 매뉴얼',
    url: 'https://raw.githubusercontent.com/gmltn014/SHIFT_Worship/refs/heads/main/docs/guide-manual.md',
    isLoaded: false,
    cache: null,
    showQuickJump: false
  }
};

let currentWikiSubTabKey = 'portal';

// h4 제목 기준으로 자동 가이드 박스 포장
function formatWikiGuideBoxes() {
  const container = document.getElementById('wikiMarkdownArea');
  if (!container) return;

  const h4Elements = Array.from(container.querySelectorAll('h4'));
  h4Elements.forEach(h4 => {
    if (h4.parentElement && h4.parentElement.classList.contains('guide-box')) return;

    const box = document.createElement('div');
    box.className = 'guide-box';
    h4.parentNode.insertBefore(box, h4);
    box.appendChild(h4);

    let nextNode = box.nextSibling;
    while (nextNode) {
      const current = nextNode;
      nextNode = nextNode.nextSibling;

      if (current.nodeType === 1 && (['H3', 'H4', 'HR'].includes(current.tagName))) {
        break;
      }
      box.appendChild(current);
    }
  });
}

// 위키 내부 서브탭 전환
function switchWikiSubTab(subTabKey, btnElement) {
  currentWikiSubTabKey = subTabKey;

  const tabButtons = document.querySelectorAll('#tab-wiki [id^="wiki-subtab-"]');
  tabButtons.forEach(btn => {
    btn.className = 'btn-action btn-secondary';
  });
  if (btnElement) {
    btnElement.className = 'btn-action btn-primary';
  }

  const jumpBox = document.getElementById('wikiQuickJumpBox');
  if (jumpBox) {
    jumpBox.style.display = WIKI_SUBTABS[subTabKey].showQuickJump ? 'block' : 'none';
  }

  loadWikiGuideFromGitHub();
}

// GitHub 원격 마크다운 로드 및 파싱
async function loadWikiGuideFromGitHub(forceRefresh = false) {
  const container = document.getElementById('wikiMarkdownArea');
  if (!container) return;

  const currentTab = WIKI_SUBTABS[currentWikiSubTabKey];
  if (!currentTab) return;

  if (currentTab.isLoaded && currentTab.cache && !forceRefresh) {
    container.innerHTML = currentTab.cache;
    formatWikiGuideBoxes();
    return;
  }

  container.innerHTML = `
    <div style="text-align: center; padding: 36px; color: var(--sub-text);">
      📖 [${currentTab.name}] 문서를 불러오는 중입니다...
    </div>
  `;

  try {
    const response = await fetch(currentTab.url + '?t=' + Date.now());
    if (!response.ok) throw new Error(`${currentTab.name} 파일을 찾을 수 없습니다.`);

    const mdContent = await response.text();

    if (typeof marked !== 'undefined') {
      const parsedHtml = marked.parse(mdContent);
      container.innerHTML = parsedHtml;
      formatWikiGuideBoxes();
      currentTab.cache = parsedHtml;
      currentTab.isLoaded = true;
    } else {
      container.innerHTML = '<pre style="white-space: pre-wrap; font-family: inherit;">' + mdContent + '</pre>';
    }
  } catch (err) {
    console.error('위키 가이드 로드 오류:', err);
    container.innerHTML =
      '<div style="text-align: center; padding: 30px; color: var(--sub-text);">' +
      '  <p style="color: #ef4444; font-weight: 700; margin-bottom: 6px;">[' + currentTab.name + '] 문서를 불러오지 못했습니다.</p>' +
      '  <p style="font-size: 0.78rem; color: var(--sub-text); margin-bottom: 12px;">GitHub 경로: <code>' + currentTab.url.split('/').pop() + '</code></p>' +
      '  <button type="button" class="btn-action btn-secondary" onclick="loadWikiGuideFromGitHub(true);" style="font-size: 0.8rem; padding: 4px 10px;">다시 시도 🔄</button>' +
      '</div>';
  }
}

// 위키 현재 서브탭 강제 새로고침
function reloadCurrentWikiSubTab() {
  const currentTab = WIKI_SUBTABS[currentWikiSubTabKey];
  if (currentTab) {
    currentTab.isLoaded = false;
    currentTab.cache = null;
  }
  loadWikiGuideFromGitHub(true);
}

/* ==========================================================================
   [28] 유튜브 트랙 파싱 및 링크 변환 유틸 (SNS 취향표 치환기 제거 완료)
   ========================================================================== */
function parseTracksFromSchedule(item) {
  if (!item || !item.youtube_url) return [];

  const rawYt = item.youtube_url.trim();
  if (/https?|\/|\?|=|&|youtu/i.test(rawYt)) return [];

  const tokens = rawYt.split(/[\n,\s]+/).map(v => v.trim()).filter(Boolean);
  const songLines = (item.song_list || '').split('\n').map(s => s.trim()).filter(Boolean);

  const tracks = [];
  tokens.forEach((vid, idx) => {
    if (/^[a-zA-Z0-9_-]{11}$/.test(vid)) {
      const title = (songLines[idx] || `찬양 ${idx + 1}`).replace(/^\d+[\.\)]\s*/, '');
      tracks.push({ id: vid, title: title });
    }
  });

  if (item.closing_youtube_url && /^[a-zA-Z0-9_-]{11}$/.test(item.closing_youtube_url.trim())) {
    tracks.push({
      id: item.closing_youtube_url.trim(),
      title: item.closing_song ? `[결단] ${item.closing_song}` : '결단 찬양'
    });
  }

  return tracks;
}

// 게시글 텍스트 내 유튜브 URL을 클릭 가능한 제목 링크로 치환
async function formatPostContentWithYoutube(content) {
  if (!content) return '';
  const ytRegex = /(https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)[\w-]+[^\s]*)/gi;

  const matches = content.match(ytRegex);
  if (!matches) return content;

  let formatted = content;
  for (const url of matches) {
    const res = await fetchYoutubeTitle(url);
    const title = res?.title || url;
    const linkHtml = `<a href="${url}" target="_blank" rel="noopener noreferrer" style="color: var(--accent-color, #2563eb); font-weight: 600; text-decoration: underline;">🎧 ${title}</a>`;
    formatted = formatted.replace(url, linkHtml);
  }
  return formatted;
}

// 입력값이 유튜브 링크면 그대로 반환하고, 일반 텍스트면 검색 링크 생성
function getYoutubeLinkOrSearch(rawText) {
  if (!rawText || !rawText.trim()) return '#';
  const trimmed = rawText.trim();
  const isUrl = /^https?:\/\//i.test(trimmed) || /youtu\.?be/i.test(trimmed);

  if (isUrl) return trimmed;
  if (typeof getYoutubeSearchUrl === 'function') return getYoutubeSearchUrl(trimmed);
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(trimmed + ' 찬양')}`;
}

/* ==========================================================================
   [29] 점검 팝업 관리 시스템 (Maintenance Mode)
   ========================================================================== */
const MAINT_CONFIG_KEY = 'shift_maintenance_config';

// 1. 메인 진입 시 점검 팝업 체크
async function checkMaintenanceStatus() {
  let config = null;

  if (typeof supabaseClient !== 'undefined') {
    try {
      const { data } = await supabaseClient
        .from('site_settings')
        .select('*')
        .eq('key', 'maintenance_mode')
        .maybeSingle();

      if (data && data.value) {
        config = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
      }
    } catch (e) {
      console.warn('DB 점검 설정 조회 실패, 로컬 캐시 조회:', e);
    }
  }

  if (!config) {
    try {
      config = JSON.parse(localStorage.getItem(MAINT_CONFIG_KEY) || 'null');
    } catch (e) {}
  }

  if (!config || !config.enabled) {
    const modal = document.getElementById('maintenanceModal');
    if (modal) modal.style.display = 'none';
    return;
  }

  const titleEl = document.getElementById('maintenanceTitle');
  const msgEl = document.getElementById('maintenanceMessage');
  const periodBox = document.getElementById('maintenancePeriodBox');
  const periodText = document.getElementById('maintenancePeriodText');
  const closeBtn = document.getElementById('btnDismissMaintenance');

  if (titleEl) titleEl.innerText = config.title || '시스템 점검 안내';
  if (msgEl) msgEl.innerText = config.message || '시스템 점검이 진행 중입니다.';

  if (config.period && config.period.trim() !== '') {
    if (periodText) periodText.innerText = config.period;
    if (periodBox) periodBox.style.display = 'block';
  } else {
    if (periodBox) periodBox.style.display = 'none';
  }

  if (closeBtn) {
    closeBtn.style.display = (config.allowClose !== false) ? 'block' : 'none';
  }

  const modal = document.getElementById('maintenanceModal');
  if (modal) modal.style.display = 'flex';
}

function closeMaintenancePopup() {
  const modal = document.getElementById('maintenanceModal');
  if (modal) modal.style.display = 'none';
}

// 2. 슈퍼 관리자: 스위치 On/Off UI 토글
function toggleMaintenanceSwitch(isEnabled) {
  const detailBox = document.getElementById('maintenanceDetailInputs');
  const badge = document.getElementById('badgeMaintStatus');

  if (badge) {
    if (isEnabled) {
      badge.innerText = '점검 중 (ON)';
      badge.style.background = '#fef3c7';
      badge.style.color = '#b45309';
      if (detailBox) detailBox.style.display = 'block';
    } else {
      badge.innerText = '비활성 (OFF)';
      badge.style.background = '#e2e8f0';
      badge.style.color = '#475569';
      if (detailBox) detailBox.style.display = 'none';
      saveMaintenanceSettings(false);
    }
  }
}

// 3. 점검 설정 저장 및 해제 함수
async function saveMaintenanceSettings(forceEnabledState = null) {
  const chk = document.getElementById('chkMaintenanceEnabled');
  const isEnabled = forceEnabledState !== null ? forceEnabledState : (chk ? chk.checked : false);

  const config = {
    enabled: isEnabled,
    title: document.getElementById('inputMaintTitle')?.value || '시스템 점검 안내',
    period: document.getElementById('inputMaintPeriod')?.value || '',
    message: document.getElementById('inputMaintMessage')?.value || '',
    allowClose: document.getElementById('chkMaintAllowClose')?.checked ?? true,
    updatedAt: new Date().toISOString()
  };

  localStorage.setItem(MAINT_CONFIG_KEY, JSON.stringify(config));

  if (typeof supabaseClient !== 'undefined') {
    try {
      await supabaseClient
        .from('site_settings')
        .upsert({
          key: 'maintenance_mode',
          value: config,
          updated_at: new Date().toISOString()
        }, { onConflict: 'key' });
    } catch (e) {
      console.warn('DB 저장 실패(로컬 적용):', e);
    }
  }

  const modal = document.getElementById('maintenanceModal');
  if (modal && !isEnabled) {
    modal.style.display = 'none';
  }

  alert(isEnabled ? '✅ 점검 공지가 켜졌습니다.' : '✅ 점검 공지가 해제되었습니다.');
}

// 4. 관리자 화면 열릴 때 최신 점검 상태 불러오기
async function loadMaintenanceAdminState() {
  let config = null;

  if (typeof supabaseClient !== 'undefined') {
    try {
      const { data } = await supabaseClient
        .from('site_settings')
        .select('*')
        .eq('key', 'maintenance_mode')
        .maybeSingle();
      if (data && data.value) {
        config = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
      }
    } catch (e) {}
  }

  if (!config) {
    try {
      config = JSON.parse(localStorage.getItem(MAINT_CONFIG_KEY) || 'null');
    } catch (e) {}
  }

  if (config) {
    const isEnabled = Boolean(config.enabled);
    const chk = document.getElementById('chkMaintenanceEnabled');
    if (chk) chk.checked = isEnabled;

    const titleInput = document.getElementById('inputMaintTitle');
    const periodInput = document.getElementById('inputMaintPeriod');
    const msgInput = document.getElementById('inputMaintMessage');
    const allowCloseChk = document.getElementById('chkMaintAllowClose');
    const detailBox = document.getElementById('maintenanceDetailInputs');
    const badge = document.getElementById('badgeMaintStatus');

    if (titleInput && config.title) titleInput.value = config.title;
    if (periodInput && config.period) periodInput.value = config.period;
    if (msgInput && config.message) msgInput.value = config.message;
    if (allowCloseChk && typeof config.allowClose === 'boolean') allowCloseChk.checked = config.allowClose;

    if (badge) {
      badge.innerText = isEnabled ? '점검 중 (ON)' : '비활성 (OFF)';
      badge.style.background = isEnabled ? '#fef3c7' : '#e2e8f0';
      badge.style.color = isEnabled ? '#b45309' : '#475569';
    }
    if (detailBox) {
      detailBox.style.display = isEnabled ? 'block' : 'none';
    }
  }
}

/* ==========================================================================
   [29-1] 관리자(리더)의 알리는 말 배너 시스템 (site_settings 테이블 공유)
   ========================================================================== */
const LEADER_BANNER_CONFIG_KEY = 'shift_leader_banner_config';

// 1. 메인 화면 진입 시 배너 불러오기 및 표시
async function loadLeaderBanner() {
  const bannerEl = document.getElementById('leaderBanner');
  if (!bannerEl) return;

  let config = null;

  if (typeof supabaseClient !== 'undefined' && supabaseClient) {
    try {
      const { data } = await supabaseClient
        .from('site_settings')
        .select('*')
        .eq('key', 'leader_banner')
        .maybeSingle();

      if (data && data.value) {
        config = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
      }
    } catch (e) {
      console.warn('DB 리더 배너 조회 실패, 로컬 캐시 조회:', e);
    }
  }

  if (!config) {
    try {
      config = JSON.parse(localStorage.getItem(LEADER_BANNER_CONFIG_KEY) || 'null');
    } catch (e) {}
  }

  if (!config || !config.enabled || !config.message || !config.message.trim()) {
    bannerEl.style.display = 'none';
    return;
  }

  const badgeEl = document.getElementById('leaderBannerBadge');
  const dateEl = document.getElementById('leaderBannerDate');
  const textEl = document.getElementById('leaderBannerText');

  if (badgeEl) badgeEl.innerText = config.badge || '📢 알리는 말';
  if (textEl) textEl.innerText = config.message;
  if (dateEl) {
    dateEl.innerText = config.updatedAt ? config.updatedAt.split('T')[0] : '';
  }

  bannerEl.style.display = 'flex';
}

function closeLeaderBanner() {
  const bannerEl = document.getElementById('leaderBanner');
  if (bannerEl) bannerEl.style.display = 'none';
}

// 2. 관리자 탭: 스위치 On/Off 토글
function toggleLeaderBannerSwitch(isEnabled) {
  const detailBox = document.getElementById('leaderBannerDetailInputs');
  const badge = document.getElementById('badgeLeaderBannerStatus');

  if (badge) {
    if (isEnabled) {
      badge.innerText = '노출 중 (ON)';
      badge.style.background = '#dcfce7';
      badge.style.color = '#166534';
      if (detailBox) detailBox.style.display = 'block';
    } else {
      badge.innerText = '비활성 (OFF)';
      badge.style.background = '#e2e8f0';
      badge.style.color = '#475569';
      if (detailBox) detailBox.style.display = 'none';
      saveLeaderBannerSettings(false);
    }
  }
}

// 3. 배너 설정 저장 (Supabase site_settings + 로컬 캐시)
async function saveLeaderBannerSettings(forceEnabledState = null) {
  const chk = document.getElementById('chkLeaderBannerEnabled');
  const isEnabled = forceEnabledState !== null ? forceEnabledState : (chk ? chk.checked : false);

  const badgeVal = document.getElementById('inputLeaderBannerBadge')?.value.trim() || '📢 알리는 말';
  const messageVal = document.getElementById('inputLeaderBannerText')?.value.trim() || '';

  if (isEnabled && !messageVal) {
    alert('배너에 표시할 문구를 입력해 주세요.');
    return;
  }

  const config = {
    enabled: isEnabled,
    badge: badgeVal,
    message: messageVal,
    updatedAt: new Date().toISOString()
  };

  localStorage.setItem(LEADER_BANNER_CONFIG_KEY, JSON.stringify(config));

  if (typeof supabaseClient !== 'undefined' && supabaseClient) {
    try {
      const { error } = await supabaseClient
        .from('site_settings')
        .upsert({
          key: 'leader_banner',
          value: config,
          updated_at: new Date().toISOString()
        }, { onConflict: 'key' });

      if (error) throw error;
    } catch (e) {
      console.warn('DB 배너 저장 실패(로컬 적용):', e);
    }
  }

  await loadLeaderBanner();
  alert(isEnabled ? '✅ 알리는 말 배너가 메인 화면에 적용되었습니다.' : '✅ 알리는 말 배너가 비활성화되었습니다.');
}

// 4. 관리자 탭 열릴 때 최신 배너 설정값 불러오기
async function loadLeaderBannerAdminState() {
  let config = null;

  if (typeof supabaseClient !== 'undefined' && supabaseClient) {
    try {
      const { data } = await supabaseClient
        .from('site_settings')
        .select('*')
        .eq('key', 'leader_banner')
        .maybeSingle();

      if (data && data.value) {
        config = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
      }
    } catch (e) {}
  }

  if (!config) {
    try {
      config = JSON.parse(localStorage.getItem(LEADER_BANNER_CONFIG_KEY) || 'null');
    } catch (e) {}
  }

  if (config) {
    const isEnabled = Boolean(config.enabled);
    const chk = document.getElementById('chkLeaderBannerEnabled');
    if (chk) chk.checked = isEnabled;

    const badgeInput = document.getElementById('inputLeaderBannerBadge');
    const textInput = document.getElementById('inputLeaderBannerText');
    const detailBox = document.getElementById('leaderBannerDetailInputs');
    const badge = document.getElementById('badgeLeaderBannerStatus');

    if (badgeInput && config.badge) badgeInput.value = config.badge;
    if (textInput && config.message) textInput.value = config.message;

    if (badge) {
      badge.innerText = isEnabled ? '노출 중 (ON)' : '비활성 (OFF)';
      badge.style.background = isEnabled ? '#dcfce7' : '#e2e8f0';
      badge.style.color = isEnabled ? '#166534' : '#475569';
    }
    if (detailBox) {
      detailBox.style.display = isEnabled ? 'block' : 'none';
    }
  }
}

/* ==========================================================================
   [30] SHIFT 찬양팀 재정 & 회계 관리 모듈 (Supabase 연동)
   ========================================================================== */
let allFinanceRecords = [];
let isFinanceAdmin = false;
const FINANCE_ADMIN_PIN = '1234';

// 수입/지출 선택에 따른 카테고리 옵션 자동 전환
function toggleFinanceCategoryOptions(type) {
  const categorySelect = document.getElementById('financeCategory');
  if (!categorySelect) return;

  if (type === 'income') {
    categorySelect.innerHTML = `
      <option value="부서지원금">부서지원금</option>
      <option value="찬양팀회비">찬양팀회비</option>
      <option value="자발적후원">자발적후원</option>
      <option value="이월금">이월금</option>
      <option value="기타수입">기타수입</option>
    `;
  } else {
    categorySelect.innerHTML = `
      <option value="간식/식비">간식/식비</option>
      <option value="악기/소모품">악기/소모품</option>
      <option value="악보/문구">악보/문구</option>
      <option value="장비/음향">장비/음향</option>
      <option value="기타">기타 지출</option>
    `;
  }
}

// 재정 데이터 불러오기 및 통계 계산
async function loadFinanceData() {
  const feedListEl = document.getElementById('financeFeedList');
  if (!supabaseClient) {
    if (feedListEl) feedListEl.innerHTML = '<div style="text-align:center; padding:14px; font-size:0.8rem; color:var(--sub-text);">데이터베이스 연결 오류</div>';
    return;
  }

  try {
    const { data, error } = await supabaseClient
      .from('finance_records')
      .select('*')
      .order('date', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) throw error;

    allFinanceRecords = data || [];
    calculateAndRenderFinanceSummary();
    renderFinanceFeedList();
  } catch (err) {
    console.error('재정 데이터 로드 오류:', err);
    if (feedListEl) {
      feedListEl.innerHTML = `<div style="text-align:center; padding:14px; font-size:0.8rem; color:#ef4444;">데이터 로드 실패: ${err.message}</div>`;
    }
  }
}

// 통계 계산 및 화면 표시 (잔액, 총 수입, 총 지출)
function calculateAndRenderFinanceSummary() {
  let totalIncome = 0;
  let totalExpense = 0;

  allFinanceRecords.forEach(record => {
    const amount = Number(record.amount) || 0;
    if (record.type === 'income') totalIncome += amount;
    else if (record.type === 'expense') totalExpense += amount;
  });

  const currentBalance = totalIncome - totalExpense;

  const balanceEl = document.getElementById('financeCurrentBalance');
  if (balanceEl) balanceEl.innerText = `${currentBalance.toLocaleString()} 원`;

  const incomeEl = document.getElementById('financeTotalIncome');
  const expenseEl = document.getElementById('financeTotalExpense');
  if (incomeEl) incomeEl.innerText = `+${totalIncome.toLocaleString()}원`;
  if (expenseEl) expenseEl.innerText = `-${totalExpense.toLocaleString()}원`;
}

// 입출금 피드 렌더링 (마스킹 지원)
function renderFinanceFeedList() {
  const feedListEl = document.getElementById('financeFeedList');
  if (!feedListEl) return;

  if (allFinanceRecords.length === 0) {
    feedListEl.innerHTML = '<div style="text-align:center; padding:18px; font-size:0.8rem; color:var(--sub-text);">등록된 입출금 내역이 없습니다.</div>';
    return;
  }

  const recentList = allFinanceRecords.slice(0, 20);

  const html = recentList.map(record => {
    const isPublic = Boolean(record.is_public);
    const canView = isFinanceAdmin || isPublic;

    if (!canView) {
      return `
        <div style="padding: 10px 12px; border-radius: 8px; background: rgba(0,0,0,0.03); border: 1px dashed var(--border-color); display: flex; align-items: center; justify-content: space-between; font-size: 0.82rem; color: var(--sub-text);">
          <div style="display: flex; align-items: center; gap: 6px;">
            <span>🔒</span>
            <span style="font-style: italic;">공개되지 않은 내역입니다.</span>
          </div>
          <span style="font-size: 0.75rem; opacity: 0.7;">${record.date ? record.date.substring(5) : ''}</span>
        </div>
      `;
    }

    const isIncome = record.type === 'income';
    const sign = isIncome ? '+' : '-';
    const amountColor = isIncome ? '#3b82f6' : '#ef4444';
    const badgeBg = isIncome ? 'rgba(59, 130, 246, 0.1)' : 'rgba(239, 68, 68, 0.1)';
    const badgeText = isIncome ? '수입' : '지출';

    let receiptBtnHtml = '';
    if (record.receipt_url) {
      receiptBtnHtml = `
        <a href="${record.receipt_url}" target="_blank" download="${record.receipt_filename || 'receipt.jpg'}" class="btn-action btn-secondary" style="font-size: 0.72rem; padding: 2px 7px; text-decoration: none; display: inline-flex; align-items: center; gap: 3px;" title="영수증 열람 및 다운로드">
          🧾 영수증
        </a>
      `;
    }

    let adminControlHtml = '';
    if (isFinanceAdmin) {
      adminControlHtml = `
        <div style="display: flex; align-items: center; gap: 8px; border-left: 1px solid var(--border-color); padding-left: 8px; margin-left: 6px;">
          <label style="display: flex; align-items: center; gap: 4px; font-size: 0.72rem; cursor: pointer; color: ${record.is_public ? '#10b981' : 'var(--sub-text)'};" title="체크 시 일반 팀원에게 공개">
            <input type="checkbox" ${record.is_public ? 'checked' : ''} onchange="toggleRecordPublicStatus('${record.id}', this.checked)" style="cursor: pointer; width: 14px; height: 14px; accent-color: #10b981;">
            <span>${record.is_public ? '공개' : '비공개'}</span>
          </label>
          <button type="button" class="btn-action btn-secondary" onclick="openFinanceEditModal('${record.id}')" style="font-size: 0.72rem; padding: 2px 6px;">
            ✏️
          </button>
        </div>
      `;
    }

    return `
      <div style="padding: 10px 12px; border-radius: 8px; background: var(--card-sub-bg); border: 1px solid var(--border-color); display: flex; align-items: center; justify-content: space-between; gap: 8px;">
        <div style="display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1;">
          <span style="font-size: 0.7rem; font-weight: 700; padding: 2px 6px; border-radius: 4px; background: ${badgeBg}; color: ${amountColor}; flex-shrink: 0;">
            ${badgeText}
          </span>
          <div style="min-width: 0; flex: 1;">
            <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
              <span style="font-size: 0.84rem; font-weight: 600; color: var(--text-color);">${record.title}</span>
              ${record.payer ? `<span style="font-size: 0.72rem; color: var(--sub-text);">(${record.payer})</span>` : ''}
            </div>
            <div style="font-size: 0.72rem; color: var(--sub-text); margin-top: 2px;">
              <span>${record.date}</span> • <span>${record.category || '기타'}</span>
            </div>
          </div>
        </div>

        <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
          <strong style="font-size: 0.92rem; color: ${amountColor}; font-weight: 700;">
            ${sign} ${Number(record.amount).toLocaleString()}원
          </strong>
          ${receiptBtnHtml}
          ${adminControlHtml}
        </div>
      </div>
    `;
  }).join('');

  feedListEl.innerHTML = html;
}

/* ==========================================================================
   [31] 재정 & 회계 관리자 인증 / CRUD / 영수증 Storage 업로드
   ========================================================================== */
function openFinanceAdminModal() {
  if (isFinanceAdmin) {
    if (confirm('회계 관리자 모드를 종료하시겠습니까?')) {
      isFinanceAdmin = false;
      applyFinanceAdminState();
    }
    return;
  }
  const modal = document.getElementById('financeAdminModal');
  const pinInput = document.getElementById('financeAdminPinInput');
  if (pinInput) pinInput.value = '';
  if (modal) modal.style.display = 'flex';
}

function closeFinanceAdminModal() {
  const modal = document.getElementById('financeAdminModal');
  if (modal) modal.style.display = 'none';
}

function handleFinanceAdminAuth(e) {
  e.preventDefault();
  const pinInput = document.getElementById('financeAdminPinInput');
  const enteredPin = pinInput?.value || '';

  if (enteredPin === FINANCE_ADMIN_PIN) {
    isFinanceAdmin = true;
    closeFinanceAdminModal();
    applyFinanceAdminState();
    alert('✅ 회계 관리자로 인증되었습니다.');
  } else {
    alert('❌ 비밀번호가 올바르지 않습니다.');
    if (pinInput) pinInput.value = '';
  }
}

function applyFinanceAdminState() {
  const adminBtn = document.getElementById('btnFinanceAdminAuth');
  const createBtn = document.getElementById('btnOpenFinanceRecordModal');
  const adminSummaryRow = document.getElementById('financeAdminSummaryRow');

  if (adminBtn) {
    adminBtn.innerText = isFinanceAdmin ? '🔓 관리자 종료' : '🔒 관리자 인증';
    adminBtn.style.color = isFinanceAdmin ? '#ef4444' : 'var(--text-color)';
  }
  if (createBtn) {
    createBtn.style.display = isFinanceAdmin ? 'inline-flex' : 'none';
  }
  if (adminSummaryRow) {
    adminSummaryRow.style.display = isFinanceAdmin ? 'grid' : 'none';
  }

  renderFinanceFeedList();
}

async function toggleRecordPublicStatus(id, newStatus) {
  if (!isFinanceAdmin) return;
  try {
    const { error } = await supabaseClient
      .from('finance_records')
      .update({ is_public: newStatus })
      .eq('id', id);

    if (error) throw error;

    const item = allFinanceRecords.find(r => r.id === id);
    if (item) item.is_public = newStatus;
    renderFinanceFeedList();
  } catch (err) {
    alert('공개 상태 변경 실패: ' + err.message);
    loadFinanceData();
  }
}

function openFinanceCreateModal() {
  if (!isFinanceAdmin) return;
  const form = document.getElementById('financeRecordForm');
  if (form) form.reset();

  document.getElementById('financeRecordId').value = '';
  document.getElementById('financeRecordModalTitle').innerText = '➕ 재정 내역 등록';
  document.getElementById('financeDate').value = new Date().toISOString().split('T')[0];
  document.getElementById('financeIsPublic').checked = false;
  document.getElementById('financeCurrentReceiptPreview').style.display = 'none';
  document.getElementById('btnDeleteFinanceRecord').style.display = 'none';

  toggleFinanceCategoryOptions('expense');
  document.getElementById('financeRecordModal').style.display = 'flex';
}

function openFinanceEditModal(id) {
  if (!isFinanceAdmin) return;
  const record = allFinanceRecords.find(r => r.id === id);
  if (!record) return;

  document.getElementById('financeRecordId').value = record.id;
  document.getElementById('financeRecordModalTitle').innerText = '✏️ 재정 내역 수정';
  document.getElementById('financeDate').value = record.date;
  document.getElementById('financeTitle').value = record.title;
  document.getElementById('financeAmount').value = record.amount;
  document.getElementById('financePayer').value = record.payer || '';
  document.getElementById('financeIsPublic').checked = Boolean(record.is_public);

  const typeRadios = document.getElementsByName('financeType');
  typeRadios.forEach(radio => {
    radio.checked = (radio.value === record.type);
  });
  toggleFinanceCategoryOptions(record.type);
  document.getElementById('financeCategory').value = record.category || '기타';

  const receiptPreview = document.getElementById('financeCurrentReceiptPreview');
  if (record.receipt_url) {
    receiptPreview.style.display = 'block';
    receiptPreview.innerHTML = `기존 영수증: <a href="${record.receipt_url}" target="_blank" style="color:#3b82f6;">확인하기</a> (새 파일 첨부 시 교체)`;
  } else {
    receiptPreview.style.display = 'none';
  }

  document.getElementById('btnDeleteFinanceRecord').style.display = 'block';
  document.getElementById('financeRecordModal').style.display = 'flex';
}

function closeFinanceRecordModal() {
  const modal = document.getElementById('financeRecordModal');
  if (modal) modal.style.display = 'none';
}

async function handleSaveFinanceRecord(e) {
  e.preventDefault();
  if (!isFinanceAdmin) return;

  const id = document.getElementById('financeRecordId').value;
  const type = document.querySelector('input[name="financeType"]:checked')?.value || 'expense';
  const date = document.getElementById('financeDate').value;
  const category = document.getElementById('financeCategory').value;
  const title = document.getElementById('financeTitle').value.trim();
  const amount = parseInt(document.getElementById('financeAmount').value, 10);
  const payer = document.getElementById('financePayer').value.trim();
  const is_public = document.getElementById('financeIsPublic').checked;
  const receiptFileInput = document.getElementById('financeReceiptFile');

  const submitBtn = document.getElementById('btnSubmitFinanceRecord');
  if (submitBtn) {
    submitBtn.innerText = '저장 중...';
    submitBtn.disabled = true;
  }

  try {
    let receipt_url = null;
    let receipt_filename = null;

    if (id) {
      const existing = allFinanceRecords.find(r => r.id === id);
      if (existing) {
        receipt_url = existing.receipt_url;
        receipt_filename = existing.receipt_filename;
      }
    }

    if (receiptFileInput && receiptFileInput.files && receiptFileInput.files[0]) {
      const file = receiptFileInput.files[0];
      const ext = file.name.split('.').pop();
      const sanitizedName = `${Date.now()}_receipt.${ext}`;
      const filePath = `receipts/${sanitizedName}`;

      const { error: uploadError } = await supabaseClient
        .storage
        .from('receipts')
        .upload(filePath, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabaseClient
        .storage
        .from('receipts')
        .getPublicUrl(filePath);

      receipt_url = publicUrlData.publicUrl;
      receipt_filename = file.name;
    }

    const payload = {
      type, date, category, title, amount,
      payer: payer || null,
      is_public, receipt_url, receipt_filename
    };

    if (id) {
      const { error } = await supabaseClient.from('finance_records').update(payload).eq('id', id);
      if (error) throw error;
      alert('✅ 재정 내역이 수정되었습니다.');
    } else {
      const { error } = await supabaseClient.from('finance_records').insert([payload]);
      if (error) throw error;
      alert('✅ 재정 내역이 등록되었습니다.');
    }

    closeFinanceRecordModal();
    loadFinanceData();
  } catch (err) {
    console.error('재정 내역 저장 실패:', err);
    alert('저장 실패: ' + err.message);
  } finally {
    if (submitBtn) {
      submitBtn.innerText = '저장';
      submitBtn.disabled = false;
    }
  }
}

async function handleDeleteFinanceRecord() {
  if (!isFinanceAdmin) return;
  const id = document.getElementById('financeRecordId').value;
  if (!id) return;

  if (!confirm('이 재정 내역을 삭제하시겠습니까? (삭제된 내역은 복구할 수 없습니다)')) return;

  try {
    const { error } = await supabaseClient.from('finance_records').delete().eq('id', id);
    if (error) throw error;

    alert('🗑️ 재정 내역이 삭제되었습니다.');
    closeFinanceRecordModal();
    loadFinanceData();
  } catch (err) {
    alert('삭제 실패: ' + err.message);
  }
}

/* ==========================================================================
   [32] 특별 예배 아카이브 등록 모달 (Special Schedule Admin)
   ========================================================================== */
function openSpecialScheduleModal() {
  if (typeof isAdmin === 'function' && !isAdmin()) {
    alert('관리자 권한이 필요합니다.');
    return;
  }

  const modal = document.getElementById('modalSpecialSchedule');
  if (!modal) return;

  if (modal.parentElement !== document.body) {
    document.body.appendChild(modal);
  }

  const dateInput = document.getElementById('spcDate');
  if (dateInput && !dateInput.value) {
    dateInput.value = new Date().toISOString().split('T')[0];
  }

  modal.style.display = 'flex';
}

function closeSpecialScheduleModal() {
  const modal = document.getElementById('modalSpecialSchedule');
  if (modal) modal.style.display = 'none';
}

async function handleSaveSpecialSchedule(e) {
  if (e) e.preventDefault();

  const serviceType = document.getElementById('spcServiceType')?.value || '심야예배';
  const date = document.getElementById('spcDate')?.value;
  const worshipTitle = document.getElementById('spcWorshipTitle')?.value.trim();
  const leader = document.getElementById('spcLeader')?.value.trim();
  const vocal = document.getElementById('spcVocal')?.value.trim();
  const keyboard1 = document.getElementById('spcKeyboard1')?.value.trim();
  const keyboard2 = document.getElementById('spcKeyboard2')?.value.trim();
  const drum = document.getElementById('spcDrum')?.value.trim();
  const guitar = document.getElementById('spcGuitar')?.value.trim();
  const bass = document.getElementById('spcBass')?.value.trim();
  const sound = document.getElementById('spcSound')?.value.trim();

  const songList = document.getElementById('spcSongList')?.value.trim();
  const youtubeUrl = document.getElementById('spcYoutubeUrl')?.value.trim();
  const closingSong = document.getElementById('spcClosingSong')?.value.trim();
  const memo = document.getElementById('spcMemo')?.value.trim();

  const btn = document.getElementById('btnSaveSpecialSchedule');
  if (btn) {
    btn.disabled = true;
    btn.innerText = '저장 중...';
  }

  try {
    if (typeof supabaseClient === 'undefined') {
      throw new Error('Supabase 클라이언트가 초기화되지 않았습니다.');
    }

    const payload = {
      service_type: serviceType,
      date: date,
      worship_title: worshipTitle,
      leader: leader,
      vocal: vocal || null,
      keyboard1: keyboard1 || null,
      keyboard2: keyboard2 || null,
      drum: drum || null,
      guitar: guitar || null,
      bass: bass || null,
      sound: sound || null,
      song_list: songList,
      youtube_url: youtubeUrl || null,
      closing_song: closingSong || null,
      memo: memo || null
    };

    const { error } = await supabaseClient.from('schedules').insert([payload]);
    if (error) throw error;

    alert(`🎉 [${serviceType}] ${date} 콘티가 성공적으로 아카이브에 등록되었습니다!`);
    closeSpecialScheduleModal();
    if (e && e.target) e.target.reset();

    if (typeof loadSpecialArchiveData === 'function') {
      await loadSpecialArchiveData();
    }
  } catch (err) {
    console.error('특별 예배 저장 실패:', err);
    alert('저장 실패: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerText = '저장 및 아카이빙';
    }
  }
}

/* ==========================================================================
   [33] 특별 시즌/편의 테마 제어 (Special Theme)
   ========================================================================== */
const SPECIAL_THEME_KEY = 'shift_special_theme';

function applySpecialTheme(themeName) {
  document.body.classList.remove('theme-autumn', 'theme-christmas', 'theme-sepia');

  if (themeName === 'autumn') {
    document.body.classList.add('theme-autumn');
    localStorage.setItem(SPECIAL_THEME_KEY, 'autumn');
  } else if (themeName === 'christmas') {
    document.body.classList.add('theme-christmas');
    localStorage.setItem(SPECIAL_THEME_KEY, 'christmas');
  } else if (themeName === 'sepia') {
    document.body.classList.add('theme-sepia');
    localStorage.setItem(SPECIAL_THEME_KEY, 'sepia');
  } else {
    localStorage.setItem(SPECIAL_THEME_KEY, 'none');
  }

  const selectElem = document.getElementById('settingSpecialThemeSelect');
  if (selectElem) selectElem.value = themeName;
}

/* ==========================================================================
   [34] 아카이브 통합 검색 핸들러 & 페이지 시작 진입점 (App Bootstrap)
   ========================================================================== */
window.handleArchiveSearch = function () {
  const searchInput = document.getElementById('archiveSearchInput');
  const keyword = (searchInput?.value || '').trim().toLowerCase();

  if (!keyword) {
    if (typeof renderArchive === 'function') renderArchive();
    return;
  }

  const rawList = (typeof allScheduleArchive !== 'undefined' && Array.isArray(allScheduleArchive))
    ? allScheduleArchive
    : [];

  const matched = rawList.filter(item => {
    if (!item) return false;
    const combinedText = Object.values(item)
      .filter(v => typeof v === 'string')
      .join(' ')
      .toLowerCase();
    return combinedText.includes(keyword);
  });

  const contiContainer = document.getElementById('archiveContiList');
  const membersContainer = document.getElementById('archiveMembersList');
  const specialContainer = document.getElementById('archiveSpecialList');

  if (membersContainer) membersContainer.style.display = 'none';
  if (specialContainer) specialContainer.style.display = 'none';

  if (contiContainer) {
    contiContainer.style.display = 'flex';
    if (typeof renderContiArchive === 'function') {
      renderContiArchive(matched, keyword);
    }
  }
};

// 페이지 초기 로딩 (단일 진입점으로 통합)
document.addEventListener('DOMContentLoaded', () => {
  const savedTheme = localStorage.getItem(SPECIAL_THEME_KEY) || 'none';
  applySpecialTheme(savedTheme);
  if (typeof initSpecialTheme === 'function') initSpecialTheme();

  if (typeof checkMaintenanceStatus === 'function') checkMaintenanceStatus();
  if (typeof loadMembersData === 'function') loadMembersData();
  if (typeof loadCurrentConti === 'function') loadCurrentConti();
  if (typeof loadNoticeData === 'function') loadNoticeData();
  if (typeof checkUnreadNotifications === 'function') checkUnreadNotifications();
  if (typeof loadFinanceData === 'function') loadFinanceData();
  if (typeof applyFont === 'function') applyFont(localStorage.getItem('shift_font') || 'Pretendard');
  if (typeof loadLeaderBanner === 'function') loadLeaderBanner();
  if (typeof loadLeaderBannerAdminState === 'function') loadLeaderBannerAdminState();
});
