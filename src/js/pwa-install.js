import { appState } from './state.js';

const DISMISS_KEY = 'xsmn-install-dismissed-at';
const DISMISS_DAYS = 7;
const INSTALLED_KEY = 'xsmn-app-installed';

export function isStandaloneMode() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    window.navigator.standalone === true
  );
}

function readInstalledFlag() {
  try {
    return localStorage.getItem(INSTALLED_KEY) === '1';
  } catch (_) {
    return false;
  }
}

function writeInstalledFlag(installed) {
  try {
    if (installed) localStorage.setItem(INSTALLED_KEY, '1');
    else localStorage.removeItem(INSTALLED_KEY);
  } catch (err) {
    console.warn('[pwa] Không lưu trạng thái đã cài app', err);
  }
}

/** Đã cài app (standalone / cờ local / relatedApps) */
export function isAppInstalled() {
  return Boolean(appState.appInstalled || isStandaloneMode() || readInstalledFlag());
}

function applyInstalledUiState(installed) {
  appState.appInstalled = Boolean(installed);
  if (installed) writeInstalledFlag(true);
  document.body.classList.toggle('app-installed', Boolean(installed));
  const btn = document.getElementById('btnInstallApp');
  if (btn) {
    btn.hidden = Boolean(installed);
    if (installed) btn.onclick = null;
  }
  if (installed) hideInstallAlert();
}

function isIosLike() {
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

function isMacOs() {
  if (isIosLike()) return false;
  return /Macintosh|Mac OS X/i.test(navigator.userAgent || '');
}

function isSafariBrowser() {
  const ua = navigator.userAgent || '';
  return /Safari/i.test(ua) && !/Chrome|CriOS|FxiOS|EdgiOS|OPiOS|Android/i.test(ua);
}

/** native | ios | macos | manual */
export function getInstallMode() {
  if (appState.deferredInstallPrompt) return 'native';
  if (isIosLike()) return 'ios';
  // macOS (Safari hoặc trình duyệt không có beforeinstallprompt): hướng dẫn ghim
  if (isMacOs()) return 'macos';
  return 'manual';
}

function needsInstallGuide(mode = getInstallMode()) {
  return mode === 'ios' || mode === 'macos';
}

export function shouldShowInstallButton() {
  return !isAppInstalled();
}

async function detectInstalledRelatedApps() {
  if (!navigator.getInstalledRelatedApps) return false;
  try {
    const apps = await navigator.getInstalledRelatedApps();
    return Array.isArray(apps) && apps.length > 0;
  } catch (err) {
    console.warn('[pwa] getInstalledRelatedApps lỗi', err);
    return false;
  }
}

/** @deprecated dùng shouldShowInstallButton */
export function isPwaInstallable() {
  return shouldShowInstallButton();
}

function getGuideContent(mode) {
  if (mode === 'ios') {
    return {
      title: 'Thêm XSMN ra màn hình chính',
      message: 'Cài XSMN ra màn hình chính để mở nhanh như app.',
      buttonLabel: 'Thêm ra màn hình',
      actionLabel: 'Xem hướng dẫn',
      steps: [
        'Mở trang này bằng Safari.',
        'Chạm nút Chia sẻ ở thanh dưới (hoặc trên).',
        'Vuốt danh sách rồi chọn Thêm vào Màn hình chính.',
        'Chạm Thêm để xác nhận.',
      ],
    };
  }

  if (mode === 'macos') {
    return {
      title: 'Thêm XSMN vào Dock',
      message: 'Ghim XSMN vào Dock để mở nhanh như ứng dụng.',
      buttonLabel: 'Thêm vào Dock',
      actionLabel: 'Xem hướng dẫn',
      steps: isSafariBrowser()
        ? [
            'Mở trang này bằng Safari trên Mac.',
            'Vào menu Tệp (File).',
            'Chọn Thêm vào Dock (Add to Dock).',
            'Hoặc dùng nút Chia sẻ rồi chọn Thêm vào Dock.',
          ]
        : [
            'Trên Mac, nên mở bằng Safari để thêm vào Dock.',
            'Vào menu Tệp (File).',
            'Chọn Thêm vào Dock (Add to Dock).',
            'Hoặc dùng Chrome/Edge rồi bấm Cài ứng dụng nếu trình duyệt hỗ trợ.',
          ],
    };
  }

  // native / các nền tảng cài trực tiếp: không dùng hướng dẫn từng bước
  return {
    title: 'Cài XSMN thành ứng dụng',
    message: 'Cài XSMN thành app để xem kết quả nhanh hơn, dùng như ứng dụng.',
    buttonLabel: 'Cài ứng dụng',
    actionLabel: 'Cài ngay',
    steps: [],
  };
}

function wasAlertDismissedRecently() {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!ts) return false;
    return Date.now() - ts < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch (err) {
    console.warn('[pwa] Không đọc được trạng thái ẩn thông báo', err);
    return false;
  }
}

function markAlertDismissed() {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch (err) {
    console.warn('[pwa] Không lưu trạng thái ẩn thông báo', err);
  }
}

