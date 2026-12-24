(function (TT) {
  'use strict';

  var BACKUP_KEY = 'ttown_backup_v1';
  var BACKUP_DEBOUNCE_MS = 350;
  var REMINDER_PREF_KEY = 'ttown.reminders.enabled';
  var EXACT_PROMPTED_KEY = 'ttown.exact_alarm.prompted';
  var CLASS_SIG_KEY = 'ttown.notif_sig.class';
  var ITEM_SIG_KEY = 'ttown.notif_sig.item';
  var REMINDER_CHANNEL_ID = 'ttown_class_reminder';
  var ITEM_CHANNEL_ID = 'ttown_item_reminder';
  var CLASS_ID_MIN = 1000;
  var CLASS_ID_MAX = 9999;
  var ITEM_ID_MIN = 20000;
  var ITEM_ID_MAX = 29999;
  var IMMEDIATE_ID_BASE = 30000;
  var DAY_MS = 24 * 60 * 60 * 1000;
  var HAPTIC_THROTTLE_MS = 30;
  var REMINDER_DEBOUNCE_MS = 250;

  var lastHapticAt = 0;
  var lastStatusBarDark = null;
  var splashHidden = false;

  var lastBackedUpJson = null;
  var pendingBackupJson = null;
  var backupTimerId = null;

  var lifecycleListeners = [];
  var nativeLifecycleBound = false;
  var lastLifecycleActive = null;

  var createdChannels = Object.create(null);
  var reminderQueue = Promise.resolve();
  var reminderDebouncers = {
    class: { timerId: null, waiters: [], latestState: null, forcePrompt: false, force: false },
    item: { timerId: null, waiters: [], latestState: null, forcePrompt: false, force: false }
  };

  function getCapacitor() {
    return typeof window !== 'undefined' && window.Capacitor ? window.Capacitor : null;
  }

  function isNative() {
    var cap = getCapacitor();
    return Boolean(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  }

  function getPlugins() {
    var cap = getCapacitor();
    return (cap && cap.Plugins) || {};
  }

  // ==================== 触感微震动反馈 ====================
  function haptic(kind) {
    if (!isNative()) return;
    var Haptics = getPlugins().Haptics;
    if (!Haptics) return;
    var now = Date.now();
    if (now - lastHapticAt < HAPTIC_THROTTLE_MS) return;
    lastHapticAt = now;
    try {
      if (kind === 'success' || kind === 'warning' || kind === 'error') {
        var map = { success: 'SUCCESS', warning: 'WARNING', error: 'ERROR' };
        if (typeof Haptics.notification === 'function') {
          var pNotif = Haptics.notification({ type: map[kind] });
          if (pNotif && typeof pNotif.catch === 'function') pNotif.catch(function () {});
        }
      } else {
        // Android 上 Haptics.selectionChanged() 未调 selectionStart() 会 100% no-op，统一映射为 LIGHT impact
        var style = kind === 'medium' ? 'MEDIUM' : 'LIGHT';
        if (typeof Haptics.impact === 'function') {
          var pImpact = Haptics.impact({ style: style });
          if (pImpact && typeof pImpact.catch === 'function') pImpact.catch(function () {});
        }
      }
    } catch (err) {
      // 忽略不支持触感的机型
    }
  }

  // ==================== 系统状态栏明暗适配 & 启动屏 ====================
  function syncStatusBar(isDark) {
    if (!isNative()) return;
    var nextDark = Boolean(isDark);
    if (lastStatusBarDark === nextDark) return;
    var StatusBar = getPlugins().StatusBar;
    if (!StatusBar) return;
    lastStatusBarDark = nextDark;
    try {
      if (typeof StatusBar.setStyle === 'function') {
        // Capacitor StatusBar: LIGHT = 浅色背景配深色文字图标；DARK = 深色背景配浅色文字图标
        var pStyle = StatusBar.setStyle({ style: nextDark ? 'DARK' : 'LIGHT' });
        if (pStyle && typeof pStyle.catch === 'function') pStyle.catch(function () {});
      }
      if (typeof StatusBar.setBackgroundColor === 'function') {
        var pBg = StatusBar.setBackgroundColor({ color: nextDark ? '#161d2e' : '#fdf6e3' });
        if (pBg && typeof pBg.catch === 'function') pBg.catch(function () {});
      }
    } catch (err) {
      // 忽略异常
    }
  }

  function hideSplash() {
    if (splashHidden || !isNative()) return;
    splashHidden = true;
    try {
      var SplashScreen = getPlugins().SplashScreen;
      if (SplashScreen && typeof SplashScreen.hide === 'function') {
        var p = SplashScreen.hide();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      }
    } catch (err) {
      // 忽略异常
    }
  }

  // ==================== 剪贴板复制 ====================
  function copyText(text) {
    var str = String(text || '');
    var Clipboard = isNative() ? getPlugins().Clipboard : null;
    if (Clipboard && typeof Clipboard.write === 'function') {
      return Clipboard.write({ string: str });
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(str);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = str;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error('copy_failed'));
      } catch (err) {
        reject(err);
      }
    });
  }

  // ==================== 海报保存至系统相册 & 系统分享 ====================
  function sanitizeFileName(name, fallback) {
    var clean = String(name || '').replace(/[\\/:*?"<>|\s]+/g, '').slice(0, 24);
    return clean || fallback || 'timetable-town';
  }

  function resolvePosterNames(nicknameOrFilename) {
    var raw = String(nicknameOrFilename || '').trim();
    if (/\.png$/i.test(raw)) {
      var base = sanitizeFileName(raw.replace(/\.png$/i, ''), '课表小镇');
      return {
        safeNick: base,
        galleryFilename: base + '.png',
        downloadFilename: base + '.png',
        cacheFilename: 'ttown-poster-' + Date.now().toString(36) + '.png'
      };
    }
    var safeNick = sanitizeFileName(raw, '我的');
    return {
      safeNick: safeNick,
      galleryFilename: '课表小镇-' + safeNick + '-' + Date.now().toString(36) + '.png',
      downloadFilename: '课表小镇-' + safeNick + '.png',
      cacheFilename: 'ttown-poster-' + Date.now().toString(36) + '.png'
    };
  }

  function canvasToPngBlob(canvas) {
    if (TT.share && typeof TT.share.canvasToBlob === 'function') {
      return TT.share.canvasToBlob(canvas);
    }
    return new Promise(function (resolve, reject) {
      if (canvas && typeof canvas.toBlob === 'function') {
        canvas.toBlob(function (blob) {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('blob_failed'));
          }
        }, 'image/png');
        return;
      }
      reject(new Error('toBlob_unsupported'));
    });
  }

  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        resolve(String(reader.result || ''));
      };
      reader.onerror = function () {
        reject(reader.error || new Error('filereader_failed'));
      };
      reader.readAsDataURL(blob);
    });
  }

  function dataUrlToBlob(dataUrl) {
    var str = String(dataUrl || '');
    var commaIdx = str.indexOf(',');
    var header = commaIdx >= 0 ? str.slice(0, commaIdx) : '';
    var b64 = commaIdx >= 0 ? str.slice(commaIdx + 1) : str;
    var mimeMatch = header.match(/data:([^;]+)/i);
    var mime = (mimeMatch && mimeMatch[1]) || 'image/png';
    var binary = atob(b64);
    var len = binary.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }

  function resolvePosterDataUrl(canvasOrDataUrl) {
    if (typeof canvasOrDataUrl === 'string') {
      return Promise.resolve(canvasOrDataUrl);
    }
    if (canvasOrDataUrl && typeof canvasOrDataUrl.toBlob === 'function') {
      return canvasToPngBlob(canvasOrDataUrl).then(blobToDataUrl);
    }
    if (canvasOrDataUrl && typeof canvasOrDataUrl.toDataURL === 'function') {
      return Promise.resolve(canvasOrDataUrl.toDataURL('image/png'));
    }
    return Promise.reject(new Error('invalid_poster_source'));
  }

  function resolvePosterBlob(canvasOrDataUrl) {
    if (typeof canvasOrDataUrl === 'string') {
      try {
        return Promise.resolve(dataUrlToBlob(canvasOrDataUrl));
      } catch (err) {
        return Promise.reject(err);
      }
    }
    return canvasToPngBlob(canvasOrDataUrl);
  }

  function triggerBlobDownload(blob, downloadName) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.download = downloadName;
      link.href = url;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);
      resolve({ ok: true, mode: 'download', path: downloadName });
    });
  }

  function savePosterToGallery(canvasOrDataUrl, filename) {
    if (!canvasOrDataUrl) return Promise.reject(new Error('no_canvas'));
    var names = resolvePosterNames(filename);

    if (isNative()) {
      var MediaStore = getPlugins().MediaStore;
      if (MediaStore && typeof MediaStore.saveImageToGallery === 'function') {
        return resolvePosterDataUrl(canvasOrDataUrl).then(function (dataUrl) {
          return MediaStore.saveImageToGallery({
            dataUrl: dataUrl,
            filename: names.galleryFilename,
            album: '课表小镇'
          });
        }).then(function (res) {
          haptic('success');
          return { ok: true, mode: 'gallery', path: (res && res.path) || ('Pictures/课表小镇/' + names.galleryFilename) };
        });
      }
    }

    if (typeof canvasOrDataUrl === 'string') {
      return new Promise(function (resolve) {
        var link = document.createElement('a');
        link.download = names.downloadFilename;
        link.href = canvasOrDataUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        resolve({ ok: true, mode: 'download', path: link.download });
      });
    }

    return resolvePosterBlob(canvasOrDataUrl).then(function (blob) {
      return triggerBlobDownload(blob, names.downloadFilename);
    });
  }

  function sharePosterImage(canvasOrDataUrl, filename, shareMeta) {
    if (!canvasOrDataUrl) return Promise.reject(new Error('no_canvas'));
    var names = resolvePosterNames(filename);
    var meta = shareMeta && typeof shareMeta === 'object' ? shareMeta : {};
    var shareTitle = meta.title || (names.safeNick + '的一周课表小镇');
    var shareTextBody = meta.text || '分享我的一周课表小镇海报 ✨';
    var shareDialogTitle = meta.dialogTitle || '分享小镇海报';

    var plugins = getPlugins();
    if (isNative() && plugins.Filesystem && plugins.Share) {
      return resolvePosterDataUrl(canvasOrDataUrl).then(function (dataUrl) {
        var commaIdx = dataUrl.indexOf(',');
        var base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
        return plugins.Filesystem.writeFile({
          path: names.cacheFilename,
          data: base64Data,
          directory: 'CACHE'
        });
      }).then(function (writeRes) {
        return plugins.Share.share({
          title: shareTitle,
          text: shareTextBody,
          files: [writeRes.uri],
          dialogTitle: shareDialogTitle
        });
      }).then(function () {
        return { ok: true, mode: 'native_share' };
      });
    }

    var canClipboardImage = Boolean(
      typeof window !== 'undefined' &&
      window.ClipboardItem &&
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function'
    );
    if (canClipboardImage) {
      return resolvePosterBlob(canvasOrDataUrl).then(function (blob) {
        var item = new window.ClipboardItem({ 'image/png': blob });
        return navigator.clipboard.write([item]);
      }).then(function () {
        return { ok: true, mode: 'clipboard' };
      });
    }
    return savePosterToGallery(canvasOrDataUrl, filename);
  }

  function shareText(title, text, dialogTitle) {
    var plugins = getPlugins();
    if (isNative() && plugins.Share && typeof plugins.Share.share === 'function') {
      return plugins.Share.share({
        title: title || '课表小镇',
        text: text || '',
        dialogTitle: dialogTitle || '分享课表'
      }).then(function () {
        return { ok: true, mode: 'native_share' };
      });
    }
    return copyText(text).then(function () {
      return { ok: true, mode: 'clipboard' };
    });
  }

  // ==================== 导出文件 (.ics / .csv) ====================
  function exportTextFile(content, filename, mimeType, shareTitle) {
    var plugins = getPlugins();
    if (isNative() && plugins.Filesystem && plugins.Share) {
      var safePath = filename.replace(/[\\/:*?"<>|]/g, '_');
      return plugins.Filesystem.writeFile({
        path: safePath,
        data: content,
        directory: 'CACHE',
        encoding: 'utf8'
      }).then(function (writeRes) {
        return plugins.Share.share({
          title: shareTitle || filename,
          files: [writeRes.uri],
          dialogTitle: shareTitle || '导出文件'
        });
      }).then(function () {
        haptic('success');
        return { ok: true, mode: 'native_share' };
      });
    }

    return new Promise(function (resolve) {
      var blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);
      resolve({ ok: true, mode: 'download' });
    });
  }

  // ==================== Android 物理/侧滑返回键与前后台生命周期 ====================
  function registerBackButton(handler) {
    if (!isNative() || typeof handler !== 'function') return;
    var App = getPlugins().App;
    if (!App || typeof App.addListener !== 'function') return;
    App.addListener('backButton', function (info) {
      var consumed = handler(info);
      if (!consumed && typeof App.exitApp === 'function') {
        App.exitApp();
      }
    });
  }

  function exitApp() {
    var App = isNative() ? getPlugins().App : null;
    if (App && typeof App.exitApp === 'function') {
      App.exitApp();
    }
  }

  function emitLifecycleChange(isActive) {
    var active = Boolean(isActive);
    if (!active) {
      flushBackup();
    }
    if (lastLifecycleActive === active) return;
    lastLifecycleActive = active;
    for (var i = 0; i < lifecycleListeners.length; i++) {
      try {
        lifecycleListeners[i](active);
      } catch (err) {
        // 忽略单个生命周期回调异常
      }
    }
  }

  function ensureNativeLifecycleBridge() {
    if (nativeLifecycleBound || !isNative()) return;
    var App = getPlugins().App;
    if (!App || typeof App.addListener !== 'function') return;
    nativeLifecycleBound = true;
    try {
      App.addListener('appStateChange', function (state) {
        emitLifecycleChange(Boolean(state && state.isActive));
      });
      App.addListener('pause', function () {
        emitLifecycleChange(false);
      });
      App.addListener('resume', function () {
        emitLifecycleChange(true);
      });
    } catch (err) {
      nativeLifecycleBound = false;
    }
  }

  function onLifecycleChange(cb) {
    if (typeof cb !== 'function') {
      return function () {};
    }
    lifecycleListeners.push(cb);
    ensureNativeLifecycleBridge();
    return function () {
      var idx = lifecycleListeners.indexOf(cb);
      if (idx !== -1) {
        lifecycleListeners.splice(idx, 1);
      }
    };
  }

  // ==================== 原生 Preferences 存储镜像防丢档（合并防抖 + 退出立刷） ====================
  function writeBackupNow(rawJson) {
    if (!isNative() || typeof rawJson !== 'string') return;
    if (rawJson === lastBackedUpJson) return;
    var Prefs = getPlugins().Preferences;
    if (!Prefs || typeof Prefs.set !== 'function') return;
    lastBackedUpJson = rawJson;
    try {
      var p = Prefs.set({ key: BACKUP_KEY, value: rawJson });
      if (p && typeof p.catch === 'function') {
        p.catch(function () {
          if (lastBackedUpJson === rawJson) {
            lastBackedUpJson = null;
          }
        });
      }
    } catch (err) {
      if (lastBackedUpJson === rawJson) {
        lastBackedUpJson = null;
      }
    }
  }

  function flushBackup() {
    if (backupTimerId !== null) {
      clearTimeout(backupTimerId);
      backupTimerId = null;
    }
    if (pendingBackupJson !== null) {
      var payload = pendingBackupJson;
      pendingBackupJson = null;
      writeBackupNow(payload);
    }
  }

  function backupStateJson(rawJson, immediate) {
    if (!isNative() || typeof rawJson !== 'string') return;
    ensureNativeLifecycleBridge();
    if (rawJson === lastBackedUpJson) {
      if (backupTimerId !== null) {
        clearTimeout(backupTimerId);
        backupTimerId = null;
      }
      pendingBackupJson = null;
      return;
    }
    pendingBackupJson = rawJson;
    if (immediate === true) {
      flushBackup();
      return;
    }
    if (backupTimerId !== null) {
      clearTimeout(backupTimerId);
    }
    backupTimerId = setTimeout(function () {
      backupTimerId = null;
      var payload = pendingBackupJson;
      pendingBackupJson = null;
      if (payload !== null) {
        writeBackupNow(payload);
      }
    }, BACKUP_DEBOUNCE_MS);
  }

  function restoreBackupIfMissing() {
    if (!isNative()) return Promise.resolve(false);
    var Prefs = getPlugins().Preferences;
    if (!Prefs || typeof Prefs.get !== 'function') return Promise.resolve(false);
    try {
      var localRaw = window.localStorage ? window.localStorage.getItem(TT.store.STORAGE_KEY) : null;
      if (localRaw && localRaw.length > 20) return Promise.resolve(false);
    } catch (err) {
      return Promise.resolve(false);
    }

    return Prefs.get({ key: BACKUP_KEY })
      .then(function (res) {
        if (res && res.value && res.value.length > 20 && window.localStorage) {
          window.localStorage.setItem(TT.store.STORAGE_KEY, res.value);
          lastBackedUpJson = res.value;
          return true;
        }
        return false;
      })
      .catch(function () {
        return false;
      });
  }

  function attachBackupSafetyHooks() {
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', flushBackup);
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
          flushBackup();
        }
      });
    }
  }

  // ==================== 课前 15 分钟与事项原生本地通知（签名去重 + 串行队列 + 防抖） ====================
  function isRemindersEnabled() {
    try {
      return window.localStorage && window.localStorage.getItem(REMINDER_PREF_KEY) === '1';
    } catch (err) {
      return false;
    }
  }

  function setRemindersEnabled(flag) {
    try {
      if (window.localStorage) {
        window.localStorage.setItem(REMINDER_PREF_KEY, flag ? '1' : '0');
      }
    } catch (err) {
      // 忽略异常
    }
  }

  function readNotifSig(key) {
    try {
      return (window.localStorage && window.localStorage.getItem(key)) || '';
    } catch (err) {
      return '';
    }
  }

  function writeNotifSig(key, sig) {
    try {
      if (window.localStorage) {
        window.localStorage.setItem(key, String(sig || ''));
      }
    } catch (err) {
      // 忽略异常
    }
  }

  function clearNotifSig(key) {
    try {
      if (window.localStorage) {
        window.localStorage.removeItem(key);
      }
    } catch (err) {
      // 忽略异常
    }
  }

  function hashString(str) {
    var s = String(str || '');
    var h1 = 2166136261;
    var h2 = (0x811c9dc5 ^ 0x9e3779b9) >>> 0;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 16777619);
      h2 ^= (c + i);
      h2 = Math.imul(h2, 16777619);
    }
    return (h1 >>> 0).toString(36) + '_' + (h2 >>> 0).toString(36) + '_' + s.length;
  }

  function computeNotifSignature(notifications, useExact) {
    if (!notifications || notifications.length === 0) {
      return 'empty';
    }
    var parts = new Array(notifications.length);
    var exactFlag = useExact ? '1' : '0';
    for (var i = 0; i < notifications.length; i++) {
      var n = notifications[i];
      var atMs = n.schedule && n.schedule.at
        ? (typeof n.schedule.at.getTime === 'function' ? n.schedule.at.getTime() : Number(n.schedule.at))
        : 0;
      parts[i] = n.id + '|' + atMs + '|' + (n.title || '') + '|' + (n.body || '') + '|' + exactFlag;
    }
    return 'v1:' + hashString(parts.join('\n'));
  }

  function ensureNotificationChannel(LN, config) {
    if (!LN || typeof LN.createChannel !== 'function' || !config || !config.id) {
      return Promise.resolve();
    }
    if (createdChannels[config.id]) {
      return Promise.resolve();
    }
    return LN.createChannel(config)
      .then(function () {
        createdChannels[config.id] = true;
      })
      .catch(function () {});
  }

  function enqueueReminderOp(taskFn) {
    var next = reminderQueue.then(taskFn, taskFn);
    reminderQueue = next.then(function () {}, function () {});
    return next;
  }

  function cancelPendingReminderDebounce(kind, cancelledResult) {
    var slot = reminderDebouncers[kind];
    if (!slot) return;
    if (slot.timerId !== null) {
      clearTimeout(slot.timerId);
      slot.timerId = null;
    }
    if (slot.waiters.length > 0) {
      var list = slot.waiters;
      slot.waiters = [];
      slot.latestState = null;
      slot.forcePrompt = false;
      slot.force = false;
      for (var i = 0; i < list.length; i++) {
        list[i].resolve(cancelledResult);
      }
    }
  }

  function scheduleReminderSync(kind, state, forcePrompt, opts, runnerFn) {
    var slot = reminderDebouncers[kind];
    var immediate = Boolean(forcePrompt || (opts && opts.immediate));
    var forceSync = Boolean(forcePrompt || (opts && opts.force));

    return new Promise(function (resolve) {
      slot.latestState = state;
      slot.forcePrompt = slot.forcePrompt || Boolean(forcePrompt);
      slot.force = slot.force || forceSync;
      slot.waiters.push({ resolve: resolve });

      function flushSlot() {
        slot.timerId = null;
        var waiters = slot.waiters;
        var runState = slot.latestState;
        var runForcePrompt = slot.forcePrompt;
        var runForce = slot.force;
        slot.waiters = [];
        slot.latestState = null;
        slot.forcePrompt = false;
        slot.force = false;

        enqueueReminderOp(function () {
          return runnerFn(runState, runForcePrompt, runForce);
        }).then(function (res) {
          for (var i = 0; i < waiters.length; i++) {
            waiters[i].resolve(res);
          }
        }, function () {
          var fallback = { ok: false, reason: 'error' };
          for (var i = 0; i < waiters.length; i++) {
            waiters[i].resolve(fallback);
          }
        });
      }

      if (slot.timerId !== null) {
        clearTimeout(slot.timerId);
        slot.timerId = null;
      }

      if (immediate) {
        flushSlot();
      } else {
        slot.timerId = setTimeout(flushSlot, REMINDER_DEBOUNCE_MS);
      }
    });
  }

  function resolveNotificationState(fallbackState) {
    if (TT.store && typeof TT.store.getStateRef === 'function') {
      var ref = TT.store.getStateRef();
      if (ref) return ref;
    }
    return fallbackState || null;
  }

  function cancelNotificationsInRangeRaw(minId, maxId) {
    if (!isNative()) return Promise.resolve();
    var LN = getPlugins().LocalNotifications;
    if (!LN || typeof LN.getPending !== 'function') return Promise.resolve();
    return LN.getPending()
      .then(function (pending) {
        var list = (pending && pending.notifications) || [];
        var targets = [];
        for (var i = 0; i < list.length; i++) {
          var nid = Number(list[i] && list[i].id);
          if (nid >= minId && nid <= maxId) {
            targets.push({ id: nid });
          }
        }
        if (targets.length === 0) return;
        return LN.cancel({ notifications: targets });
      })
      .catch(function () {});
  }

  function cancelClassReminders() {
    cancelPendingReminderDebounce('class', { ok: true, count: 0, cancelled: true });
    if (!isNative()) {
      clearNotifSig(CLASS_SIG_KEY);
      return Promise.resolve();
    }
    return enqueueReminderOp(function () {
      return cancelNotificationsInRangeRaw(CLASS_ID_MIN, CLASS_ID_MAX).then(function () {
        clearNotifSig(CLASS_SIG_KEY);
      });
    });
  }

  function cancelItemReminders() {
    cancelPendingReminderDebounce('item', { ok: true, count: 0, immediateCount: 0, cancelled: true });
    if (!isNative()) {
      clearNotifSig(ITEM_SIG_KEY);
      return Promise.resolve();
    }
    return enqueueReminderOp(function () {
      return cancelNotificationsInRangeRaw(ITEM_ID_MIN, ITEM_ID_MAX).then(function () {
        clearNotifSig(ITEM_SIG_KEY);
      });
    });
  }

  function ensureNotificationPermission(forcePrompt) {
    if (!isNative()) return Promise.resolve(false);
    var LN = getPlugins().LocalNotifications;
    if (!LN || typeof LN.checkPermissions !== 'function') return Promise.resolve(false);
    return LN.checkPermissions()
      .then(function (p) {
        if (p && p.display === 'granted') return true;
        if (!forcePrompt || typeof LN.requestPermissions !== 'function') return false;
        return LN.requestPermissions().then(function (req) {
          return Boolean(req && req.display === 'granted');
        });
      })
      .catch(function () {
        return false;
      });
  }

  function resolveExactNotificationFlag(forcePrompt) {
    if (!isNative()) return Promise.resolve(false);
    var LN = getPlugins().LocalNotifications;
    if (!LN || typeof LN.checkExactNotificationSetting !== 'function') {
      return Promise.resolve(false);
    }
    return LN.checkExactNotificationSetting()
      .then(function (res) {
        if (res && res.exact_alarm === 'granted') return true;
        if (!forcePrompt) return false;
        try {
          if (window.localStorage && window.localStorage.getItem(EXACT_PROMPTED_KEY) === '1') {
            return false;
          }
          if (window.localStorage) {
            window.localStorage.setItem(EXACT_PROMPTED_KEY, '1');
          }
        } catch (err) {
          return false;
        }
        return true;
      })
      .catch(function () {
        return false;
      });
  }

  function hashImmediateId(str) {
    var h = 2166136261;
    var s = String(str || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return IMMEDIATE_ID_BASE + ((h >>> 0) % 9000);
  }

  function formatNotifDateTime(ms) {
    var d = new Date(ms);
    var m = d.getMonth() + 1;
    var day = d.getDate();
    var hh = d.getHours() < 10 ? '0' + d.getHours() : String(d.getHours());
    var mm = d.getMinutes() < 10 ? '0' + d.getMinutes() : String(d.getMinutes());
    return m + '/' + day + ' ' + hh + ':' + mm;
  }

  function formatNotifRemaining(msLeft) {
    var mins = Math.max(1, Math.ceil(msLeft / 60000));
    if (mins < 60) return mins + ' 分钟';
    var h = Math.floor(mins / 60);
    var rm = mins % 60;
    return rm > 0 ? h + ' 小时 ' + rm + ' 分' : h + ' 小时';
  }

  function formatStarsPrefix(stars) {
    var n = Math.max(0, Math.min(6, parseInt(stars, 10) || 0));
    if (n <= 0) return '';
    var s = '';
    for (var i = 0; i < n; i++) s += '★';
    return s + ' ';
  }

  function buildClassNotifications(state, useExact) {
    if (!TT.store) return [];
    var termList = (state && Array.isArray(state.terms) && state.terms.length > 0)
      ? state.terms
      : [{
          courses: (state && state.courses) || [],
          periods: (state && state.periods) || [],
          semester: (state && state.semester) || null
        }];

    var now = new Date();
    var notifications = [];
    var nextId = CLASS_ID_MIN + 1;

    for (var offset = 0; offset < 7; offset++) {
      var targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 0, 0, 0, 0);
      var dayIdx = targetDate.getDay() === 0 ? 7 : targetDate.getDay();

      for (var tIdx = 0; tIdx < termList.length; tIdx++) {
        var termObj = termList[tIdx];
        var courses = (termObj && termObj.courses) || [];
        var periods = (termObj && termObj.periods) || [];
        var semester = (termObj && termObj.semester) || null;
        if (courses.length === 0) continue;

        var meta = typeof TT.store.getSemesterWeekMeta === 'function'
          ? TT.store.getSemesterWeekMeta(targetDate, semester)
          : TT.store.getSemesterWeek(targetDate, semester);
        if (!meta.inRange) continue;

        for (var i = 0; i < courses.length; i++) {
          var c = courses[i];
          if (!c || c.day !== dayIdx) continue;
          if (!TT.store.isCourseActiveInWeek(c, meta.rawWeek)) continue;

          var startStr = c.customStart;
          if (!startStr) {
            var sp = periods[c.startPeriod - 1];
            startStr = sp ? sp.start : '';
          }
          if (!startStr || startStr.indexOf(':') === -1) continue;
          var hm = startStr.split(':');
          var h = parseInt(hm[0], 10);
          var m = parseInt(hm[1], 10);
          if (isNaN(h) || isNaN(m)) continue;

          var classTime = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), h, m, 0, 0);
          var fireAt = new Date(classTime.getTime() - 15 * 60 * 1000);
          if (fireAt.getTime() <= now.getTime() + 10000) continue;

          var locPart = c.location ? ' · 地点：' + c.location : '';
          notifications.push({
            id: nextId++,
            title: '⏰ 15 分钟后上课：' + c.name,
            body: startStr + ' 开课' + locPart,
            channelId: REMINDER_CHANNEL_ID,
            schedule: { at: fireAt, allowWhileIdle: true },
            isExactNotification: useExact,
            foreground: true,
            autoCancel: true,
            smallIcon: 'ic_stat_town',
            iconColor: '#e76f51'
          });
          if (notifications.length >= 45) break;
        }
        if (notifications.length >= 45) break;
      }
      if (notifications.length >= 45) break;
    }

    return notifications;
  }

  function runSyncClassReminders(fallbackState, forcePrompt, forceSync) {
    if (!isNative()) return Promise.resolve({ ok: false, reason: 'not_native' });
    var LN = getPlugins().LocalNotifications;
    if (!LN) return Promise.resolve({ ok: false, reason: 'no_plugin' });

    if (!isRemindersEnabled()) {
      return cancelNotificationsInRangeRaw(CLASS_ID_MIN, CLASS_ID_MAX).then(function () {
        clearNotifSig(CLASS_SIG_KEY);
        return { ok: true, count: 0 };
      });
    }

    return ensureNotificationPermission(forcePrompt).then(function (granted) {
      if (!granted) {
        clearNotifSig(CLASS_SIG_KEY);
        return { ok: false, reason: 'denied' };
      }

      return resolveExactNotificationFlag(forcePrompt).then(function (exactFlag) {
        var useExact = Boolean(exactFlag);
        var state = resolveNotificationState(fallbackState);
        var notifications = buildClassNotifications(state, useExact);
        var nextSig = computeNotifSignature(notifications, useExact);

        if (!forceSync && nextSig === readNotifSig(CLASS_SIG_KEY)) {
          return { ok: true, count: notifications.length, skipped: true };
        }

        var channelPromise = notifications.length > 0
          ? ensureNotificationChannel(LN, {
              id: REMINDER_CHANNEL_ID,
              name: '上课前提醒',
              description: '每节课开始前 15 分钟发送本地提醒',
              importance: 4,
              visibility: 1,
              vibration: true
            })
          : Promise.resolve();

        return channelPromise.then(function () {
          return cancelNotificationsInRangeRaw(CLASS_ID_MIN, CLASS_ID_MAX);
        }).then(function () {
          if (notifications.length === 0) {
            writeNotifSig(CLASS_SIG_KEY, nextSig);
            return { ok: true, count: 0 };
          }
          return LN.schedule({ notifications: notifications }).then(function () {
            writeNotifSig(CLASS_SIG_KEY, nextSig);
            return { ok: true, count: notifications.length };
          });
        });
      });
    }).catch(function () {
      clearNotifSig(CLASS_SIG_KEY);
      return { ok: false, reason: 'error' };
    });
  }

  function syncClassReminders(state, forcePrompt, opts) {
    if (forcePrompt && typeof forcePrompt === 'object') {
      opts = forcePrompt;
      forcePrompt = Boolean(opts.forcePrompt);
    }
    if (!isNative()) return Promise.resolve({ ok: false, reason: 'not_native' });
    if (!getPlugins().LocalNotifications) return Promise.resolve({ ok: false, reason: 'no_plugin' });
    return scheduleReminderSync('class', state, Boolean(forcePrompt), opts, runSyncClassReminders);
  }

  // ==================== 作业（24h前/超时）、记要与备注多提醒原生本地通知 ====================
  function runSyncItemReminders(fallbackState, forcePrompt, forceSync) {
    if (!isNative()) return Promise.resolve({ ok: false, reason: 'not_native' });
    var LN = getPlugins().LocalNotifications;
    if (!LN) return Promise.resolve({ ok: false, reason: 'no_plugin' });

    var state = resolveNotificationState(fallbackState);
    var nowMs = Date.now();
    var termList = (state && Array.isArray(state.terms) && state.terms.length > 0)
      ? state.terms
      : [{
          id: (state && state.activeTermId) || '',
          homeworks: (state && state.homeworks) || [],
          courseNotes: (state && state.courseNotes) || []
        }];
    var remarks = (state && Array.isArray(state.remarks)) ? state.remarks : [];

    var scheduledCandidates = [];
    var immediateCandidates = [];
    var markRecords = [];

    for (var t = 0; t < termList.length; t++) {
      var term = termList[t];
      var termId = (term && term.id) || '';
      var hws = (term && Array.isArray(term.homeworks)) ? term.homeworks : [];
      for (var i = 0; i < hws.length; i++) {
        var hw = hws[i];
        if (!hw || hw.completed || !hw.dueAt) continue;
        var msLeft = hw.dueAt - nowMs;
        var courseTag = hw.courseName ? '[' + hw.courseName + '] ' : '';
        var starTag = formatStarsPrefix(hw.stars);
        var snippet = hw.content.length > 60 ? hw.content.slice(0, 60) + '…' : hw.content;

        if (msLeft > DAY_MS) {
          scheduledCandidates.push({
            atMs: hw.dueAt - DAY_MS,
            title: '📝 作业不足 24 小时截止',
            body: courseTag + starTag + snippet + '（截止 ' + formatNotifDateTime(hw.dueAt) + '）',
            extra: { kind: 'homework', itemId: hw.id, termId: termId }
          });
          scheduledCandidates.push({
            atMs: hw.dueAt,
            title: '⏰ 作业已超时',
            body: courseTag + starTag + snippet + ' 已超过截止时间！',
            extra: { kind: 'homework', itemId: hw.id, termId: termId }
          });
        } else if (msLeft > 0) {
          if (!hw.notified24h) {
            immediateCandidates.push({
              id: hashImmediateId('hw24_' + hw.id + '_' + hw.dueAt),
              title: '📝 作业不足 24 小时截止',
              body: courseTag + starTag + snippet + '（剩余 ' + formatNotifRemaining(msLeft) + '）',
              extra: { kind: 'homework', itemId: hw.id, termId: termId }
            });
            markRecords.push({ id: hw.id, termId: termId, type: '24h' });
          }
          if (msLeft > 3000) {
            scheduledCandidates.push({
              atMs: hw.dueAt,
              title: '⏰ 作业已超时',
              body: courseTag + starTag + snippet + ' 已超过截止时间！',
              extra: { kind: 'homework', itemId: hw.id, termId: termId }
            });
          }
        } else {
          if (!hw.notifiedOverdue) {
            immediateCandidates.push({
              id: hashImmediateId('hwod_' + hw.id + '_' + hw.dueAt),
              title: '⏰ 作业已超时',
              body: courseTag + starTag + snippet + '（截止于 ' + formatNotifDateTime(hw.dueAt) + '）',
              extra: { kind: 'homework', itemId: hw.id, termId: termId }
            });
            markRecords.push({ id: hw.id, termId: termId, type: 'overdue' });
          }
        }
      }

      var cnotes = (term && Array.isArray(term.courseNotes)) ? term.courseNotes : [];
      for (var j = 0; j < cnotes.length; j++) {
        var cn = cnotes[j];
        if (!cn || !cn.remindEnabled || !Array.isArray(cn.reminders)) continue;
        var cnStar = formatStarsPrefix(cn.stars);
        var cnBody = cnStar + (cn.content.length > 70 ? cn.content.slice(0, 70) + '…' : cn.content);
        var cnTitle = cn.courseName ? '📌 记要提醒 · ' + cn.courseName : '📌 记要提醒';
        for (var r1 = 0; r1 < cn.reminders.length; r1++) {
          var ts1 = cn.reminders[r1];
          if (ts1 > nowMs + 2000) {
            scheduledCandidates.push({
              atMs: ts1,
              title: cnTitle,
              body: cnBody,
              extra: { kind: 'note', itemId: cn.id, termId: termId }
            });
          }
        }
      }
    }

    for (var k = 0; k < remarks.length; k++) {
      var rm = remarks[k];
      if (!rm || !rm.remindEnabled || !Array.isArray(rm.reminders)) continue;
      var rmStar = formatStarsPrefix(rm.stars);
      var rmBody = rmStar + (rm.content.length > 70 ? rm.content.slice(0, 70) + '…' : rm.content);
      for (var r2 = 0; r2 < rm.reminders.length; r2++) {
        var ts2 = rm.reminders[r2];
        if (ts2 > nowMs + 2000) {
          scheduledCandidates.push({
            atMs: ts2,
            title: '🔔 重要备注提醒',
            body: rmBody,
            extra: { kind: 'remark', itemId: rm.id }
          });
        }
      }
    }

    if (scheduledCandidates.length === 0 && immediateCandidates.length === 0) {
      if (!forceSync && readNotifSig(ITEM_SIG_KEY) === 'empty') {
        return Promise.resolve({ ok: true, count: 0, immediateCount: 0, skipped: true });
      }
      return cancelNotificationsInRangeRaw(ITEM_ID_MIN, ITEM_ID_MAX).then(function () {
        writeNotifSig(ITEM_SIG_KEY, 'empty');
        return { ok: true, count: 0, immediateCount: 0 };
      });
    }

    return ensureNotificationPermission(forcePrompt).then(function (granted) {
      if (!granted) {
        clearNotifSig(ITEM_SIG_KEY);
        return { ok: false, reason: 'denied' };
      }

      return resolveExactNotificationFlag(forcePrompt).then(function (exactFlag) {
        var useExact = Boolean(exactFlag);
        scheduledCandidates.sort(function (a, b) { return a.atMs - b.atMs; });
        var capped = scheduledCandidates.slice(0, 80);
        var nextId = ITEM_ID_MIN + 1;
        var scheduledBatch = [];
        for (var s = 0; s < capped.length; s++) {
          var item = capped[s];
          scheduledBatch.push({
            id: nextId++,
            title: item.title,
            body: item.body,
            channelId: ITEM_CHANNEL_ID,
            schedule: { at: new Date(item.atMs), allowWhileIdle: true },
            isExactNotification: useExact,
            foreground: true,
            autoCancel: true,
            smallIcon: 'ic_stat_town',
            iconColor: '#e76f51',
            extra: item.extra
          });
        }

        var immediateBatch = [];
        for (var m = 0; m < immediateCandidates.length; m++) {
          var im = immediateCandidates[m];
          immediateBatch.push({
            id: im.id,
            title: im.title,
            body: im.body,
            channelId: ITEM_CHANNEL_ID,
            isExactNotification: false,
            foreground: true,
            autoCancel: true,
            smallIcon: 'ic_stat_town',
            iconColor: '#e76f51',
            extra: im.extra
          });
        }

        var nextSig = computeNotifSignature(scheduledBatch, useExact);
        var sigUnchanged = !forceSync && nextSig === readNotifSig(ITEM_SIG_KEY);

        if (sigUnchanged && immediateBatch.length === 0) {
          return { ok: true, count: scheduledBatch.length, immediateCount: 0, skipped: true };
        }

        var needsChannel = (!sigUnchanged && scheduledBatch.length > 0) || immediateBatch.length > 0;
        var channelPromise = needsChannel
          ? ensureNotificationChannel(LN, {
              id: ITEM_CHANNEL_ID,
              name: '作业与事项提醒',
              description: '作业截止前 24 小时、已超时提醒，以及记要与备注定时提醒',
              importance: 4,
              visibility: 1,
              vibration: true
            })
          : Promise.resolve();

        return channelPromise.then(function () {
          if (sigUnchanged) {
            return Promise.resolve();
          }
          return cancelNotificationsInRangeRaw(ITEM_ID_MIN, ITEM_ID_MAX).then(function () {
            if (scheduledBatch.length === 0) {
              writeNotifSig(ITEM_SIG_KEY, nextSig);
              return;
            }
            return LN.schedule({ notifications: scheduledBatch }).then(function () {
              writeNotifSig(ITEM_SIG_KEY, nextSig);
            });
          });
        }).then(function () {
          if (immediateBatch.length === 0) {
            return { ok: true, count: scheduledBatch.length, immediateCount: 0 };
          }
          return LN.schedule({ notifications: immediateBatch }).then(function () {
            if (TT.store && markRecords.length > 0) {
              if (typeof TT.store.markHomeworksNotifiedBatch === 'function') {
                TT.store.markHomeworksNotifiedBatch(markRecords);
              } else if (typeof TT.store.markHomeworkNotified === 'function') {
                for (var mk = 0; mk < markRecords.length; mk++) {
                  var rec = markRecords[mk];
                  TT.store.markHomeworkNotified(
                    rec.termId,
                    rec.id,
                    rec.type === 'overdue' ? { notifiedOverdue: true } : { notified24h: true }
                  );
                }
              }
            }
            return { ok: true, count: scheduledBatch.length, immediateCount: immediateBatch.length };
          });
        });
      });
    }).catch(function () {
      clearNotifSig(ITEM_SIG_KEY);
      return { ok: false, reason: 'error' };
    });
  }

  function syncItemReminders(state, forcePrompt, opts) {
    if (forcePrompt && typeof forcePrompt === 'object') {
      opts = forcePrompt;
      forcePrompt = Boolean(opts.forcePrompt);
    }
    if (!isNative()) return Promise.resolve({ ok: false, reason: 'not_native' });
    if (!getPlugins().LocalNotifications) return Promise.resolve({ ok: false, reason: 'no_plugin' });
    return scheduleReminderSync('item', state, Boolean(forcePrompt), opts, runSyncItemReminders);
  }

  function registerNotificationTap(handler) {
    if (!isNative() || typeof handler !== 'function') return;
    var LN = getPlugins().LocalNotifications;
    if (!LN || typeof LN.addListener !== 'function') return;
    try {
      LN.addListener('localNotificationActionPerformed', function (ev) {
        handler(ev && ev.notification && ev.notification.extra ? ev.notification.extra : null);
      });
    } catch (err) {
      // 忽略监听异常
    }
  }

  attachBackupSafetyHooks();
  ensureNativeLifecycleBridge();

  TT.native = {
    isNative: isNative,
    haptic: haptic,
    syncStatusBar: syncStatusBar,
    hideSplash: hideSplash,
    copyText: copyText,
    savePosterToGallery: savePosterToGallery,
    sharePosterImage: sharePosterImage,
    shareText: shareText,
    exportTextFile: exportTextFile,
    registerBackButton: registerBackButton,
    exitApp: exitApp,
    onLifecycleChange: onLifecycleChange,
    backupStateJson: backupStateJson,
    flushBackup: flushBackup,
    restoreBackupIfMissing: restoreBackupIfMissing,
    isRemindersEnabled: isRemindersEnabled,
    setRemindersEnabled: setRemindersEnabled,
    ensureNotificationPermission: ensureNotificationPermission,
    syncClassReminders: syncClassReminders,
    cancelClassReminders: cancelClassReminders,
    syncItemReminders: syncItemReminders,
    cancelItemReminders: cancelItemReminders,
    registerNotificationTap: registerNotificationTap
  };
})(window.TT = window.TT || {});
