import { DAY_MAP, JS_DAY_KEY, PRIZES, REALTIME_API_URL, RESULT_FINAL_MIN } from './constants.js';
import { appState } from './state.js';
import {
  toISO,
  toDMY,
  vnNow,
  getTodayStart,
  getDateInput,
  getDayNameVi,
  isNtimeOnDate,
} from './date-utils.js';
import { ensureRealtimeLayout, getRealtimeCell } from './render.js';
import { appendDay, switchToTodayFinal } from './day-loader.js';
import { clearRealtimeAnimationsInContainer } from './animations.js';

export { clearRealtimeAnimationsInContainer };

function syncTodayChrome(today) {
  const iso = toISO(today);
  const input = getDateInput();
  if (input) input.value = iso;
  document.title = `XSMN ${toDMY(today)} (${getDayNameVi(today)}) | KQXS Miền Nam`;
}

/** Live payload phải thuộc hôm nay và đúng số đài theo lịch */
function isLiveDataForToday(data) {
  const today = getTodayStart();
  const dayKey = JS_DAY_KEY[today.getDay()];
  const expectedList = DAY_MAP[dayKey] || [];
  const provinceIds = data.tinh
    ? data.tinh.split(',').map((x) => x.trim()).filter(Boolean)
    : [];

  if (!isNtimeOnDate(data.ntime, today)) {
    console.error('[realtime] ntime không thuộc hôm nay, bỏ dữ liệu cũ', {
      ntime: data.ntime,
      today: toISO(today),
    });
    return false;
  }

  if (!expectedList.length || provinceIds.length !== expectedList.length) {
    console.error('[realtime] Số đài live không khớp lịch hôm nay', {
      expected: expectedList.length,
      got: provinceIds.length,
      tinh: data.tinh,
      dayKey,
    });
    return false;
  }

  return true;
}

function formatRealtimeValue(value) {
  if (value === undefined || value === null) return '';
  if (Array.isArray(value)) return value.map((v) => formatRealtimeValue(v)).join('<br>');
  if (typeof value === 'number') return String(value);
  let s = String(value).trim();
  s = s.split(/\s*-\s*/).join('<br>');
  return s;
}

function stopRealtimeAnimationForCell(cell) {
  const state = appState.realtimeAnimatingCells.get(cell);
  if (!state) return;
  clearInterval(state.timerId);
  appState.realtimeAnimatingCells.delete(cell);
}

function cleanupDetachedRealtimeAnimations() {
  for (const [cell, state] of appState.realtimeAnimatingCells.entries()) {
    if (!document.body.contains(cell)) {
      clearInterval(state.timerId);
      appState.realtimeAnimatingCells.delete(cell);
    }
  }
}

function animatePlusTemplate(template) {
  return template.replace(/\+/g, () => String(Math.floor(Math.random() * 10)));
}

function applyRealtimeValueToCell(cell, rawValue) {
  const valueTemplate = formatRealtimeValue(rawValue);
  if (valueTemplate === '') {
    stopRealtimeAnimationForCell(cell);
    return valueTemplate;
  }

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (valueTemplate.includes('+') && !reducedMotion) {
    const state = appState.realtimeAnimatingCells.get(cell);
    if (!state || state.template !== valueTemplate) {
      stopRealtimeAnimationForCell(cell);
      const render = () => {
        cell.innerHTML = animatePlusTemplate(valueTemplate);
      };
      render();
      const timerId = setInterval(render, 90);
      appState.realtimeAnimatingCells.set(cell, { timerId, template: valueTemplate });
    }
    return valueTemplate;
  }

  stopRealtimeAnimationForCell(cell);
  cell.innerHTML = valueTemplate;
  return valueTemplate;
}

function isPastFinalTime() {
  const n = vnNow();
  return n.getHours() * 60 + n.getMinutes() >= RESULT_FINAL_MIN;
}

/** Khi API live có dữ liệu: chuyển UI sang ngày hôm nay (giữ panel hôm trước bên dưới) */
async function ensureTodayLivePanel() {
  const today = getTodayStart();
  const todayIso = toISO(today);
  const wasShowingToday = toISO(appState.baseDate) === todayIso;

  appState.baseDate = new Date(today);
  if (!wasShowingToday) {
    syncTodayChrome(appState.baseDate);
  }

  if (!appState.loadedDates.has(todayIso)) {
    await appendDay(today, true);
  }

  return document.querySelector(`.panel[data-iso="${todayIso}"]`);
}

