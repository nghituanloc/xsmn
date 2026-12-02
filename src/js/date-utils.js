import { REFRESH_START_MIN, RESULT_FINAL_MIN, DAY_NAMES_VI } from './constants.js';

export { REFRESH_START_MIN, RESULT_FINAL_MIN };

export function vnNow() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
}

export function pad(n) {
  return n < 10 ? `0${n}` : String(n);
}

export function toDMY(d) {
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function toISO(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseISOToDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function isoToDmyDash(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}-${m}-${y}`;
}

/** Chuẩn hóa dd/mm/yyyy hoặc dd-mm-yyyy → dd/mm/yyyy */
export function normalizeDmy(text) {
  const m = String(text || '')
    .trim()
    .match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (!m) return '';
  return `${pad(Number(m[1]))}/${pad(Number(m[2]))}/${m[3]}`;
}

export function dmyDashToSlash(dash) {
  if (!dash) return '';
  const [d, m, y] = String(dash).split('-');
  if (!d || !m || !y) return '';
  return normalizeDmy(`${d}/${m}/${y}`);
}

export function sameDmy(a, b) {
  const na = normalizeDmy(a);
  const nb = normalizeDmy(b);
  return Boolean(na && nb && na === nb);
}

/** ntime (giây hoặc ms) có thuộc ngày VN đang xét không */
export function isNtimeOnDate(ntime, dateObj) {
  if (ntime === undefined || ntime === null || Number.isNaN(Number(ntime))) return false;
  const raw = Number(ntime);
  const ms = raw > 1e12 ? raw : raw * 1000;
  const vn = new Date(new Date(ms).toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  return (
    vn.getFullYear() === dateObj.getFullYear() &&
    vn.getMonth() === dateObj.getMonth() &&
    vn.getDate() === dateObj.getDate()
  );
}

/** Hôm nay chưa có kết quả chính thức (trước 16h40) → không tải getkqxs ngày hôm nay */
export function isTodayBeforeCutoff(dateObj) {
  const now = vnNow();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const selectedStart = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  return selectedStart.getTime() === todayStart.getTime() && currentMinutes < RESULT_FINAL_MIN;
}

export function getTodayStart(now = vnNow()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function getYesterdayStart(now = vnNow()) {
  const d = getTodayStart(now);
  d.setDate(d.getDate() - 1);
  return d;
}

export function minutesUntilFinal(now = vnNow()) {
  const m = now.getHours() * 60 + now.getMinutes();
  const sec = now.getSeconds();
  const ms = now.getMilliseconds();
  const remainMin = RESULT_FINAL_MIN - m;
  if (remainMin < 0) return 0;
  return remainMin * 60 * 1000 - sec * 1000 - ms;
}

export function normalizeBeforeDraw(dateObj) {
  if (isTodayBeforeCutoff(dateObj)) {
    const yesterday = new Date(dateObj);
    yesterday.setDate(yesterday.getDate() - 1);
    return { normalized: yesterday, redirected: true };
  }
  return { normalized: dateObj, redirected: false };
}

export function getDateInput() {
  return document.getElementById('date');
}

/** Tên thứ tiếng Việt (CHỦ NHẬT, THỨ 2, ...) theo Date.getDay() */
export function getDayNameVi(dateObj) {
  return DAY_NAMES_VI[dateObj.getDay()] || '';
}
