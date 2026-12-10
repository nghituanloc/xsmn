import { REFRESH_START_MIN, RESULT_FINAL_MIN } from './constants.js';
import { appState } from './state.js';
import {
  vnNow,
  toISO,
  toDMY,
  isTodayBeforeCutoff,
  parseISOToDate,
  getDateInput,
  getDayNameVi,
  getTodayStart,
  getYesterdayStart,
  minutesUntilFinal,
} from './date-utils.js';
import { fetchDayData } from './api.js';
import {
  buildDayContent,
  renderPanel,
  getDayKeyForDate,
  renderLoadStatus,
  renderLoadMoreStatus,
} from './render.js';
import { clearRealtimeAnimationsInContainer } from './animations.js';
import { updateUI } from './navigation.js';

function getPanelsEl() {
  return document.getElementById('panels');
}

function removePanelsStatus() {
  const panels = getPanelsEl();
  if (!panels) return;
  panels.querySelectorAll('[data-load-status]').forEach((el) => el.remove());
}

function removeLoadMoreStatus() {
  const panels = getPanelsEl();
  if (!panels) return;
  panels.querySelectorAll('[data-load-more-status]').forEach((el) => el.remove());
}

function showPanelsLoading() {
  const panels = getPanelsEl();
  if (!panels) return;
  panels.innerHTML = renderLoadStatus({
    kind: 'loading',
    title: 'Đang tải...',
    detail: 'Đang lấy kết quả xổ số, vui lòng chờ.',
  });
}

function showPanelsError(err) {
  const panels = getPanelsEl();
  if (!panels) return;
  console.error('[day-loader] Không tải được kết quả', err);
  panels.innerHTML = renderLoadStatus({
    kind: 'error',
    title: 'Không tải được kết quả',
    detail: 'Mạng yếu hoặc nguồn dữ liệu gặp sự cố. Vui lòng thử lại.',
  });
  const btn = panels.querySelector('[data-action="retry-load"]');
  btn?.addEventListener('click', () => {
    void retryCurrentLoad();
  });
}

function showLoadMoreLoading() {
  const panels = getPanelsEl();
  if (!panels) return;
  removeLoadMoreStatus();
  panels.insertAdjacentHTML(
    'beforeend',
    renderLoadMoreStatus({
      kind: 'loading',
      title: 'Đang tải thêm...',
    })
  );
}

function showLoadMoreError(targetDate, err) {
  const panels = getPanelsEl();
  if (!panels) return;
  console.error('[day-loader] Không tải thêm được ngày', { targetDate, err });
  removeLoadMoreStatus();
  panels.insertAdjacentHTML(
    'beforeend',
    renderLoadMoreStatus({
      kind: 'error',
      title: 'Không tải thêm được',
      detail: 'Kiểm tra mạng rồi thử lại.',
    })
  );
  const btn = panels.querySelector('[data-action="retry-load-more"]');
  btn?.addEventListener('click', () => {
    removeLoadMoreStatus();
    appState.nextDate = new Date(targetDate);
    void loadMoreIfNeeded();
  });
}

async function retryCurrentLoad() {
  try {
    await resetAndLoad(appState.baseDate);
    await manageAutoRefresh();
  } catch (err) {
    console.error('[day-loader] Thử lại tải kết quả thất bại', err);
    showPanelsError(err);
  }
}

export async function appendDay(dateObj, forRealtime = false, options = {}) {
  if (isTodayBeforeCutoff(dateObj) && !forRealtime) {
    const yesterday = new Date(dateObj);
    yesterday.setDate(yesterday.getDate() - 1);
    return appendDay(yesterday, forRealtime, options);
  }

  const iso = toISO(dateObj);
  if (appState.loadedDates.has(iso) && !forRealtime) return;

  const panels = getPanelsEl();
  if (!panels) {
    console.error('[day-loader] appendDay: thiếu #panels');
    throw new Error('Thiếu #panels');
  }
  const dayKey = getDayKeyForDate(dateObj);

  if (forRealtime) {
    if (!appState.loadedDates.has(iso)) {
      removePanelsStatus();
      const dayName = getDayNameVi(dateObj);
      const shownDate = toDMY(dateObj);
      const contentHtml = buildDayContent([], true, dayKey);
      const panelHtml = renderPanel({ iso, dayName, shownDate, contentHtml });
      panels.insertAdjacentHTML('afterbegin', panelHtml);
      appState.loadedDates.add(iso);
    }
    return;
  }

  let data;
  try {
    data = await fetchDayData(dateObj);
  } catch (err) {
    console.error('[day-loader] appendDay fetchDayData lỗi', { iso, err });
    throw err;
  }

  // Tải lần đầu: không có số đúng ngày → coi như lỗi nguồn/mạng để hiện Thử lại
  if (options.failIfEmpty && data.expectedCount > 0 && data.matchedCount === 0) {
    const emptyErr = new Error('Không lấy được kết quả đúng ngày');
    console.error('[day-loader] appendDay không có dữ liệu khớp ngày', {
      iso,
      expectedCount: data.expectedCount,
      matchedCount: data.matchedCount,
    });
    throw emptyErr;
  }

  // Chỉ render số đã khớp đúng ngày; không có thì hiện khung đài theo lịch (trống)
  const contentHtml = buildDayContent(
    data.matchedCount > 0 ? data.results : [],
    data.matchedCount === 0,
    data.dayKey
  );
  const panelHtml = renderPanel({
    iso: data.iso,
    dayName: data.dayName,
    shownDate: data.shownDate,
    contentHtml,
  });
  removePanelsStatus();
  removeLoadMoreStatus();
  panels.insertAdjacentHTML('beforeend', panelHtml);
  appState.loadedDates.add(iso);
}