export function updateRealtimeResults(data) {
  if (!data || !data.kq) return;
  cleanupDetachedRealtimeAnimations();

  const apply = async () => {
    const panel = await ensureTodayLivePanel();
    if (!panel) {
      setTimeout(() => updateRealtimeResults(data), 300);
      return;
    }

    appState.realtimeHasLiveData = true;

    const dayKey = JS_DAY_KEY[appState.baseDate.getDay()];
    const fallbackProvinceList = DAY_MAP[dayKey] || [];
    const provinceIds = data.tinh ? data.tinh.split(',').map((x) => x.trim()).filter(Boolean) : [];
    // Luôn map theo thứ tự lịch ngày (không dùng id-1 để tránh lệch đài)
    const provinceNames = fallbackProvinceList.map((p) => p.n);
    if (provinceNames.length === 0) return;

    const cardsRoot = ensureRealtimeLayout(panel, provinceNames);
    if (!cardsRoot) return;

    provinceNames.forEach((_, arrayPos) => {
      const provinceKey = provinceIds[arrayPos] || String(arrayPos + 1);
      const provinceData =
        data.kq && (data.kq[provinceKey] || data.kq[arrayPos] || data.kq[arrayPos + 1]);
      if (!provinceData) return;

      PRIZES.forEach((prize) => {
        const cell = getRealtimeCell(panel, arrayPos, prize.api);
        if (!cell) return;
        const value = applyRealtimeValueToCell(cell, provinceData[prize.api]);
        if (value === '') return;
        if (prize.cls) {
          cell.className = `prize-value ${prize.cls}`;
        } else {
          cell.className = 'prize-value';
        }
      });
    });
  };

  apply().catch((err) => {
    console.error('[realtime] updateRealtimeResults error', err);
  });
}

export async function startRealtimeUpdates() {
  appState.realtimeCounter = 0;
  // Không tạo khung hôm nay trước; giữ kết quả hôm trước đến khi live có dữ liệu
  setTimeout(() => loadRealtimeData(), 300);
}

function scheduleRealtimeRetry(delayMs) {
  if (appState.realtimeTimer) clearTimeout(appState.realtimeTimer);
  appState.realtimeTimer = setTimeout(loadRealtimeData, delayMs);
}

async function handleRealtimeUnavailable(reason) {
  console.warn('[realtime] API trực tiếp chưa có dữ liệu', { reason });

  if (isPastFinalTime()) {
    if (appState.realtimeTimer) clearTimeout(appState.realtimeTimer);
    appState.realtimeTimer = null;
    await switchToTodayFinal();
    return;
  }

  // Trước 16h40: giữ kết quả hôm trước, tiếp tục thử lại
  scheduleRealtimeRetry(5000);
}

export async function loadRealtimeData() {
  if (appState.realtimeTimer) clearTimeout(appState.realtimeTimer);

  if (isPastFinalTime()) {
    await switchToTodayFinal();
    return;
  }

  appState.realtimeCounter += 1;
  const url = `${REALTIME_API_URL}?_=${Date.now()}_${appState.realtimeCounter}`;

  try {
    if (!window.kqxs || typeof window.kqxs !== 'object') {
      window.kqxs = {};
    }
    delete window.kqxs.mn;

    const script = document.createElement('script');
    script.async = true;
    script.src = url;
    script.onerror = () => {
      if (script.parentNode) document.body.removeChild(script);
      console.error('[realtime] script load failed', { url });
      handleRealtimeUnavailable('script_error');
    };
    script.onload = () => {
      let retryCount = 0;
      const maxRetries = 10;
      const checkData = () => {
        if (script.parentNode) document.body.removeChild(script);

        if (window.kqxs && window.kqxs.mn) {
          const data = window.kqxs.mn;

          if (data.run === 0 || !data.kq) {
            handleRealtimeUnavailable(data.run === 0 ? 'run_0' : 'no_kq');
            return;
          }

          if (!isLiveDataForToday(data)) {
            handleRealtimeUnavailable('stale_or_wrong_day');
            return;
          }

          updateRealtimeResults(data);
          const delay = data.delay || 3000;
          scheduleRealtimeRetry(delay);
        } else if (retryCount < maxRetries) {
          retryCount += 1;
          setTimeout(checkData, 100);
        } else {
          console.warn('[realtime] no data after retries', { url });
          handleRealtimeUnavailable('empty_payload');
        }
      };

      setTimeout(checkData, 100);
    };
    document.body.appendChild(script);
  } catch (e) {
    console.error('[realtime] loadRealtimeData error', e);
    handleRealtimeUnavailable('exception');
  }
}