function clearAlertDismissed() {
  try {
    localStorage.removeItem(DISMISS_KEY);
  } catch (_) {
    /* ignore */
  }
}

function ensureInstallAlert() {
  let dialog = document.getElementById('installAlertDialog');
  if (dialog) return dialog;

  dialog = document.createElement('div');
  dialog.id = 'installAlertDialog';
  dialog.className = 'install-alert';
  dialog.hidden = true;
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'installAlertTitle');
  dialog.setAttribute('aria-describedby', 'installAlertMessage');
  dialog.innerHTML = `
    <div class="install-alert-backdrop" data-alert-dismiss="1"></div>
    <div class="install-alert-panel">
      <h2 id="installAlertTitle" class="install-alert-title"></h2>
      <p id="installAlertMessage" class="install-alert-message"></p>
      <ol id="installAlertSteps" class="install-alert-steps" hidden></ol>
      <div class="install-alert-actions">
        <button type="button" id="installAlertAction" class="install-alert-action">Cài ngay</button>
        <button type="button" id="installAlertDismiss" class="install-alert-dismiss">Để sau</button>
      </div>
    </div>
  `;
  document.body.appendChild(dialog);

  dialog.addEventListener('click', (e) => {
    const t = e.target;
    if (!t) return;
    if (t.id === 'installAlertDismiss' || t.getAttribute('data-alert-dismiss') === '1') {
      dismissInstallAlert();
      return;
    }
    if (t.id === 'installAlertAction') {
      handleInstallAlertAction();
    }
  });

  return dialog;
}

function setAlertContent({ title, message, actionLabel, steps = [], showSteps = false }) {
  const dialog = ensureInstallAlert();
  const titleEl = dialog.querySelector('#installAlertTitle');
  const messageEl = dialog.querySelector('#installAlertMessage');
  const stepsEl = dialog.querySelector('#installAlertSteps');
  const actionEl = dialog.querySelector('#installAlertAction');

  if (titleEl) titleEl.textContent = title;
  if (messageEl) {
    messageEl.textContent = message;
    messageEl.hidden = showSteps && steps.length > 0;
  }
  if (actionEl) actionEl.textContent = actionLabel;
  if (stepsEl) {
    if (showSteps && steps.length) {
      stepsEl.innerHTML = steps.map((s) => `<li>${s}</li>`).join('');
      stepsEl.hidden = false;
    } else {
      stepsEl.innerHTML = '';
      stepsEl.hidden = true;
    }
  }
  return dialog;
}

export function showInstallAlert(force = false) {
  if (isAppInstalled()) {
    hideInstallAlert();
    return;
  }
  if (!force && wasAlertDismissedRecently()) return;

  const mode = getInstallMode();
  // Chỉ tự hiện alert khi là iOS/macOS (hướng dẫn) hoặc đã có hộp thoại cài native
  if (!needsInstallGuide(mode) && mode !== 'native') {
    console.log('[pwa] Bỏ qua alert tự động: chờ beforeinstallprompt', { mode });
    return;
  }

  const content = getGuideContent(mode);
  const dialog = setAlertContent({
    title: content.title,
    message: content.message,
    actionLabel: content.actionLabel,
    steps: content.steps,
    showSteps: false,
  });
  dialog.dataset.mode = mode;
  dialog.dataset.view = 'prompt';
  dialog.hidden = false;
  document.body.classList.add('install-alert-open');
  dialog.querySelector('#installAlertAction')?.focus();
  console.log('[pwa] Hiện thông báo dạng alert', { mode });
}

export function hideInstallAlert() {
  const dialog = document.getElementById('installAlertDialog');
  if (dialog) dialog.hidden = true;
  document.body.classList.remove('install-alert-open');
}

export function dismissInstallAlert() {
  markAlertDismissed();
  hideInstallAlert();
  console.log('[pwa] Người dùng đóng thông báo cài app');
}

/** Hiện bước hướng dẫn: chỉ dùng cho iOS / macOS */
export function showInstallGuide(mode = getInstallMode()) {
  if (!needsInstallGuide(mode)) {
    console.log('[pwa] Không hiện hướng dẫn trên nền tảng này', { mode });
    return;
  }
  const content = getGuideContent(mode);
  const dialog = setAlertContent({
    title: content.title,
    message: content.message,
    actionLabel: 'Đã hiểu',
    steps: content.steps,
    showSteps: true,
  });
  dialog.dataset.mode = mode;
  dialog.dataset.view = 'guide';
  dialog.hidden = false;
  document.body.classList.add('install-alert-open');
  dialog.querySelector('#installAlertAction')?.focus();
  console.log('[pwa] Hiện hướng dẫn trong alert', { mode });
}

export function hideInstallGuide() {
  hideInstallAlert();
}