export async function reloadDay(dateObj) {
  const iso = toISO(dateObj);
  const panel = document.querySelector(`.panel[data-iso="${iso}"]`);
  if (!panel) {
    await appendDay(dateObj);
    return;
  }
  const data = await fetchDayData(dateObj);
  const caption = panel.querySelector('.caption');
  if (caption) caption.textContent = `${data.dayName} - ${data.shownDate}`;

  // Không ghi đè bằng dữ liệu sai ngày / tuần trước
  if (data.matchedCount === 0) {
    console.warn('[day-loader] reloadDay: chưa có kết quả đúng ngày, giữ nguyên UI', {
      iso,
      matchedCount: data.matchedCount,
      expectedCount: data.expectedCount,
    });
    return;
  }

  clearRealtimeAnimationsInContainer(panel);
  const body = panel.querySelector('.panel-body');
  if (body) {
    body.innerHTML = buildDayContent(data.results, false, data.dayKey);
  }
}

export async function resetAndLoad(dateObj) {
  const panels = getPanelsEl();
  if (!panels) {
    console.error('[day-loader] resetAndLoad: thiếu #panels');
    throw new Error('Thiếu #panels');
  }

  appState.loadedDates = new Set();
  appState.realtimeHasLiveData = false;
  const normalized = new Date(dateObj);
  appState.baseDate = normalized;
  updateUI(appState.baseDate);

  showPanelsLoading();

  try {
    // Luôn tải dữ liệu thật của ngày đang xem (thường là hôm trước trước 16h40)
    await appendDay(appState.baseDate, false, { failIfEmpty: true });
    appState.nextDate = new Date(appState.baseDate);
    appState.nextDate.setDate(appState.nextDate.getDate() - 1);
  } catch (err) {
    console.error('[day-loader] resetAndLoad thất bại', { date: toISO(appState.baseDate), err });
    appState.nextDate = null;
    showPanelsError(err);
    throw err;
  }
}

function clearFinalSwitchTimer() {
  if (appState.finalSwitchTimer) {
    clearTimeout(appState.finalSwitchTimer);
    appState.finalSwitchTimer = null;
  }
}

/** Sau 16h40: chuyển sang kết quả chính thức ngày hôm nay (chỉ khi đúng ngày) */
export async function switchToTodayFinal() {
  clearFinalSwitchTimer();
  if (appState.realtimeTimer) {
    clearTimeout(appState.realtimeTimer);
    appState.realtimeTimer = null;
  }
  if (appState.refreshTimer) {
    clearInterval(appState.refreshTimer);
    appState.refreshTimer = null;
  }

  const today = getTodayStart();
  const todayIso = toISO(today);
  appState.baseDate = new Date(today);
  appState.realtimeHasLiveData = false;
  updateUI(appState.baseDate);

  const data = await fetchDayData(today);
  const panels = getPanelsEl();
  let panel = document.querySelector(`.panel[data-iso="${todayIso}"]`);

  if (!data.hasCompleteResults) {
    console.warn('[day-loader] Kết quả hôm nay chưa đúng ngày trên nguồn, giữ chờ và thử lại', {
      iso: todayIso,
      matchedCount: data.matchedCount,
      expectedCount: data.expectedCount,
    });

    // Có panel live/trống thì cập nhật caption; chưa có thì tạo khung đúng ngày (không nhét số tuần trước)
    if (!panel && panels) {
      removePanelsStatus();
      const contentHtml = buildDayContent([], true, data.dayKey);
      const panelHtml = renderPanel({
        iso: data.iso,
        dayName: data.dayName,
        shownDate: data.shownDate,
        contentHtml,
      });
      panels.insertAdjacentHTML('afterbegin', panelHtml);
      appState.loadedDates.add(todayIso);
      panel = document.querySelector(`.panel[data-iso="${todayIso}"]`);
    } else if (panel) {
      const caption = panel.querySelector('.caption');
      if (caption) caption.textContent = `${data.dayName} - ${data.shownDate}`;
    }

    appState.nextDate = getYesterdayStart();
    appState.refreshTimer = setInterval(() => {
      switchToTodayFinal().catch((err) => {
        console.error('[day-loader] retry switchToTodayFinal failed', err);
      });
    }, 60000);
    return;
  }

  removePanelsStatus();
  if (panel) {
    clearRealtimeAnimationsInContainer(panel);
    const caption = panel.querySelector('.caption');
    if (caption) caption.textContent = `${data.dayName} - ${data.shownDate}`;
    const body = panel.querySelector('.panel-body');
    if (body) {
      body.innerHTML = buildDayContent(data.results, false, data.dayKey);
    }
  } else if (panels) {
    const contentHtml = buildDayContent(data.results, false, data.dayKey);
    const panelHtml = renderPanel({
      iso: data.iso,
      dayName: data.dayName,
      shownDate: data.shownDate,
      contentHtml,
    });
    panels.insertAdjacentHTML('afterbegin', panelHtml);
    appState.loadedDates.add(todayIso);
  }

  appState.nextDate = getYesterdayStart();
  appState.refreshTimer = setInterval(() => reloadDay(appState.baseDate), 60000);
}

