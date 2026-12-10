import { DAY_MAP, JS_DAY_KEY } from './constants.js';
import { toISO, isoToDmyDash, toDMY, parseISOToDate, getDayNameVi, dmyDashToSlash, sameDmy } from './date-utils.js';

function prettify(s) {
  return s ? s.split('-').map((x) => x.trim()).join('<br>') : '';
}

function pickText(box, sel) {
  const el = box.querySelector(sel);
  return (el?.textContent || '').replace(/\s+/g, ' ').trim();
}

function emptyProvinceResult(provinceName, dateSlash) {
  return {
    province: provinceName,
    date: dateSlash,
    g8: '',
    g7: '',
    g6: '',
    g5: '',
    g4: '',
    g3: '',
    g2: '',
    g1: '',
    db: '',
    matched: false,
  };
}

function parseBoxMeta(box) {
  const title = (box.querySelector('.title')?.textContent || '').trim();
  const m = title.match(/KQXS\s+(.+?)\s+(\d{2}\/\d{2}\/\d{4})/i);
  return {
    title,
    province: m ? m[1].trim() : '',
    date: m ? m[2] : '',
  };
}

function loadJQuery() {
  return new Promise((resolve) => {
    if (window.jQuery && window.$) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://code.jquery.com/jquery-3.7.1.min.js';
    script.crossOrigin = 'anonymous';
    script.onload = () => resolve(true);
    script.onerror = () => {
      console.error('[api] Không thể tải jQuery');
      resolve(false);
    };
    document.head.appendChild(script);
  });
}

const PROVINCE_LOAD_TIMEOUT_MS = 15000;

export function loadProvince(slug, dmyDash, expectedName = '') {
  return new Promise(async (resolve) => {
    let settled = false;
    let timeoutId = null;
    let scriptEl = null;

    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (timeoutId != null) clearTimeout(timeoutId);
      resolve(value);
    };

    const isJqueryReady = await loadJQuery();
    if (!isJqueryReady) {
      finish(null);
      return;
    }

    const expectedSlash = dmyDashToSlash(dmyDash);
    const scratch = document.getElementById('scratch');
    if (!scratch) {
      console.error('[api] loadProvince: thiếu #scratch', { slug, dmyDash });
      finish(null);
      return;
    }
    scratch.id = 'box_kqxs_minhngoc';
    // Xóa HTML cũ để tránh dính box tuần trước còn sót
    scratch.innerHTML = '';

    const restoreScratchId = () => {
      const holder = document.getElementById('box_kqxs_minhngoc');
      if (holder) holder.id = 'scratch';
    };

    timeoutId = setTimeout(() => {
      restoreScratchId();
      if (scriptEl?.parentNode) scriptEl.parentNode.removeChild(scriptEl);
      console.error('[api] loadProvince timeout', { slug, dmyDash, ms: PROVINCE_LOAD_TIMEOUT_MS });
      finish(null);
    }, PROVINCE_LOAD_TIMEOUT_MS);

    scriptEl = document.createElement('script');
    scriptEl.src = dmyDash
      ? `https://www.minhngoc.com.vn/getkqxs/${slug}/${dmyDash}.js`
      : `https://www.minhngoc.com.vn/getkqxs/${slug}.js`;
    scriptEl.onerror = () => {
      restoreScratchId();
      console.error('[api] loadProvince failed', { slug, dmyDash });
      finish(null);
    };
    scriptEl.onload = () => {
      if (scriptEl.parentNode) scriptEl.parentNode.removeChild(scriptEl);
      restoreScratchId();

      const boxes = scratch.querySelectorAll('.box_kqxs_mini');
      if (!boxes.length) {
        console.error('[api] loadProvince: no .box_kqxs_mini after script', { slug, dmyDash });
        finish(null);
        return;
      }

      // Chỉ lấy box đúng ngày yêu cầu, không lấy box tuần trước
      let box = null;
      let meta = null;
      for (const candidate of boxes) {
        const parsed = parseBoxMeta(candidate);
        if (expectedSlash && sameDmy(parsed.date, expectedSlash)) {
          box = candidate;
          meta = parsed;
          break;
        }
      }

      if (!box) {
        const foundDates = Array.from(boxes).map((b) => parseBoxMeta(b).date).filter(Boolean);
        console.error('[api] Bỏ kết quả sai ngày (có thể là tuần trước)', {
          slug,
          expected: expectedSlash,
          foundDates,
        });
        finish(null);
        return;
      }

      finish({
        province: expectedName || meta.province || slug,
        date: meta.date,
        g8: prettify(pickText(box, '.giai8')),
        g7: prettify(pickText(box, '.giai7')),
        g6: prettify(pickText(box, '.giai6')),
        g5: prettify(pickText(box, '.giai5')),
        g4: prettify(pickText(box, '.giai4')),
        g3: prettify(pickText(box, '.giai3')),
        g2: prettify(pickText(box, '.giai2')),
        g1: prettify(pickText(box, '.giai1')),
        db: prettify(pickText(box, '.giaidb')),
        matched: true,
      });
    };
    document.body.appendChild(scriptEl);
  });
}

export async function fetchDayData(dateObj) {
  const iso = toISO(dateObj);
  const dash = isoToDmyDash(iso);
  const expectedSlash = dmyDashToSlash(dash);
  const dayKey = JS_DAY_KEY[dateObj.getDay()];
  const list = DAY_MAP[dayKey] || [];
  const scratch = document.getElementById('scratch');
  if (!scratch) {
    console.error('[api] fetchDayData: thiếu #scratch', { iso });
    throw new Error('Thiếu #scratch');
  }
  scratch.innerHTML = '';
  const results = [];
  let matchedCount = 0;

  for (const p of list) {
    const data = await loadProvince(p.s, dash, p.n);
    if (data && data.matched && sameDmy(data.date, expectedSlash)) {
      results.push(data);
      matchedCount += 1;
    } else {
      // Giữ đúng tên đài theo lịch ngày, không nhét số của ngày khác
      results.push(emptyProvinceResult(p.n, expectedSlash));
    }
  }

  if (list.length && matchedCount === 0) {
    console.warn('[api] Chưa có kết quả đúng ngày', { iso, expectedSlash, provinces: list.map((p) => p.s) });
  }

  const dayName = getDayNameVi(dateObj);
  const shownDate = (iso && toDMY(parseISOToDate(iso))) || '';
  return {
    iso,
    dayName,
    shownDate,
    results,
    dayKey,
    matchedCount,
    expectedCount: list.length,
    hasCompleteResults: matchedCount === list.length && list.length > 0,
  };
}