async function handleInstallAlertAction() {
  const dialog = document.getElementById('installAlertDialog');
  const view = dialog?.dataset.view || 'prompt';
  const mode = dialog?.dataset.mode || getInstallMode();

  if (view === 'guide') {
    dismissInstallAlert();
    return;
  }

  // Android / Windows / Chrome: cài trực tiếp
  if (mode === 'native' || appState.deferredInstallPrompt) {
    hideInstallAlert();
    await runNativeInstall();
    return;
  }

  // Chỉ iOS / macOS mới sang màn hướng dẫn
  if (needsInstallGuide(mode)) {
    showInstallGuide(mode);
    return;
  }

  hideInstallAlert();
  console.warn('[pwa] Chưa có hộp thoại cài app của trình duyệt');
}

async function runNativeInstall() {
  const prompt = appState.deferredInstallPrompt;
  if (!prompt) {
    console.warn('[pwa] deferredInstallPrompt chưa sẵn sàng, không hiện hướng dẫn thủ công');
    try {
      const { showMessageBanner } = await import('./navigation.js');
      showMessageBanner('Trình duyệt chưa sẵn sàng cài. Thử lại sau hoặc dùng Chrome/Edge.');
    } catch (_) {
      /* ignore */
    }
    return;
  }
  try {
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    console.log('[pwa] Người dùng chọn cài app', { outcome });
    if (outcome === 'accepted') {
      appState.deferredInstallPrompt = null;
      markAlertDismissed();
      // Ẩn ngay; appinstalled sẽ xác nhận lại
      applyInstalledUiState(true);
      return;
    }
    refreshInstallUi();
  } catch (err) {
    console.error('[pwa] Không mở được hộp thoại cài app', err);
    try {
      const { showMessageBanner } = await import('./navigation.js');
      showMessageBanner('Không mở được hộp thoại cài. Thử lại hoặc dùng Chrome/Edge.');
    } catch (_) {
      /* ignore */
    }
  }
}

export function getInstallButtonLabel() {
  return getGuideContent(getInstallMode()).buttonLabel;
}

export function refreshInstallUi() {
  if (isAppInstalled()) {
    applyInstalledUiState(true);
    console.log('[pwa] Ẩn nút cài app vì đã cài');
    return;
  }

  document.body.classList.remove('app-installed');
  const btn = document.getElementById('btnInstallApp');
  if (!btn) return;

  btn.hidden = false;
  btn.textContent = getInstallButtonLabel();
  btn.setAttribute('aria-label', getInstallButtonLabel());
  btn.onclick = () => promptPwaInstall();
}

export async function promptPwaInstall() {
  if (isAppInstalled()) {
    applyInstalledUiState(true);
    return;
  }

  const mode = getInstallMode();

  // iOS / macOS: chỉ hiện hướng dẫn ghim
  if (needsInstallGuide(mode)) {
    showInstallGuide(mode);
    return;
  }

  // Android / Windows / Linux / Chrome: cài trực tiếp, không hiện hướng dẫn
  if (appState.deferredInstallPrompt) {
    await runNativeInstall();
    return;
  }

  console.warn('[pwa] Bấm Cài ứng dụng nhưng chưa có beforeinstallprompt');
  try {
    const { showMessageBanner } = await import('./navigation.js');
    showMessageBanner('Trình duyệt chưa sẵn sàng cài. Thử lại sau hoặc dùng Chrome/Edge.');
  } catch (_) {
    /* ignore */
  }
}

export function setupPwaInstallPrompt() {
  // Đã mở như app hoặc đã có cờ cài trước đó
  if (isAppInstalled()) {
    applyInstalledUiState(true);
    console.log('[pwa] Đã cài app, ẩn nút/thông báo cài');
    return;
  }

  refreshInstallUi();

  // Bổ sung kiểm tra related apps (Chrome/Edge)
  detectInstalledRelatedApps().then((installed) => {
    if (installed) {
      applyInstalledUiState(true);
      console.log('[pwa] Phát hiện app đã cài qua getInstalledRelatedApps');
    }
  });

  // Theo dõi khi chuyển sang chế độ standalone
  try {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onDisplayModeChange = () => {
      if (isStandaloneMode()) applyInstalledUiState(true);
    };
    if (mq.addEventListener) mq.addEventListener('change', onDisplayModeChange);
    else if (mq.addListener) mq.addListener(onDisplayModeChange);
  } catch (err) {
    console.warn('[pwa] Không theo dõi display-mode', err);
  }

  // Hiện alert giữa màn hình sau khi trang ổn định (chỉ khi chưa cài)
  setTimeout(() => {
    if (!isAppInstalled()) showInstallAlert(false);
  }, 1000);

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    if (isAppInstalled()) return;
    appState.deferredInstallPrompt = e;
    clearAlertDismissed();
    console.log('[pwa] Có thể cài app bằng hộp thoại hệ thống');
    refreshInstallUi();
    showInstallAlert(true);
  });

  window.addEventListener('appinstalled', () => {
    appState.deferredInstallPrompt = null;
    markAlertDismissed();
    applyInstalledUiState(true);
    console.log('[pwa] App đã được cài, ẩn nút Cài ứng dụng');
  });
}