function scheduleSwitchToTodayFinal() {
  clearFinalSwitchTimer();
  const ms = minutesUntilFinal();
  if (ms <= 0) {
    switchToTodayFinal();
    return;
  }
  console.log('[day-loader] Hẹn chuyển kết quả hôm nay sau', Math.round(ms / 1000), 'giây');
  appState.finalSwitchTimer = setTimeout(() => {
    switchToTodayFinal().catch((err) => {
      console.error('[day-loader] switchToTodayFinal failed', err);
    });
  }, ms);
}

function isViewingTodayOrYesterday(viewingStart, todayStart) {
  const yesterdayStart = getYesterdayStart();
  return (
    viewingStart.getTime() === todayStart.getTime() ||
    viewingStart.getTime() === yesterdayStart.getTime()
  );
}

/** Gần cuối danh sách kết quả (#panels), không phụ thuộc khối SEO phía dưới */
function isNearEndOfResultPanels() {
  const panels = getPanelsEl();
  if (!panels) return false;
  const panelsOnly = panels.querySelectorAll('.panel');
  const lastPanel = panelsOnly[panelsOnly.length - 1];
  if (!lastPanel) return true;
  const rect = lastPanel.getBoundingClientRect();
  // Còn cách đáy panel cuối dưới ~1 màn hình → tải thêm trước khi chạm SEO
  return rect.bottom < window.innerHeight + 480;
}

export async function loadMoreIfNeeded() {
  if (appState.isLoadingMore || !appState.nextDate) return;
  if (!isNearEndOfResultPanels()) return;
  if (getPanelsEl()?.querySelector('[data-load-status="error"]')) return;

  appState.isLoadingMore = true;
  const targetDate = new Date(appState.nextDate);
  appState.nextDate.setDate(appState.nextDate.getDate() - 1);
  showLoadMoreLoading();
  try {
    await appendDay(targetDate);
    removeLoadMoreStatus();
  } catch (err) {
    console.error('[day-loader] loadMoreIfNeeded failed', { targetDate, err });
    appState.nextDate = new Date(targetDate);
    showLoadMoreError(targetDate, err);
    appState.isLoadingMore = false;
    return;
  } finally {
    appState.isLoadingMore = false;
  }

  // Tiếp tục nếu vẫn gần cuối (tránh kẹt vì khối SEO làm trang cao)
  if (appState.nextDate && isNearEndOfResultPanels()) {
    void Promise.resolve().then(() => loadMoreIfNeeded());
  }
}

export async function manageAutoRefresh() {
  if (appState.refreshTimer) clearInterval(appState.refreshTimer);
  if (appState.realtimeTimer) clearTimeout(appState.realtimeTimer);
  clearFinalSwitchTimer();

  const n = vnNow();
  const m = n.getHours() * 60 + n.getMinutes();
  const viewingDate = parseISOToDate(getDateInput().value);
  const todayStart = getTodayStart(n);
  const viewingStart = new Date(
    viewingDate.getFullYear(),
    viewingDate.getMonth(),
    viewingDate.getDate()
  );

  if (
    isViewingTodayOrYesterday(viewingStart, todayStart) &&
    m >= REFRESH_START_MIN &&
    m < RESULT_FINAL_MIN
  ) {
    // Giữ kết quả hôm trước trên UI; chỉ chuyển sang hôm nay khi API live có dữ liệu
    scheduleSwitchToTodayFinal();
    const { startRealtimeUpdates } = await import('./realtime.js');
    await startRealtimeUpdates();
    return;
  }

  if (isViewingTodayOrYesterday(viewingStart, todayStart) && m >= RESULT_FINAL_MIN) {
    if (viewingStart.getTime() !== todayStart.getTime() || !appState.loadedDates.has(toISO(todayStart))) {
      await switchToTodayFinal();
    } else {
      appState.refreshTimer = setInterval(() => reloadDay(appState.baseDate), 60000);
    }
  }
}
