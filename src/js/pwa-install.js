import { appState } from './state.js';

const DISMISS_KEY = 'xsmn-install-dismissed-at';
const DISMISS_DAYS = 7;

export function isStandaloneMode() {
  return (
    appState.appInstalled ||
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    window.navigator.standalone === true
  );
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
  if (isMacOs() && isSafariBrowser()) return 'macos';
  return 'manual';
}

export function shouldShowInstallButton() {
  return !isStandaloneMode();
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
      steps: [
        'Mở trang này bằng Safari trên Mac.',
        'Vào menu Tệp (File).',
        'Chọn Thêm vào Dock (Add to Dock).',
        'Hoặc dùng nút Chia sẻ rồi chọn Thêm vào Dock.',
      ],
    };
  }

  if (mode === 'native') {
    return {
      title: 'Cài XSMN thành ứng dụng',
      message: 'Cài XSMN thành app để xem kết quả nhanh hơn, dùng như ứng dụng.',
      buttonLabel: 'Cài ứng dụng',
      actionLabel: 'Cài ngay',
      steps: [],
    };
  }

  return {
    title: 'Cài XSMN thành ứng dụng',
    message: 'Cài XSMN thành app hoặc ghim ra màn hình để mở nhanh hơn.',
    buttonLabel: 'Cài ứng dụng',
    actionLabel: 'Xem hướng dẫn',
    steps: [
      'Mở menu trình duyệt (thường là ba chấm góc trên).',
      'Chọn Cài ứng dụng / Install app hoặc Cài XSMN.',
      'Xác nhận để thêm lối tắt ra màn hình hoặc thanh ứng dụng.',
      'Nếu không thấy mục Cài, thử Chrome hoặc Edge bản mới.',
    ],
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
  if (isStandaloneMode()) {
    hideInstallAlert();
    return;
  }
  if (!force && wasAlertDismissedRecently()) return;

  const mode = getInstallMode();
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

/** Hiện bước hướng dẫn trong cùng hộp thoại alert (iOS/macOS/manual) */
export function showInstallGuide(mode = getInstallMode()) {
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

  if (mode === 'native' && appState.deferredInstallPrompt) {
    hideInstallAlert();
    await runNativeInstall();
    return;
  }

  // iOS / macOS / manual: chuyển sang các bước hướng dẫn trong alert
  showInstallGuide(mode);
}

async function runNativeInstall() {
  const prompt = appState.deferredInstallPrompt;
  if (!prompt) {
    showInstallGuide('manual');
    return;
  }
  try {
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    console.log('[pwa] Người dùng chọn cài app', { outcome });
    if (outcome === 'accepted') {
      appState.deferredInstallPrompt = null;
      markAlertDismissed();
      hideInstallAlert();
    }
    refreshInstallUi();
  } catch (err) {
    console.error('[pwa] Không mở được hộp thoại cài app', err);
    showInstallGuide('manual');
  }
}

export function getInstallButtonLabel() {
  return getGuideContent(getInstallMode()).buttonLabel;
}

export function refreshInstallUi() {
  const btn = document.getElementById('btnInstallApp');
  if (btn) {
    if (shouldShowInstallButton()) {
      btn.hidden = false;
      btn.textContent = getInstallButtonLabel();
      btn.setAttribute('aria-label', getInstallButtonLabel());
      btn.onclick = () => promptPwaInstall();
    } else {
      btn.hidden = true;
      btn.onclick = null;
    }
  }

  if (isStandaloneMode()) {
    hideInstallAlert();
  }
}

export async function promptPwaInstall() {
  // Nút trên trang: mở lại alert (bỏ qua cooldown)
  if (appState.deferredInstallPrompt) {
    showInstallAlert(true);
    return;
  }
  showInstallAlert(true);
}

export function setupPwaInstallPrompt() {
  if (isStandaloneMode()) {
    appState.appInstalled = true;
    hideInstallAlert();
    const btn = document.getElementById('btnInstallApp');
    if (btn) btn.hidden = true;
    console.log('[pwa] Đang chạy ở chế độ app, ẩn thông báo cài');
    return;
  }

  refreshInstallUi();

  // Hiện alert giữa màn hình sau khi trang ổn định
  setTimeout(() => {
    if (!isStandaloneMode()) showInstallAlert(false);
  }, 1000);

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    appState.deferredInstallPrompt = e;
    clearAlertDismissed();
    console.log('[pwa] Có thể cài app bằng hộp thoại hệ thống');
    refreshInstallUi();
    showInstallAlert(true);
  });

  window.addEventListener('appinstalled', () => {
    appState.appInstalled = true;
    appState.deferredInstallPrompt = null;
    hideInstallAlert();
    markAlertDismissed();
    console.log('[pwa] App đã được cài');
    refreshInstallUi();
  });
}
