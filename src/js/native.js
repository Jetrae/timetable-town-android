(function (TT) {
  'use strict';

  var BACKUP_KEY = 'ttown_backup_v1';
  var REMINDER_PREF_KEY = 'ttown.reminders.enabled';
  var EXACT_PROMPTED_KEY = 'ttown.exact_alarm.prompted';
  var REMINDER_CHANNEL_ID = 'ttown_class_reminder';
  var ITEM_CHANNEL_ID = 'ttown_item_reminder';
  var CLASS_ID_MIN = 1000;
  var CLASS_ID_MAX = 9999;
  var ITEM_ID_MIN = 20000;
  var ITEM_ID_MAX = 29999;
  var IMMEDIATE_ID_BASE = 30000;
  var DAY_MS = 24 * 60 * 60 * 1000;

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
    try {
      if (kind === 'success' || kind === 'warning' || kind === 'error') {
        var map = { success: 'SUCCESS', warning: 'WARNING', error: 'ERROR' };
        if (typeof Haptics.notification === 'function') {
          Haptics.notification({ type: map[kind] }).catch(function () {});
        }
      } else if (kind === 'selection') {
        if (typeof Haptics.selectionChanged === 'function') {
          Haptics.selectionChanged().catch(function () {});
        } else if (typeof Haptics.impact === 'function') {
          Haptics.impact({ style: 'LIGHT' }).catch(function () {});
        }
      } else {
        var style = kind === 'medium' ? 'MEDIUM' : 'LIGHT';
        if (typeof Haptics.impact === 'function') {
          Haptics.impact({ style: style }).catch(function () {});
        }
      }
    } catch (err) {
      // 忽略不支持触感的机型
    }
  }

  // ==================== 系统状态栏明暗适配 ====================
  function syncStatusBar(isDark) {
    if (!isNative()) return;
    var StatusBar = getPlugins().StatusBar;
    if (!StatusBar) return;
    try {
      if (typeof StatusBar.setStyle === 'function') {
        // Capacitor StatusBar: LIGHT = 浅色背景配深色文字图标；DARK = 深色背景配浅色文字图标
        StatusBar.setStyle({ style: isDark ? 'DARK' : 'LIGHT' }).catch(function () {});
      }
      if (typeof StatusBar.setBackgroundColor === 'function') {
        StatusBar.setBackgroundColor({ color: isDark ? '#161d2e' : '#fdf6e3' }).catch(function () {});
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

  function savePosterToGallery(canvas, nickname) {
    if (!canvas) return Promise.reject(new Error('no_canvas'));
    var safeNick = sanitizeFileName(nickname, '我的');
    var filename = '课表小镇-' + safeNick + '-' + Date.now().toString(36) + '.png';
    var dataUrl = canvas.toDataURL('image/png');

    if (isNative()) {
      var MediaStore = getPlugins().MediaStore;
      if (MediaStore && typeof MediaStore.saveImageToGallery === 'function') {
        return MediaStore.saveImageToGallery({
          dataUrl: dataUrl,
          filename: filename,
          album: '课表小镇'
        }).then(function (res) {
          haptic('success');
          return { ok: true, mode: 'gallery', path: (res && res.path) || ('Pictures/课表小镇/' + filename) };
        });
      }
    }

    return new Promise(function (resolve) {
      var link = document.createElement('a');
      link.download = '课表小镇-' + safeNick + '.png';
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      resolve({ ok: true, mode: 'download', path: link.download });
    });
  }

  function sharePosterImage(canvas, nickname) {
    if (!canvas) return Promise.reject(new Error('no_canvas'));
    var safeNick = sanitizeFileName(nickname, '我的');
    var filename = 'ttown-poster-' + Date.now().toString(36) + '.png';
    var dataUrl = canvas.toDataURL('image/png');
    var commaIdx = dataUrl.indexOf(',');
    var base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;

    var plugins = getPlugins();
    if (isNative() && plugins.Filesystem && plugins.Share) {
      return plugins.Filesystem.writeFile({
        path: filename,
        data: base64Data,
        directory: 'CACHE'
      }).then(function (writeRes) {
        return plugins.Share.share({
          title: safeNick + '的一周课表小镇',
          text: '分享我的一周课表小镇海报 ✨',
          files: [writeRes.uri],
          dialogTitle: '分享小镇海报'
        });
      }).then(function () {
        return { ok: true, mode: 'native_share' };
      });
    }

    if (TT.share && typeof TT.share.copyPosterToClipboard === 'function' && TT.share.canCopyPosterImage()) {
      return TT.share.copyPosterToClipboard(canvas).then(function () {
        return { ok: true, mode: 'clipboard' };
      });
    }
    return savePosterToGallery(canvas, nickname);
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

  // ==================== Android 物理/侧滑返回键拦截 ====================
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

  // ==================== 原生 Preferences 存储镜像防丢档 ====================
  function backupStateJson(rawJson) {
    if (!isNative() || typeof rawJson !== 'string') return;
    var Prefs = getPlugins().Preferences;
    if (!Prefs || typeof Prefs.set !== 'function') return;
    try {
      Prefs.set({ key: BACKUP_KEY, value: rawJson }).catch(function () {});
    } catch (err) {
      // 忽略异常
    }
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
          return true;
        }
        return false;
      })
      .catch(function () {
        return false;
      });
  }

  // ==================== 课前 15 分钟原生本地通知 ====================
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

  function cancelNotificationsInRange(minId, maxId) {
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
    return cancelNotificationsInRange(CLASS_ID_MIN, CLASS_ID_MAX);
  }

  function cancelItemReminders() {
    return cancelNotificationsInRange(ITEM_ID_MIN, ITEM_ID_MAX);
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

  function syncClassReminders(state, forcePrompt) {
    if (!isNative()) return Promise.resolve({ ok: false, reason: 'not_native' });
    var LN = getPlugins().LocalNotifications;
    if (!LN) return Promise.resolve({ ok: false, reason: 'no_plugin' });

    if (!isRemindersEnabled()) {
      return cancelClassReminders().then(function () {
        return { ok: true, count: 0 };
      });
    }

    return ensureNotificationPermission(forcePrompt).then(function (granted) {
      if (!granted) {
        return { ok: false, reason: 'denied' };
      }

      var channelPromise = typeof LN.createChannel === 'function'
        ? LN.createChannel({
            id: REMINDER_CHANNEL_ID,
            name: '上课前提醒',
            description: '每节课开始前 15 分钟发送本地提醒',
            importance: 4,
            visibility: 1,
            vibration: true
          }).catch(function () {})
        : Promise.resolve();

      return Promise.all([channelPromise, resolveExactNotificationFlag(forcePrompt)]).then(function (pair) {
        var useExact = Boolean(pair[1]);
        return cancelClassReminders().then(function () {
          var termList = (state && Array.isArray(state.terms) && state.terms.length > 0)
            ? state.terms
            : [{
                courses: (state && state.courses) || [],
                periods: (state && state.periods) || [],
                semester: (state && state.semester) || null
              }];
          if (!TT.store) return { ok: true, count: 0 };

          var now = new Date();
          var notifications = [];
          var nextId = 1001;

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

          if (notifications.length === 0) {
            return { ok: true, count: 0 };
          }
          return LN.schedule({ notifications: notifications }).then(function () {
            return { ok: true, count: notifications.length };
          });
        });
      });
    }).catch(function () {
      return { ok: false, reason: 'error' };
    });
  }

  // ==================== 作业（24h前/超时）、记要与备注多提醒原生本地通知 ====================
  function syncItemReminders(state, forcePrompt) {
    if (!isNative()) return Promise.resolve({ ok: false, reason: 'not_native' });
    var LN = getPlugins().LocalNotifications;
    if (!LN) return Promise.resolve({ ok: false, reason: 'no_plugin' });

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
            markRecords.push({ termId: termId, hwId: hw.id, flags: { notified24h: true } });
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
            markRecords.push({ termId: termId, hwId: hw.id, flags: { notifiedOverdue: true } });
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
      return cancelItemReminders().then(function () {
        return { ok: true, count: 0, immediateCount: 0 };
      });
    }

    return ensureNotificationPermission(forcePrompt).then(function (granted) {
      if (!granted) {
        return { ok: false, reason: 'denied' };
      }

      var channelPromise = typeof LN.createChannel === 'function'
        ? LN.createChannel({
            id: ITEM_CHANNEL_ID,
            name: '作业与事项提醒',
            description: '作业截止前 24 小时、已超时提醒，以及记要与备注定时提醒',
            importance: 4,
            visibility: 1,
            vibration: true
          }).catch(function () {})
        : Promise.resolve();

      return Promise.all([channelPromise, resolveExactNotificationFlag(forcePrompt)]).then(function (pair) {
        var useExact = Boolean(pair[1]);
        return cancelItemReminders().then(function () {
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

          var pSched = scheduledBatch.length > 0
            ? LN.schedule({ notifications: scheduledBatch })
            : Promise.resolve();

          return pSched.then(function () {
            if (immediateBatch.length === 0) {
              return { ok: true, count: scheduledBatch.length, immediateCount: 0 };
            }
            return LN.schedule({ notifications: immediateBatch }).then(function () {
              if (TT.store && typeof TT.store.markHomeworkNotified === 'function') {
                for (var mk = 0; mk < markRecords.length; mk++) {
                  TT.store.markHomeworkNotified(markRecords[mk].termId, markRecords[mk].hwId, markRecords[mk].flags);
                }
              }
              return { ok: true, count: scheduledBatch.length, immediateCount: immediateBatch.length };
            });
          });
        });
      });
    }).catch(function () {
      return { ok: false, reason: 'error' };
    });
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

  TT.native = {
    isNative: isNative,
    haptic: haptic,
    syncStatusBar: syncStatusBar,
    copyText: copyText,
    savePosterToGallery: savePosterToGallery,
    sharePosterImage: sharePosterImage,
    shareText: shareText,
    exportTextFile: exportTextFile,
    registerBackButton: registerBackButton,
    exitApp: exitApp,
    backupStateJson: backupStateJson,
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
