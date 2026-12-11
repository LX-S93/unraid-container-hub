/* Container Hub for Unraid */
(function () {
  'use strict';
  var API = '/plugins/container.hub/include/api.php';
  var EVENTS = '/plugins/dynamix.docker.manager/include/Events.php';
  var UPDCFG = '/plugins/dynamix.docker.manager/include/UpdateConfig.php';
  var root = document.getElementById('ch');
  if (!root) return;

  var store = {
    get: function (k, d) { try { var v = localStorage.getItem('ch-' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('ch-' + k, JSON.stringify(v)); } catch (e) {} }
  };
  var view = store.get('view', 'list');
  if (['list', 'folders', 'nets', 'logos'].indexOf(view) < 0) view = 'list';
  var S = {
    data: null, stats: {}, hist: {}, view: view, q: '', group: store.get('group', 'folder'),
    collapsed: store.get('collapsed', {}), filter: 'all', sort: store.get('sort', ['name', 1]),
    checked: {}, sel: null, tab: 'info', log: '', logFor: '', tail: 200, icons: null, iconSettings: null, scan: null, busy: false,
    panelW: store.get('panelW', 520), consoleFor: '', liveLog: false, drag: null,
    diag: null, diagFor: '', follow: false, failed: {}
  };

  /* ---------- helpers ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function csrf() { return typeof csrf_token !== 'undefined' ? csrf_token : ''; }
  function api(action, params) { return $.ajax({ url: API, data: $.extend({ action: action }, params || {}), dataType: 'json', cache: false }); }
  function apiPost(action, params) { return $.ajax({ url: API, method: 'POST', data: $.extend({ action: action, csrf_token: csrf() }, params || {}), dataType: 'json' }); }
  function unraid(url, params) { return $.ajax({ url: url, method: 'POST', data: $.extend({ csrf_token: csrf() }, params) }); }
  function err(x) { return (x && x.responseJSON && x.responseJSON.error) || (x && x.statusText) || 'Error'; }
  function toast(t, bad) {
    var el = $('<div class="ch-toast' + (bad ? ' bad' : '') + '"></div>').text(t).appendTo(root);
    setTimeout(function () { el.fadeOut(300, function () { el.remove(); }); }, bad ? 6000 : 3000);
  }
  var PAL = ['#2563eb', '#7c3aed', '#0f766e', '#b45309', '#be185d', '#15803d', '#b91c1c', '#0e7490', '#4338ca', '#a16207'];
  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  function initials(n) {
    var p = n.replace(/^binhex-/i, '').split(/[-_. ]+/).filter(Boolean);
    return (p.length > 1 ? p[0][0] + p[1][0] : n.replace(/[^A-Za-z0-9]/g, '').slice(0, 2)).toUpperCase();
  }
  function mono(n, size) {
    return '<span class="mono" style="background:' + PAL[hash(n) % PAL.length] + ';font-size:' + Math.round(size * 0.36) + 'px">' + esc(initials(n)) + '</span>';
  }
  window.chIconErr = function (img) {
    var n = img.getAttribute('data-n'), s = +img.getAttribute('data-s');
    $(img).replaceWith(mono(n, s));
  };
  function avatar(c, size, k, upd) {
    var inner = c.icon
      ? '<img src="' + esc(c.icon) + '" alt="" loading="lazy" data-n="' + esc(c.name) + '" data-s="' + size + '" onerror="chIconErr(this)">'
      : mono(c.name, size);
    return '<span class="ch-av k-' + (k || 'off') + '" style="width:' + size + 'px;height:' + size + 'px">' + inner +
      (k ? '<span class="ch-dot"></span>' : '') + (upd ? '<span class="ch-avupd" title="Update available">' + I.up + '</span>' : '') + '</span>';
  }
  var I = {
    folder: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v8.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z"/></svg>',
    search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    play: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>',
    stop: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg>',
    restart: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/></svg>',
    chev: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    up: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
    close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    ext: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
    trash: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
    term: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m5 8 4 4-4 4M12 17h7"/></svg>',
    edit: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>'
  };

  /* ---------- derived data ---------- */
  function status(c) {
    if (c.paused) return { k: 'warn', t: 'paused' };
    if (c.state === 'restarting') return { k: 'bad', t: 'restarting' };
    if (c.running && c.health === 'unhealthy') return { k: 'bad', t: 'unhealthy' };
    if (c.running && c.health === 'starting') return { k: 'warn', t: 'starting' };
    if (c.running) return { k: 'ok', t: 'running' };
    if (c.autostart) return { k: 'bad', t: c.exit ? 'exited with code ' + c.exit : 'not running' };
    return { k: 'off', t: 'stopped' };
  }
  // restarting containers count as "up": they need a Stop button, not a Start button
  function isUp(c) { return c.running || c.state === 'restarting'; }
  // plain words for the usual exit codes
  function exitHint(code, oom) {
    if (oom) return 'The container ran out of memory and was killed (OOM). Raise or remove its memory limit.';
    return {
      0: 'The main process ended normally. Some containers only run one task and then stop.',
      1: 'The application ended with an error. The log below usually says why.',
      2: 'Wrong use of a command or option (often a bad setting or argument).',
      125: 'Docker could not start the container (e.g. a host path, port or network problem). See the error above.',
      126: 'The start command exists but could not be run (permissions?).',
      127: 'The start command was not found in the image.',
      128: 'Invalid exit argument.',
      130: 'Stopped with Ctrl+C (SIGINT).',
      134: 'The application aborted (SIGABRT).',
      137: 'Killed (SIGKILL), usually by "docker stop" after a timeout or because memory ran out.',
      139: 'Crashed with a segmentation fault (SIGSEGV).',
      143: 'Stopped with SIGTERM, normally by "docker stop".'
    }[code] || (code > 128 ? 'Ended by signal ' + (code - 128) + '.' : '');
  }
  function since(iso) {
    var t = Date.parse(iso);
    if (!t || t < 86400000) return '';
    var m = Math.max(0, Math.round((Date.now() - t) / 60000));
    if (m < 60) return m + ' min';
    if (m < 1440) return Math.round(m / 60) + ' h';
    return Math.round(m / 1440) + ' d';
  }
  function primaryIp(c) {
    for (var i = 0; i < c.nets.length; i++) if (c.nets[i].ip) return c.nets[i].ip;
    return '';
  }
  function fmtMb(mb) {
    if (mb == null || isNaN(mb)) return '–';
    return mb >= 1024 ? (mb / 1024).toFixed(mb >= 10240 ? 0 : 1) + ' GB' : Math.round(mb) + ' MB';
  }
  function tagOf(img) { var m = /:([^/:@]+)$/.exec(img || ''); return m ? m[1] : 'latest'; }
  function byName(n) { return (S.data.containers || []).filter(function (c) { return c.name === n; })[0]; }
  /* ---------- folders (Container Hub's own, taken over once from Folder View) ---------- */
  function hasFolders() { return !!S.data; }
  function folderById(id) { return (S.data.folders || []).filter(function (f) { return f.id === id; })[0] || null; }
  function folderOf(n) { return (S.data.folders || []).filter(function (f) { return f.containers.indexOf(n) >= 0; })[0] || null; }
  function folderOptions(cur, placeholder) {
    var fs = (S.data.folders || []).slice().sort(function (a, b) { return natural(a.name, b.name); });
    return (placeholder ? '<option value="~" selected disabled>' + esc(placeholder) + '</option>' : '') +
      '<option value=""' + (!placeholder && !cur ? ' selected' : '') + '>No folder</option>' +
      fs.map(function (f) { return '<option value="' + esc(f.id) + '"' + (!placeholder && cur === f.id ? ' selected' : '') + '>' + esc(f.name) + '</option>'; }).join('') +
      '<option value="+">+ New folder …</option>';
  }
  function newFolderBox(names) {
    return '<span class="ch-newfolder" hidden><input type="text" maxlength="60" placeholder="Folder name" aria-label="Name of the new folder" data-names="' + esc(JSON.stringify(names)) + '">' +
      '<button type="button" class="ch-btn sm pri" data-act="folder-create">Create</button><button type="button" class="ch-btn sm" data-act="folder-cancel">Cancel</button></span>';
  }
  function moveToFolder(names, fid, newName) {
    if (!names.length) return;
    var f = fid && (S.data.folders || []).filter(function (x) { return x.id === fid; })[0];
    // nothing to do when everything is already there
    if (!newName && names.every(function (n) { var o = folderOf(n); return fid ? o && o.id === fid : !o; })) return;
    apiPost('folder_move', { names: names, folder: fid || '', new_name: newName || '' })
      .done(function (r) {
        toast(r.message || (f ? 'Moved to ' + f.name : 'Done'));
        if (newName && S.group === 'folder') { delete S.collapsed['f:' + newName]; }
      })
      .fail(function (x) { toast(err(x), true); })
      .always(function () { load(); });
  }
  function matches(c) {
    if (!S.q) return true;
    var h = [c.name, c.image, c.netmode, c.compose].concat(c.nets.map(function (x) { return x.ip + ' ' + x.net; }), c.ports.map(function (p) { return p.priv + ' ' + p.pub; })).join(' ').toLowerCase();
    return h.indexOf(S.q) >= 0;
  }
  function passFilter(c) {
    var f = S.filter;
    return f === 'all' || (f === 'running' && c.running) || (f === 'stopped' && !c.running) || (f === 'problems' && status(c).k === 'bad') || (f === 'updates' && c.update);
  }
  function memOf(c) {
    var s = S.stats[c.name];
    if (!s || !c.running) return null;
    var lim = c.mem_limit || 0;
    return { used: s.mem, lim: lim, pct: lim ? Math.min(100, s.mem / lim * 100) : null, cpu: s.cpu };
  }
  function natural(a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' }); }
  function groups() {
    var cs = S.data.containers, out = [], used = {};
    if (S.group === 'folder' && S.data.folders.length) {
      S.data.folders.forEach(function (f) {
        var items = f.containers.map(byName).filter(Boolean);
        items.forEach(function (c) { used[c.name] = 1; });
        out.push({ key: 'f:' + f.name, name: f.name, icon: f.icon, items: items, fid: f.id });
      });
      var rest = cs.filter(function (c) { return !used[c.name]; });
      if (rest.length) out.push({ key: 'f:~', name: 'Not in a folder', items: rest, fid: '' });
    } else if (S.group === 'network') {
      var by = {};
      cs.forEach(function (c) {
        var n = c.netmode || 'none';
        if (n.indexOf('container:') === 0) { var p = byName(n.slice(10)); n = p ? (p.netmode.indexOf('container:') === 0 ? p.netmode.slice(10) : p.netmode) : n; }
        (by[n] = by[n] || []).push(c);
      });
      Object.keys(by).sort(natural).forEach(function (n) { out.push({ key: 'n:' + n, name: n, items: by[n] }); });
    } else if (S.group === 'compose') {
      var bc = {};
      cs.forEach(function (c) { var n = c.compose ? 'Compose: ' + c.compose : (c.managed === 'dockerman' ? 'Unraid templates' : 'Other'); (bc[n] = bc[n] || []).push(c); });
      Object.keys(bc).sort(natural).forEach(function (n) { out.push({ key: 'c:' + n, name: n, items: bc[n] }); });
    } else {
      out.push({ key: 'all', name: '', items: cs.slice(), flat: true });
    }
    return out;
  }
  function isCollapsed(g) {
    if (g.flat || S.q || S.filter !== 'all') return false;
    if (g.key in S.collapsed) return S.collapsed[g.key];
    return g.items.every(function (c) { return !c.running && !c.autostart; });
  }

  /* ---------- rendering ---------- */
  function renderShell() {
    root.innerHTML =
      '<div class="ch-top">' +
        '<div class="ch-tabs" role="tablist" aria-label="View">' +
          tab('list', 'Containers') + tab('folders', 'Folders') + tab('nets', 'Networks') + tab('logos', 'Logos <span class="ch-badge" id="ch-logo-n" hidden></span>') +
        '</div>' +
        '<label class="ch-search">' + I.search + '<input id="ch-q" type="search" placeholder="Search name, image, IP, port …" aria-label="Search containers"></label>' +
        '<span class="ch-grow"></span>' +
        '<span id="ch-upd-wrap"></span>' +
        '<a class="ch-btn pri" href="/Docker/AddContainer">+ Add container</a>' +
      '</div>' +
      '<div id="ch-summary"></div>' +
      '<div id="ch-body"></div>' +
      '<div class="ch-shade" data-act="close"></div>' +
      '<div class="ch-resizer" id="ch-resizer" role="separator" aria-orientation="vertical" aria-label="Resize details panel" tabindex="0" title="Drag to resize"></div>' +
      '<aside class="ch-drawer" aria-label="Container details" id="ch-drawer"></aside>';
    $('#ch-q').val(S.q);
    applyPanelWidth();
  }
  function tab(v, label) { return '<button type="button" role="tab" class="ch-tab' + (S.view === v ? ' on' : '') + '" data-act="view" data-v="' + v + '" aria-selected="' + (S.view === v) + '">' + label + '</button>'; }

  function render() {
    if (!S.data) return;
    var cs = S.data.containers;
    var run = cs.filter(function (c) { return c.running; }).length;
    var bad = cs.filter(function (c) { return status(c).k === 'bad'; });
    var upd = cs.filter(function (c) { return c.update; });
    var updFree = upd.filter(canUpdate);
    var memUsed = 0;
    Object.keys(S.stats).forEach(function (k) { memUsed += S.stats[k].mem || 0; });
    var host = S.data.host_mem_mb || 0;
    $('#ch-upd-wrap').html(updFree.length ? '<button type="button" class="ch-btn upd" data-act="update-all">' + I.up + ' Update all (' + updFree.length + ')</button>' : '');
    var miss = S.data.missing_icons;
    $('#ch-logo-n').text(miss).prop('hidden', !miss);
    $('.ch-tab').each(function () { var on = $(this).data('v') === S.view; $(this).toggleClass('on', on).attr('aria-selected', on); });

    var h = '<div class="ch-kpis">' +
      kpi('', 'Running', run, 'of ' + cs.length, '<div class="ch-bar"><i style="width:' + (cs.length ? Math.round(run / cs.length * 100) : 0) + '%"></i></div>', 'running') +
      kpi(bad.length ? 'bad' : '', 'Needs attention', bad.length, bad.length ? 'unhealthy or should be running' : 'all good', '', 'problems') +
      kpi(upd.length ? 'upd' : '', 'Updates available', upd.length, upd.length ? 'containers' : 'everything up to date', '', 'updates') +
      kpi('', 'Memory used', Object.keys(S.stats).length ? fmtMb(memUsed) : '…', host ? 'of ' + fmtMb(host) : '',
        host ? '<div class="ch-bar"><i style="width:' + Math.min(100, Math.round(memUsed / host * 100)) + '%;background:var(--ac)"></i></div>' : '', '') +
      '</div>';
    if (bad.length) {
      h += '<div class="ch-alerts">' + bad.map(function (c) {
        var st = status(c);
        return '<button type="button" class="ch-alert" data-act="open" data-t="logs" data-n="' + esc(c.name) + '">' + avatar(c, 34, st.k) +
          '<span style="min-width:0;flex:1"><span class="t">' + esc(c.name) + '</span><br><span class="d">' + esc(st.t) + (c.autostart && !c.running ? ' · autostart is on' : '') + '</span></span>' +
          '<span class="ch-btn sm">Why?</span></button>';
      }).join('') + '</div>';
    }
    $('#ch-summary').html(h);

    var mainScroll = $('#ch-body .ch-tablewrap').scrollLeft();
    $('#ch-body').html(S.view === 'nets' ? renderNets() : S.view === 'logos' ? renderLogos() : S.view === 'folders' ? renderFolders() : renderList());
    $('#ch-body .ch-tablewrap').scrollLeft(mainScroll || 0);
    if (S.sel) renderDrawer(false);
  }
  function kpi(cls, label, val, sub, extra, filter) {
    var inner = '<span class="l">' + label + '</span><span class="v"><b>' + val + '</b><span>' + esc(sub) + '</span></span>' + extra;
    return filter
      ? '<button type="button" class="ch-kpi ' + cls + (S.view === 'list' && S.filter === filter ? ' on' : '') + '" data-act="kpi" data-f="' + filter + '" title="Show only these">' + inner + '</button>'
      : '<div class="ch-kpi ' + cls + '">' + inner + '</div>';
  }

  function spark(name, w, hgt) {
    var v = S.hist[name] || [];
    if (v.length < 2) return '';
    w = w || 70; hgt = hgt || 18;
    var max = Math.max(5, Math.max.apply(null, v));
    var pts = v.map(function (x, i) { return (i * w / (v.length - 1)).toFixed(1) + ',' + (hgt - 1 - x / max * (hgt - 3)).toFixed(1); }).join(' ');
    return '<svg class="ch-spark" width="' + w + '" height="' + hgt + '" viewBox="0 0 ' + w + ' ' + hgt + '" preserveAspectRatio="none" aria-hidden="true"><polyline points="' + pts + '" fill="none" stroke="var(--info)" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>';
  }

  // Unraid offers "force update" only for template-managed containers (Advanced view on the Docker tab)
  function canForce(c) { return c.managed === 'dockerman' && !!c.template; }
  // state of a container in the background update queue: 'queued', 'running' or '' (not in it).
  // A finished job counts as running until the container list has been reloaded.
  function jobFor(name) {
    var r = '';
    ((T && T.jobs) || []).forEach(function (j) {
      if (j.names.indexOf(name) < 0) return;
      if (j.state === 'running' || j.state === 'waiting' || (j.state === 'done' && j.refreshing)) r = 'running';
      else if (j.state === 'queued' && !r) r = 'queued';
    });
    return r;
  }
  function canUpdate(c) { return c.update && !jobFor(c.name); }
  function pendingLabel(js) { return js === 'queued' ? '&hellip; Queued' : '<span class="ch-tt-spin"></span> Updating&hellip;'; }
  function pendingTitle(js) { return js === 'queued' ? 'Waiting in the update queue – starts when the current update is finished' : 'Update in progress'; }

  function row(c) {
    var st = status(c), s = S.stats[c.name], m = memOf(c), ip = primaryIp(c);
    var net = c.netmode.indexOf('container:') === 0 ? '→ ' + c.netmode.slice(10) : c.netmode;
    var dnd = S.group === 'folder' && hasFolders();
    return '<tr class="row k-' + st.k + (S.sel === c.name ? ' sel' : '') + (c.update ? ' has-upd' : '') + '" data-act="open" data-n="' + esc(c.name) + '"' + (dnd ? ' draggable="true" title="Drag onto a folder to move it there"' : '') + '>' +
      '<td class="c-chk"><input type="checkbox" data-act="check" data-n="' + esc(c.name) + '"' + (S.checked[c.name] ? ' checked' : '') + ' aria-label="Select ' + esc(c.name) + '"></td>' +
      '<td class="c-name"><span class="ch-namecell">' + avatar(c, 30, st.k, c.update) + '<span class="nm"><b>' + esc(c.name) + '</b><span class="ch-muted ch-mono">' + esc(c.image.replace(/^(docker\.io|ghcr\.io|lscr\.io)\//, '')) + '</span></span></span></td>' +
      '<td class="c-st"><span class="ch-st">' + esc(st.t) + '</span>' + (c.running && since(c.started) ? '<span class="ch-muted ch-sub">up ' + since(c.started) + '</span>' : '') + '</td>' +
      '<td class="c-cpu">' + (s && c.running ? '<span class="ch-mono">' + s.cpu.toFixed(1) + ' %</span>' + spark(c.name) : '') + '</td>' +
      '<td class="c-mem">' + (m ? '<span class="ch-memcell">' + (m.lim ? '<span class="ch-bar"><i style="width:' + m.pct + '%;background:' + (m.pct > 85 ? 'var(--ac)' : 'var(--info)') + '"></i></span>' : '') + '<span class="ch-mono">' + fmtMb(m.used) + (m.lim ? ' / ' + fmtMb(m.lim) : '') + '</span></span>' : '') + '</td>' +
      '<td class="c-net ch-mono">' + esc(net) + (ip ? '<span class="ch-sub">' + esc(ip) + '</span>' : '') + '</td>' +
      '<td class="c-upd">' + (jobFor(c.name)
        ? '<button type="button" class="ch-updbtn pending s-' + jobFor(c.name) + '" disabled title="' + pendingTitle(jobFor(c.name)) + '">' + pendingLabel(jobFor(c.name)) + '</button>'
        : c.update
        ? '<button type="button" class="ch-updbtn" data-act="update" data-n="' + esc(c.name) + '" title="Install the new image for ' + esc(tagOf(c.image)) + '">' + I.up + ' Update</button>'
        : '<span class="ch-muted ch-mono" title="Image tag">' + esc(tagOf(c.image)) + '</span>' +
          (canForce(c) ? '<button type="button" class="ch-forcebtn" data-act="force" data-n="' + esc(c.name) + '" title="Pull ' + esc(tagOf(c.image)) + ' again and recreate the container">' + I.restart + ' Force update</button>' : '')) + '</td>' +
      '<td class="c-act">' +
        (isUp(c) ? '<button type="button" class="ch-ibtn" data-act="do" data-a="stop" data-n="' + esc(c.name) + '" aria-label="Stop ' + esc(c.name) + '" title="Stop">' + I.stop + '</button>'
                   : '<button type="button" class="ch-ibtn" data-act="do" data-a="start" data-n="' + esc(c.name) + '" aria-label="Start ' + esc(c.name) + '" title="Start">' + I.play + '</button>') +
        '<button type="button" class="ch-ibtn" data-act="do" data-a="restart" data-n="' + esc(c.name) + '" aria-label="Restart ' + esc(c.name) + '" title="Restart">' + I.restart + '</button>' +
        (c.url && c.running ? '<a class="ch-ibtn" href="' + esc(c.url) + '" target="_blank" rel="noopener" aria-label="Open WebUI of ' + esc(c.name) + '" title="WebUI" data-act="noop">' + I.ext + '</a>' : '<span class="ch-ibtn ph"></span>') +
      '</td></tr>';
  }

  function sortFn() {
    var sk = S.sort[0], sd = S.sort[1];
    var key = {
      name: function (c) { return c.name.toLowerCase(); },
      status: function (c) { return ['bad', 'warn', 'ok', 'off'].indexOf(status(c).k) + c.name.toLowerCase(); },
      cpu: function (c) { var s = S.stats[c.name]; return s && c.running ? s.cpu : -1; },
      mem: function (c) { var s = S.stats[c.name]; return s && c.running ? s.mem : -1; },
      ip: function (c) { return (c.netmode || '') + ' ' + primaryIp(c); },
      upd: function (c) { return (c.update ? '0' : '1') + c.name.toLowerCase(); }
    }[sk] || function (c) { return c.name; };
    return function (a, b) { var x = key(a), y = key(b); return (typeof x === 'number' ? x - y : natural(x, y)) * sd; };
  }

  function renderList() {
    var all = S.data.containers.filter(matches);
    var counts = { all: all.length, running: 0, stopped: 0, problems: 0, updates: 0 };
    all.forEach(function (c) {
      if (c.running) counts.running++; else counts.stopped++;
      if (status(c).k === 'bad') counts.problems++;
      if (c.update) counts.updates++;
    });
    var nChecked = Object.keys(S.checked).filter(function (n) { return S.checked[n]; }).length;
    var chips = [['all', 'All'], ['running', 'Running'], ['stopped', 'Stopped'], ['problems', 'Needs attention'], ['updates', 'Updates']].map(function (o) {
      return '<button type="button" class="ch-pill' + (S.filter === o[0] ? ' on' : '') + (o[0] === 'updates' && counts.updates ? ' upd' : '') + '" data-act="filter" data-f="' + o[0] + '">' + o[1] + ' <b>' + counts[o[0]] + '</b></button>';
    }).join('');
    var gopts = [['folder', 'Folders'], ['network', 'Networks'], ['compose', 'Compose'], ['none', 'None']].map(function (o) {
      return '<option value="' + o[0] + '"' + (S.group === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('');
    var bulk = nChecked ? '<span class="ch-bulk"><span class="ch-muted">' + nChecked + ' selected</span>' +
      '<button type="button" class="ch-btn sm" data-act="bulk" data-a="start">Start</button>' +
      '<button type="button" class="ch-btn sm" data-act="bulk" data-a="stop">Stop</button>' +
      '<button type="button" class="ch-btn sm" data-act="bulk" data-a="restart">Restart</button>' +
      '<button type="button" class="ch-btn sm upd" data-act="bulk" data-a="update">Update</button>' +
      '<button type="button" class="ch-btn sm" data-act="bulk" data-a="force" title="Pull the image again and recreate, even without a newer version">Force update</button>' +
      (hasFolders() ? '<span class="ch-folderpick"><select data-act="bulk-folder" aria-label="Move the selected containers to a folder">' + folderOptions('', 'Move to folder …') + '</select>' +
        newFolderBox(Object.keys(S.checked).filter(function (n) { return S.checked[n]; })) + '</span>' : '') +
      '<button type="button" class="ch-btn sm danger" data-act="bulk" data-a="remove" title="Remove the selected containers (optionally with their images)">' + I.trash + ' Remove</button>' +
      '<button type="button" class="ch-btn sm" data-act="uncheck">Clear</button></span>' : '';
    var sk = S.sort[0], sd = S.sort[1];
    function th(k, label, cls) { return '<th class="sort ' + cls + '" data-act="sort" data-k="' + k + '" aria-sort="' + (sk === k ? (sd > 0 ? 'ascending' : 'descending') : 'none') + '">' + label + (sk === k ? (sd > 0 ? ' ▲' : ' ▼') : '') + '</th>'; }
    var gs = groups(), sorter = sortFn(), body = '', shown = 0, anyGroups = !gs[0].flat;
    gs.forEach(function (g) {
      var items = g.items.filter(function (c) { return matches(c) && passFilter(c); }).sort(sorter);
      // empty folders stay visible (as drop targets) as long as nothing is filtered
      if (!items.length && !(g.fid && !S.q && S.filter === 'all')) return;
      if (shown && !g.flat) body += '<tbody class="gap" aria-hidden="true"><tr><td colspan="8"></td></tr></tbody>';
      shown += items.length;
      var closed = isCollapsed(g);
      if (!g.flat) {
        var run = g.items.filter(function (c) { return c.running; }).length;
        var bad = g.items.filter(function (c) { return status(c).k === 'bad'; }).length;
        var upd = g.items.filter(canUpdate).length;
        body += '<tbody class="grp' + (closed ? ' closed' : '') + '"' + (g.fid != null && hasFolders() ? ' data-fid="' + esc(g.fid) + '"' : '') + '><tr class="ghead"><td colspan="8"><div class="ch-ghead">' +
          '<button type="button" class="ch-gtoggle" data-act="toggle" data-g="' + esc(g.key) + '" aria-expanded="' + !closed + '">' + I.chev +
          (g.icon ? '<img class="ch-ficon" src="' + esc(g.icon) + '" alt="" onerror="this.remove()">' : '') +
          '<span class="gname">' + esc(g.name) + '</span><span class="gcount">' + g.items.length + '</span></button>' +
          (g.items.length ? '<span class="ch-chip' + (run === g.items.length ? ' ok' : '') + '">' + run + ' / ' + g.items.length + ' running</span>'
            : '<span class="ch-chip">empty · drag containers here</span>') +
          (bad ? '<span class="ch-chip bad">' + bad + ' need attention</span>' : '') +
          (upd ? '<button type="button" class="ch-chip upd" data-act="group-update" data-g="' + esc(g.key) + '" title="Update all ' + upd + ' in this group">' + I.up + ' ' + upd + ' update' + (upd > 1 ? 's' : '') + '</button>' : '') +
          '<span class="ch-grow"></span>' +
          (g.fid ? '<button type="button" class="ch-ibtn" data-act="fold-edit" data-fid="' + esc(g.fid) + '" aria-label="Edit folder ' + esc(g.name) + '" title="Edit folder">' + I.edit + '</button>' : '') +
          '<button type="button" class="ch-ibtn" data-act="group-start" data-g="' + esc(g.key) + '" aria-label="Start all in ' + esc(g.name) + '" title="Start all">' + I.play + '</button>' +
          '<button type="button" class="ch-ibtn" data-act="group-stop" data-g="' + esc(g.key) + '" aria-label="Stop all in ' + esc(g.name) + '" title="Stop all">' + I.stop + '</button>' +
          '</div></td></tr>' + (closed ? '' : items.map(row).join('')) + '</tbody>';
      } else {
        body += '<tbody>' + items.map(row).join('') + '</tbody>';
      }
    });
    return '<div class="ch-listbar">' + chips +
      '<label class="ch-groupsel">Group by <select data-act="group" aria-label="Group by">' + gopts + '</select></label>' +
      (anyGroups ? '<button type="button" class="ch-btn sm" data-act="expand-all">Expand all</button><button type="button" class="ch-btn sm" data-act="collapse-all">Collapse all</button>' : '') +
      '<span class="ch-grow"></span>' + bulk + '</div>' +
      '<div class="ch-tablewrap"><table class="ch-table"><thead><tr><th class="c-chk"><input type="checkbox" data-act="check-all" aria-label="Select all"></th>' +
      th('name', 'Container', 'c-name') + th('status', 'Status', 'c-st') + th('cpu', 'CPU', 'c-cpu') + th('mem', 'Memory', 'c-mem') + th('ip', 'Network · IP', 'c-net') + th('upd', 'Version', 'c-upd') + '<th class="c-act"></th></tr></thead>' +
      (body || '<tbody><tr><td colspan="8" class="ch-empty">Nothing to show.</td></tr></tbody>') + '</table></div>' +
      (shown ? '' : '');
  }

  function renderNets() {
    var cs = S.data.containers, kids = {}, top = {};
    cs.forEach(function (c) {
      if (c.netmode.indexOf('container:') === 0) (kids[c.netmode.slice(10)] = kids[c.netmode.slice(10)] || []).push(c);
    });
    cs.forEach(function (c) {
      if (c.netmode.indexOf('container:') === 0 && byName(c.netmode.slice(10))) return;
      var n = c.netmode || 'none';
      (top[n] = top[n] || []).push(c);
    });
    function show(c) { return matches(c) || (kids[c.name] || []).some(matches); }
    function item(c, small) {
      var st = status(c), ip = primaryIp(c);
      var h = '<button type="button" class="ch-nitem k-' + st.k + (S.sel === c.name ? ' sel' : '') + '" data-act="open" data-n="' + esc(c.name) + '">' + avatar(c, small ? 24 : 30, st.k, c.update) +
        '<span style="min-width:0;flex:1"><span class="nm" style="display:block">' + esc(c.name) + '</span>' + (small ? '' : '<span class="ch-muted ch-mono">' + esc(ip || (c.ports.length ? 'ports ' + c.ports.map(function (p) { return p.pub || p.priv; }).filter(Boolean).join(', ') : '')) + '</span>') + '</span></button>';
      var k = (kids[c.name] || []).filter(matches);
      if (k.length) h += '<div class="ch-kids" title="share the network of ' + esc(c.name) + '">' + k.sort(function (a, b) { return natural(a.name, b.name); }).map(function (x) { return item(x, true); }).join('') + '</div>';
      return h;
    }
    var names = Object.keys(top).sort(function (a, b) {
      var w = function (n) { var d = (S.data.networks[n] || {}).driver; return d === 'macvlan' || d === 'ipvlan' ? 0 : n === 'bridge' ? 2 : n === 'host' ? 3 : 1; };
      return w(a) - w(b) || natural(a, b);
    });
    var h = '<div class="ch-nets">';
    names.forEach(function (n) {
      var list = top[n].filter(show).sort(function (a, b) { return (toNum(primaryIp(a)) - toNum(primaryIp(b))) || natural(a.name, b.name); });
      if (!list.length) return;
      var net = S.data.networks[n] || {};
      var count = top[n].length + top[n].reduce(function (s, c) { return s + (kids[c.name] || []).length; }, 0);
      h += '<section class="ch-net"><div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline"><h3>' + esc(n) + '</h3><span class="sub">' + esc(net.driver || '') + '</span></div>' +
        '<div class="sub ch-mono">' + esc(net.subnet || (n === 'host' ? 'host network' : '')) + (net.gateway ? ' · gw ' + esc(net.gateway) : '') + '</div>' +
        '<div class="sub" style="margin-top:4px">' + count + ' containers' + (S.data.toolkit && net.subnet && (net.driver === 'macvlan' || net.driver === 'ipvlan') ? ' · <a href="/IPAM">address map</a>' : '') + '</div>' +
        list.map(function (c) { return item(c, false); }).join('') + '</section>';
    });
    return h + '</div><p class="ch-muted" style="font-size:12px;margin-top:12px">Indented containers share the network of the one above (<span class="ch-mono">--network container:…</span>). Restarting the parent cuts them off; the details panel offers to restart them too.</p>';
  }
  function toNum(ip) { return ip ? ip.split('.').reduce(function (s, x) { return s * 256 + (+x); }, 0) : 4e9; }

  /* ---------- logos ---------- */
  function renderLogos() {
    if (!S.icons) { loadIcons(); return '<div class="ch-empty">Loading logo data …</div>'; }
    var set = S.iconSettings || {}, ic = S.icons;
    var cs = S.data.containers.filter(matches);
    var rows = cs.filter(function (c) { return c.icon_src !== 'unraid' || ic[c.name]; }).map(function (c) {
      var e = ic[c.name] || {}, stt = e.status || (c.icon ? '' : 'new');
      var label = { auto: ['found automatically', 'ok'], manual: ['set by you', 'ok'], review: ['please check', 'warn'], none: ['nothing found', ''], dismissed: ['initials (your choice)', ''], 'new': ['not checked yet', ''] }[stt] || ['', ''];
      var cands = (e.candidates || []).filter(function (k) { return k.url !== e.url; }).map(function (k) {
        return '<button type="button" class="ch-cand" data-act="icon-apply" data-n="' + esc(c.name) + '" data-u="' + esc(k.url) + '" data-s="' + esc(k.source) + '" title="' + esc(k.source + ' · ' + k.label + ' · ' + k.score + ' %') + '">' +
          '<img src="' + esc(k.url) + '" alt="" loading="lazy" onerror="this.parentNode.style.display=\'none\'">' + esc(k.source === 'GitHub' ? 'GitHub ' + k.label : k.source === 'WebUI' ? 'favicon' : k.label) + ' <span class="ch-muted">' + k.score + '%</span></button>';
      }).join('');
      return '<div class="ch-lrow"><div class="who">' + avatar(c, 40, '') + '<div style="min-width:0"><b>' + esc(c.name) + '</b><span class="ch-muted ch-mono">' + esc(c.image) + '</span></div></div>' +
        '<span class="ch-chip ' + label[1] + '">' + label[0] + (e.source && (stt === 'auto' || stt === 'manual') ? ' · ' + esc(e.source) : '') + '</span>' +
        '<div class="ch-cands">' + cands + '</div>' +
        '<div class="ch-urlin"><input type="url" placeholder="Image address (https://…)" aria-label="Logo address for ' + esc(c.name) + '" data-n="' + esc(c.name) + '"><button type="button" class="ch-btn sm" data-act="icon-url" data-n="' + esc(c.name) + '">Use</button>' +
        '<button type="button" class="ch-btn sm" data-act="gal-open" data-n="' + esc(c.name) + '" title="Animated icons by hernandito">Gallery …</button>' +
        (stt === 'auto' || stt === 'manual' ? '<button type="button" class="ch-btn sm" data-act="icon-reset" data-n="' + esc(c.name) + '">Remove</button>' : '') + '</div></div>';
    }).join('');
    var withUnraid = S.data.containers.filter(function (c) { return c.icon_src === 'unraid' && !ic[c.name]; }).length;
    var last = S.scan && S.scan.last ? new Date(S.scan.last * 1000).toLocaleString() : 'never';
    return '<div class="ch-logos">' +
      '<div style="flex:999 1 560px;min-width:0"><div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:12px"><b>' + S.data.missing_icons + ' without a logo</b>' +
      '<span class="ch-muted" style="font-size:12px">' + withUnraid + ' containers already have one from their template and are left alone · last search: ' + esc(last) + '</span><span class="ch-grow"></span>' +
      '<button type="button" class="ch-btn pri" data-act="icon-scan"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? 'Searching …' : 'Search now') + '</button></div>' +
      folderLogos() +
      (rows || '<div class="ch-empty">Every container has a logo.</div>') + '</div>' +
      '<div class="ch-panel" style="flex:1 1 280px;max-width:400px"><h3>How logos are found</h3><ol class="ch-steps">' +
        '<li><b>1</b><span><strong>Icon collections</strong> – image and container name are matched against dashboard-icons and selfh.st (about 3,000 self-hosted apps).</span></li>' +
        '<li><b>2</b><span><strong>Project avatar</strong> – the GitHub picture of the project behind the image (always needs your OK).</span></li>' +
        '<li><b>3</b><span><strong>WebUI favicon</strong> – the icon of the running web interface.</span></li>' +
        '<li><b>4</b><span><strong>Initials</strong> – two letters on a fixed colour, never a question mark.</span></li></ol>' +
        '<h3 style="margin-top:16px">Settings</h3>' +
        setting('auto_apply', set.auto_apply, 'Apply safe matches automatically', 'from ' + (set.threshold || 90) + ' % match, everything else waits for you') +
        setting('scan_new', set.scan_new, 'Check new containers right away', 'runs in the background when a container without logo appears') +
        setting('write_template', set.write_template, 'Write logos into the Unraid templates', 'so the Docker tab and dashboard show them too (templates are backed up first)') +
      '</div></div>';
  }
  // logos of the folders, with the animated folder icon gallery
  function folderLogos() {
    var fs = hasFolders() ? (S.data.folders || []).slice().sort(function (a, b) { return natural(a.name, b.name); }) : [];
    if (!fs.length) return '';
    if (S.q) fs = fs.filter(function (f) { return f.name.toLowerCase().indexOf(S.q) >= 0; });
    return '<div class="ch-lsec"><b>Folder logos</b><span class="ch-muted" style="font-size:12px">saved in Container Hub · rename, sort and delete folders on the Folders page</span></div>' +
      fs.map(function (f) {
        return '<div class="ch-lrow"><div class="who"><span class="ch-fav">' + (f.icon ? '<img src="' + esc(f.icon) + '" alt="" loading="lazy" onerror="this.remove()">' : I.folder) + '</span>' +
          '<div style="min-width:0"><b>' + esc(f.name) + '</b><span class="ch-muted">' + f.containers.length + ' container' + (f.containers.length === 1 ? '' : 's') + '</span></div></div>' +
          '<span class="ch-chip ' + (f.icon ? 'ok' : '') + '">' + (f.icon ? 'has a logo' : 'no logo') + '</span>' +
          '<div class="ch-cands"><button type="button" class="ch-btn sm pri" data-act="gal-open" data-fid="' + esc(f.id) + '">Choose animated icon …</button></div>' +
          '<div class="ch-urlin"><input type="url" placeholder="Image address (https://…)" aria-label="Logo address for folder ' + esc(f.name) + '"><button type="button" class="ch-btn sm" data-act="ficon-url" data-fid="' + esc(f.id) + '">Use</button>' +
          (f.icon ? '<button type="button" class="ch-btn sm" data-act="ficon-set" data-fid="' + esc(f.id) + '" data-u="">Remove</button>' : '') + '</div></div>';
      }).join('') +
      '<div class="ch-lsec"><b>Container logos</b></div>';
  }
  /* ---------- folder manager ---------- */
  function renderFolders() {
    var info = S.data.folder_info || {}, all = S.data.folders || [], q = S.q;
    var fs = q ? all.filter(function (f) { return (f.name + ' ' + f.containers.join(' ')).toLowerCase().indexOf(q) >= 0; }) : all;
    var note = '';
    if (info.import_error) note += '<div class="ch-fnote bad">Taking over the Folder View folders failed: ' + esc(info.import_error) + '</div>';
    if (info.imported) {
      note += '<div class="ch-fnote">' + info.imported.count + ' folder' + (info.imported.count === 1 ? ' was' : 's were') + ' taken over from Folder View on ' + esc(new Date(info.imported.at * 1000).toLocaleString()) + '. ' +
        'Container Hub keeps its own copy, so Folder View is no longer needed' + (info.folderview_installed ? ' and can be uninstalled under Plugins' : '') + '. Changes made here do not show up in Folder View.</div>';
    }
    if (info.folderview) {
      note += '<div class="ch-fnote">Changed something in Folder View in the meantime? <button type="button" class="ch-btn sm" data-act="fold-import">Take over the Folder View folders again</button> <span class="ch-muted">(replaces the folders here)</span></div>';
    }
    var rows = fs.map(function (f) {
      var i = all.indexOf(f), rx = f.by_regex || [];
      var cts = f.containers.map(function (n) {
        var c = byName(n), auto = rx.indexOf(n) >= 0;
        return '<span class="ch-fct' + (c ? '' : ' gone') + (auto ? ' rx' : '') + '"' + (auto ? ' title="via the matching rule"' : c ? '' : ' title="This container does not exist (any more)"') + '>' +
          (c ? '<button type="button" class="ch-fct-n" data-act="open" data-n="' + esc(n) + '">' + avatar(c, 20, status(c).k) + esc(n) + '</button>' : '<span class="ch-fct-n">' + esc(n) + '</span>') +
          (auto ? '' : '<button type="button" class="ch-fct-x" data-act="fold-out" data-n="' + esc(n) + '" aria-label="Take ' + esc(n) + ' out of ' + esc(f.name) + '" title="Take out of the folder">×</button>') + '</span>';
      }).join('');
      return '<div class="ch-frow" data-fid="' + esc(f.id) + '">' +
        '<div class="ch-fmove">' +
          '<button type="button" class="ch-ibtn" data-act="fold-up" data-fid="' + esc(f.id) + '"' + (i === 0 || q ? ' disabled' : '') + ' aria-label="Move ' + esc(f.name) + ' up" title="Move up">▲</button>' +
          '<button type="button" class="ch-ibtn" data-act="fold-down" data-fid="' + esc(f.id) + '"' + (i === all.length - 1 || q ? ' disabled' : '') + ' aria-label="Move ' + esc(f.name) + ' down" title="Move down">▼</button></div>' +
        '<button type="button" class="ch-fav ch-favbtn" data-act="gal-open" data-fid="' + esc(f.id) + '" title="Choose a logo" aria-label="Choose a logo for ' + esc(f.name) + '">' +
          (f.icon ? '<img src="' + esc(f.icon) + '" alt="" loading="lazy" onerror="this.remove()">' : I.folder) + '</button>' +
        '<div class="ch-ffields">' +
          '<label><span>Name</span><input type="text" class="ch-fedit" maxlength="60" data-act="fold-name" data-fid="' + esc(f.id) + '" value="' + esc(f.name) + '"></label>' +
          '<label><span>Matching rule</span><input type="text" class="ch-fedit ch-mono" data-act="fold-regex" data-fid="' + esc(f.id) + '" value="' + esc(f.regex) + '" placeholder="optional, e.g. ^binhex-" title="Containers in no other folder whose name matches this regular expression show up here automatically"></label></div>' +
        '<div class="ch-fcts">' + (cts || '<span class="ch-muted" style="font-size:12px">Empty. Drag containers onto this folder in the list, or pick it in a container\'s details.</span>') + '</div>' +
        '<div class="ch-facts">' +
          (f.icon ? '<button type="button" class="ch-btn sm" data-act="ficon-set" data-fid="' + esc(f.id) + '" data-u="">Remove logo</button>' : '') +
          '<button type="button" class="ch-btn sm danger" data-act="fold-del" data-fid="' + esc(f.id) + '">Delete</button></div>' +
        '</div>';
    }).join('');
    var free = S.data.containers.filter(function (c) { return !folderOf(c.name); }).length;
    return '<div class="ch-fman">' +
      '<div class="ch-fbar"><input type="text" class="ch-fedit" id="ch-fnew" maxlength="60" placeholder="Name of the new folder" aria-label="Name of the new folder">' +
        '<button type="button" class="ch-btn pri" data-act="fold-new">+ Create folder</button>' +
        '<span class="ch-grow"></span><span class="ch-muted" style="font-size:12px">' + all.length + ' folder' + (all.length === 1 ? '' : 's') + ' · ' + free + ' container' + (free === 1 ? '' : 's') + ' in no folder</span></div>' +
      note +
      (rows || '<div class="ch-empty">' + (q ? 'No folder matches.' : 'No folders yet. Create one above, or pick "+ New folder …" in a container\'s details.') + '</div>') +
      '</div>';
  }
  function folderApi(action, params) {
    return apiPost(action, params).done(function (r) { if (r.message) toast(r.message); })
      .fail(function (x) { toast(err(x), true); }).always(function () { load(); });
  }
  function confirmBox(title, text, button, fn) {
    if (typeof window.swal === 'function') {
      window.swal({ title: title, text: text, type: 'warning', showCancelButton: true, confirmButtonText: button, cancelButtonText: 'Cancel', closeOnConfirm: true },
        function (ok) { if (ok) fn(); });
    } else if (window.confirm(title + '\n\n' + text)) fn();
  }
  function setFolderIcon(fid, url) {
    return apiPost('folder_icon', { folder: fid, url: url }).done(function (r) { toast(r.message); })
      .fail(function (x) { toast(err(x), true); }).always(function () { load(); });
  }

  /* ---------- gallery: hernandito's animated folder icons ---------- */
  // only file names come from the server; the images load straight from GitHub (the repo has no license to ship them)
  var G = { el: null, cat: null, col: store.get('galcol', 'Pale-Collection'), q: '', target: null };
  function galName(f) { return f.replace(/\.svg$/i, '').replace(/^(pale|blue|yellow|orange|grey|darkgrey|dark-grey)-/i, '').replace(/[-_]+/g, ' '); }
  function galUrl(col, f) { return G.cat.base + col + '/' + encodeURIComponent(f); }
  function openGallery(target) {
    G.target = target; G.q = '';
    if (!G.el) {
      G.el = document.createElement('div');
      G.el.className = 'ch ch-galroot ' + (root.classList.contains('ch-dark') ? 'ch-dark' : 'ch-light');
      document.body.appendChild(G.el);
      $(G.el).on('click', '[data-gact]', function (ev) {
        var a = $(this).data('gact');
        if (a === 'close' || (a === 'shade' && ev.target === this)) closeGallery();
        else if (a === 'col') { G.col = String($(this).data('c')); store.set('galcol', G.col); G.q = ''; $(G.el).find('.ch-gal-q').val(''); galGrid(); }
        else if (a === 'pick') pickIcon(String($(this).data('u')));
      });
      $(G.el).on('input', '.ch-gal-q', function () { G.q = $.trim(this.value).toLowerCase(); galGrid(); });
      $(G.el).on('keydown', function (ev) { if (ev.key === 'Escape') { ev.stopPropagation(); closeGallery(); } });
    }
    G.el.hidden = false;
    G.el.innerHTML = '<div class="ch-gal-shade" data-gact="shade"><div class="ch-gal" role="dialog" aria-modal="true" aria-label="Animated icons">' +
      '<div class="ch-gal-head"><b>Logo for ' + esc(target.label) + '</b><span class="ch-grow"></span>' +
        '<button type="button" class="ch-gal-x" data-gact="close" aria-label="Close">×</button></div>' +
      '<div class="ch-gal-bar"><div class="ch-gal-cols"></div><input type="search" class="ch-gal-q" placeholder="Search all collections" aria-label="Search icons"></div>' +
      '<div class="ch-gal-grid"><div class="ch-empty">Loading icons …</div></div>' +
      '<div class="ch-gal-foot ch-muted">Animated icons by hernandito – <a href="https://github.com/hernandito/unRAID-Docker-Folder-Animated-Icons---Alternate-Colors" target="_blank" rel="noopener">unRAID Docker Folder Animated Icons</a>. They load from GitHub; the folder keeps that address.</div>' +
      '</div></div>';
    if (G.cat) galGrid();
    else api('folder_icons').done(function (r) { G.cat = r; if (!G.el.hidden) galGrid(); })
      .fail(function (x) { $(G.el).find('.ch-gal-grid').html('<div class="ch-empty">Could not load the icon list: ' + esc(err(x)) + '</div>'); });
    $(G.el).find('.ch-gal-q').focus();
  }
  function closeGallery() { if (G.el) { G.el.hidden = true; G.el.innerHTML = ''; } G.target = null; }
  function galGrid() {
    var cols = G.cat.collections || [];
    if (!cols.length) { $(G.el).find('.ch-gal-grid').html('<div class="ch-empty">No icons found.</div>'); return; }
    if (!cols.filter(function (c) { return c.id === G.col; }).length) G.col = cols[0].id;
    $(G.el).find('.ch-gal-cols').html(cols.map(function (c) {
      var on = !G.q && c.id === G.col;
      return '<button type="button" class="ch-gal-col' + (on ? ' on' : '') + '" data-gact="col" data-c="' + esc(c.id) + '" aria-pressed="' + on + '">' +
        '<img src="' + esc(galUrl(c.id, c.icons.filter(function (f) { return /^[a-z]/.test(f); })[0] || c.icons[0])) + '" alt="">' + esc(c.label) + '</button>';
    }).join(''));
    var items = [];
    cols.forEach(function (c) {
      if (G.q ? false : c.id !== G.col) return;
      c.icons.forEach(function (f) {
        var nm = galName(f);
        if (!G.q || nm.toLowerCase().indexOf(G.q) >= 0 || f.toLowerCase().indexOf(G.q) >= 0) items.push({ c: c, f: f, nm: nm });
      });
    });
    $(G.el).find('.ch-gal-grid').html(items.length ? items.map(function (x) {
      return '<button type="button" class="ch-gal-ic" data-gact="pick" data-u="' + esc(galUrl(x.c.id, x.f)) + '" title="' + esc(x.c.label + ' · ' + x.f) + '">' +
        '<img src="' + esc(galUrl(x.c.id, x.f)) + '" alt="" loading="lazy"><span>' + esc(x.nm) + '</span>' + (G.q ? '<small>' + esc(x.c.label) + '</small>' : '') + '</button>';
    }).join('') : '<div class="ch-empty">No icon matches “' + esc(G.q) + '”.</div>');
  }
  function pickIcon(url) {
    var t = G.target;
    closeGallery();
    if (!t) return;
    if (t.fid != null) setFolderIcon(t.fid, url);
    else apiPost('icon_apply', { name: t.name, url: url, source: 'hernandito' }).done(function (r) { toast(r.message); })
      .fail(function (x) { toast(err(x), true); }).always(function () { S.icons = null; load(); });
  }

  function setting(k, on, label, hint) {
    return '<label class="ch-set"><input type="checkbox" data-act="icon-setting" data-k="' + k + '"' + (on ? ' checked' : '') + '><span>' + label + '<small>' + hint + '</small></span></label>';
  }
  function loadIcons() {
    return api('icons').done(function (r) { S.icons = r.icons; S.iconSettings = r.settings; S.scan = r.scan; if (S.view === 'logos') render(); });
  }

  /* ---------- details panel ---------- */
  function applyPanelWidth() {
    var max = Math.max(360, window.innerWidth - 80);
    S.panelW = Math.max(320, Math.min(max, S.panelW || 520));
    root.style.setProperty('--panel-w', S.panelW + 'px');
  }
  function termName(n) { return n.replace(/[ #]/g, '_'); }
  function renderDrawer(open) {
    var c = byName(S.sel);
    if (!c) { closeDrawer(); return; }
    var st = status(c), m = memOf(c), s = S.stats[c.name];
    var dependents = S.data.containers.filter(function (x) { return x.netmode === 'container:' + c.name; });
    function btn(a, x, label, cls) { return '<button type="button" class="ch-btn sm ' + (cls || '') + '" data-act="' + a + '" data-a="' + x + '" data-n="' + esc(c.name) + '">' + label + '</button>'; }
    var acts = (isUp(c)
      ? btn('do', 'stop', I.stop + ' Stop') + btn('do', 'restart', I.restart + ' Restart') + (c.paused ? btn('do', 'resume', 'Resume') : btn('do', 'pause', 'Pause'))
      : btn('do', 'start', I.play + ' Start')) +
      (c.url && c.running ? '<a class="ch-btn sm" href="' + esc(c.url) + '" target="_blank" rel="noopener">' + I.ext + ' WebUI</a>' : '') +
      (c.template ? btn('edit', '', I.edit + ' Edit') + btn('edit', 'text', I.edit + ' Edit as text') : '') +
      (jobFor(c.name) ? '<button type="button" class="ch-btn sm upd pending" disabled title="' + pendingTitle(jobFor(c.name)) + '">' + pendingLabel(jobFor(c.name)) + '</button>'
        : c.update ? btn('update', '', I.up + ' Update to newest ' + esc(tagOf(c.image)), 'upd') : (canForce(c) ? btn('force', '', I.restart + ' Force update') : '')) +
      (jobFor(c.name) ? '' : btn('remove', '', I.trash + ' Remove', 'danger'));

    // the console tab keeps its iframe alive across re-renders
    if (!open && S.tab === 'console' && S.consoleFor === c.name && $('#ch-console').length) {
      $('#ch-drawer .ch-dhead-st').html('<span class="ch-st">' + esc(st.t) + '</span>');
      return;
    }
    var body;
    if (S.tab === 'logs') {
      body = '<div id="ch-diag">' + diagBox(c) + '</div>' +
        '<div class="ch-logbar"><button type="button" class="ch-btn sm" data-act="logs" data-n="' + esc(c.name) + '">' + I.restart + ' Refresh</button>' +
        '<label class="ch-muted" title="Reload the log every 3 seconds. Stays open even when the container stops."><input type="checkbox" data-act="follow"' + (S.follow ? ' checked' : '') + '> Auto-refresh</label>' +
        '<label class="ch-muted">Lines <select data-act="tail" aria-label="Number of log lines">' + [100, 200, 500, 1000, 2000].map(function (n) { return '<option' + (S.tail === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label>' +
        '<span class="ch-grow"></span><button type="button" class="ch-btn sm" data-act="fulllog" data-n="' + esc(c.name) + '" title="Follow the log live in Unraid\'s log window (it closes when the container stops – use Auto-refresh here for that)">' + I.ext + ' Live in window</button></div>' +
        '<pre class="ch-log" id="ch-log">' + (S.logFor === c.name ? esc(S.log) || 'No output.' : 'Loading …') + '</pre>';
    } else if (S.tab === 'console') {
      body = c.running
        ? '<div class="ch-logbar"><span class="ch-muted">docker exec -it ' + esc(c.name) + ' ' + esc(c.shell || 'sh') + '</span><span class="ch-grow"></span>' +
          '<button type="button" class="ch-btn sm" data-act="console-reconnect" data-n="' + esc(c.name) + '">' + I.restart + ' Reconnect</button>' +
          '<button type="button" class="ch-btn sm" data-act="console-window" data-n="' + esc(c.name) + '">' + I.ext + ' Window</button></div>' +
          '<div class="ch-termwrap"><iframe id="ch-console" title="Console of ' + esc(c.name) + '" src="about:blank"></iframe></div>'
        : '<div class="ch-empty">The console needs a running container.</div>';
    } else {
      body = '<dl class="ch-dl">' +
        '<dt>Status</dt><dd class="k-' + st.k + '"><span class="ch-st">' + esc(st.t) + '</span>' + (c.running && since(c.started) ? ' · up ' + since(c.started) : (!c.running && since(c.finished) ? ' · stopped ' + since(c.finished) + ' ago' : '')) + (c.restarts ? ' · ' + c.restarts + ' restarts' : '') + '</dd>' +
        (st.k === 'bad' || c.error || S.failed[c.name] ? '<dt></dt><dd>' + (c.error ? '<span class="k-bad">' + esc(c.error) + '</span><br>' : '') +
          '<button type="button" class="ch-btn sm" data-act="dtab" data-t="logs">Why? Show log and exit code</button></dd>' : '') +
        '<dt>Autostart</dt><dd><label class="ch-switch"><input type="checkbox" data-act="autostart" data-n="' + esc(c.name) + '"' + (c.autostart ? ' checked' : '') + '><span></span>' + (c.autostart ? 'on' : 'off') + '</label></dd>' +
        (hasFolders() ? folderRow(c) : '') +
        '<dt>Image</dt><dd class="ch-mono">' + esc(c.image) + '</dd>' +
        '<dt>Version</dt><dd>' + (c.update ? '<span class="ch-chip upd">' + I.up + ' newer image available</span>' : '<span class="ch-chip ok">up to date</span>') + '</dd>' +
        '<dt>Network</dt><dd class="ch-mono">' + esc(c.netmode) + '</dd>' +
        c.nets.map(function (x) { return '<dt>' + esc(x.net) + '</dt><dd class="ch-mono">' + esc(x.ip || '–') + (x.mac ? '<br><span class="ch-muted">' + esc(x.mac) + '</span>' : '') + '</dd>'; }).join('') +
        (c.ports.length ? '<dt>Ports</dt><dd class="ch-mono">' + c.ports.map(function (p) { return esc((p.pub ? p.pub + ' → ' : '') + p.priv + (p.type ? '/' + p.type : '')); }).join('<br>') + '</dd>' : '') +
        (c.compose ? '<dt>Compose</dt><dd>' + esc(c.compose) + '</dd>' : '') +
        '</dl>';
      if (dependents.length) {
        body += '<div class="ch-sec"><h4>Shares its network with</h4>' + dependents.map(function (d) { return '<button type="button" class="ch-nitem" data-act="open" data-n="' + esc(d.name) + '">' + avatar(d, 24, status(d).k, d.update) + '<span class="nm">' + esc(d.name) + '</span></button>'; }).join('') +
          '<p class="ch-muted" style="font-size:12px;margin:6px 0 0">A restart of ' + esc(c.name) + ' cuts these off. <button type="button" class="ch-btn sm" data-act="restart-tree" data-n="' + esc(c.name) + '">Restart all ' + (dependents.length + 1) + '</button></p></div>';
      }
      body += '<div class="ch-sec"><h4>Resources</h4>' +
        (m ? '<div class="ch-kv"><span>Memory</span><span class="ch-mono">' + fmtMb(m.used) + (m.lim ? ' of ' + fmtMb(m.lim) : ' (no limit)') + '</span></div>' +
          (m.lim ? '<div class="ch-bar"><i style="width:' + m.pct + '%;background:' + (m.pct > 85 ? 'var(--ac)' : 'var(--info)') + '"></i></div>' : '') : '<span class="ch-muted">not running</span>') +
        (s && c.running ? '<div class="ch-kv" style="margin-top:10px"><span>CPU</span><span class="ch-mono">' + s.cpu.toFixed(1) + ' %</span></div><div class="ch-sparkbig">' + spark(c.name, 300, 40) + '</div>' : '') +
        (S.data.toolkit && c.template ? '<p style="font-size:12px;margin:8px 0 0"><a href="/Docker/UpdateContainer?xmlTemplate=edit:' + encodeURIComponent(c.template) + '">Change memory limit</a></p>' : '') + '</div>';
      if (c.mounts.length) {
        body += '<div class="ch-sec"><h4>Volumes</h4>' + c.mounts.map(function (v) { return '<div class="ch-vol ch-mono">' + esc(v.dst) + '<br><span class="ch-muted">' + esc(v.src) + (v.rw ? '' : ' (read-only)') + '</span></div>'; }).join('') + '</div>';
      }
      if (c.project || c.support || c.source) {
        body += '<div class="ch-sec"><h4>Links</h4>' + [[c.project || c.source, 'Project'], [c.support, 'Support']].filter(function (x) { return /^https?:/.test(x[0] || ''); }).map(function (x) { return '<a href="' + esc(x[0]) + '" target="_blank" rel="noopener">' + x[1] + '</a>'; }).join(' · ') + '</div>';
      }
    }
    var keep = open ? 0 : $('#ch-drawer .ch-dbody').scrollTop();
    $('#ch-drawer').html(
      '<div class="ch-dhead">' + avatar(c, 48, st.k) + '<div style="min-width:0;flex:1"><div class="nm">' + esc(c.name) + '</div><div class="ch-dhead-st k-' + st.k + '"><span class="ch-st">' + esc(st.t) + '</span></div></div>' +
      '<button type="button" class="ch-ibtn" data-act="close" aria-label="Close details" title="Close (Esc)">' + I.close + '</button></div>' +
      '<div class="ch-dacts">' + acts + '</div>' +
      '<div class="ch-dtabs" role="tablist">' +
        dtab('info', 'Overview') + dtab('logs', 'Logs') + dtab('console', I.term + ' Console') + '</div>' +
      '<div class="ch-dbody' + (S.tab === 'console' ? ' term' : '') + '">' + body + '</div>');
    function dtab(t, label) { return '<button type="button" role="tab" aria-selected="' + (S.tab === t) + '" class="ch-dtab' + (S.tab === t ? ' on' : '') + '" data-act="dtab" data-t="' + t + '">' + label + '</button>'; }
    $('#ch-drawer .ch-dbody').scrollTop(keep || 0);
    if (open) { root.classList.add('ch-open'); applyPanelWidth(); }
    if (S.tab === 'logs' && S.logFor !== c.name) loadLogs(c.name);
    if (S.tab === 'console' && c.running) startConsole(c);
  }
  function folderRow(c) {
    var f = folderOf(c.name), rx = f && f.by_regex && f.by_regex.indexOf(c.name) >= 0;
    return '<dt>Folder</dt><dd><span class="ch-folderpick"><select data-act="folder-set" data-n="' + esc(c.name) + '" aria-label="Folder of ' + esc(c.name) + '">' + folderOptions(f ? f.id : '') + '</select>' +
      newFolderBox([c.name]) + '</span>' + (rx ? '<br><span class="ch-muted" style="font-size:12px">via the folder regex of ' + esc(f.name) + '</span>' : '') + '</dd>';
  }
  // "why did it stop?" box above the log: exit code, Docker's error, OOM, restart loop
  function diagBox(c) {
    var d = S.diagFor === c.name && S.diag ? S.diag : null;
    var f = S.failed[c.name];
    var restarting = d ? d.restarting : c.state === 'restarting';
    var running = d ? d.running : (c.running && !restarting);
    var code = d ? d.exit : c.exit, error = d ? d.error : c.error, oom = d ? d.oom : c.oom;
    var restarts = d ? d.restarts : c.restarts;
    var rows = [];
    if (f && f.msg) rows.push(['Start error', f.msg]);
    if (error) rows.push(['Docker error', error]);
    if (!running && (code || oom || restarting || f)) {
      var hint = exitHint(code, oom);
      rows.push(['Exit code', code + (hint ? ' – ' + hint : '')]);
    }
    if (restarting || restarts) rows.push(['Restarts', restarts + (d && d.policy ? ' (restart policy: ' + d.policy + ')' : '')]);
    if (d && d.finished && !running && since(d.finished)) rows.push(['Last stop', since(d.finished) + ' ago']);
    if (d && d.health === 'unhealthy' && d.health_log) rows.push(['Health check', d.health_log]);
    if (!rows.length) return '';
    var title = restarting ? c.name + ' is stuck in a restart loop'
      : f ? c.name + ' did not start'
      : !running ? c.name + ' is not running' : c.name + ' has a problem';
    return '<div class="ch-diag" role="status"><b>' + esc(title) + '</b>' +
      '<dl>' + rows.map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>'; }).join('') + '</dl>' +
      (restarting ? '<p>Docker keeps starting it again. The log below shows the output of the last attempts. <b>Stop</b> ends the loop so you can read it in peace.</p>' : '') +
      (f ? '<button type="button" class="ch-btn sm" data-act="diag-dismiss" data-n="' + esc(c.name) + '">Dismiss</button>' : '') + '</div>';
  }
  function updateDiag(c) {
    var el = document.getElementById('ch-diag');
    if (el && S.sel === c.name && S.tab === 'logs') el.innerHTML = diagBox(c);
  }
  setInterval(function () {
    if (!S.follow || document.hidden || S.tab !== 'logs' || !S.sel) return;
    loadLogs(S.sel, true);
  }, 3000);
  // after a start: if the container is down again a few seconds later, keep the reason on screen
  function watchStart(c, startErr) {
    if (startErr) { failedStart(c, startErr); return; }
    setTimeout(function () {
      api('diag', { name: c.name }).done(function (r) {
        var d = r.diag;
        if (d && (d.restarting || (!d.running && (d.exit !== 0 || d.error || d.oom)))) failedStart(c, '', d);
      });
    }, 5000);
  }
  function failedStart(c, msg, d) {
    S.failed[c.name] = { msg: msg || '', at: Date.now() };
    if (d) { S.diag = d; S.diagFor = c.name; }
    if (d && d.restarting) S.follow = true;
    toast(c.name + (d && d.restarting ? ' keeps restarting' : ' stopped right after starting') + ' – the log stays open in the details panel', true);
    if (S.sel !== c.name) { if (S.tab === 'console') S.consoleFor = ''; }
    S.tab = 'logs'; S.logFor = '';
    openDrawer(c.name);
  }
  function startConsole(c, force) {
    var n = termName(c.name);
    S.consoleFor = c.name;
    $.get('/webGui/include/OpenTerminal.php', { tag: 'docker', name: n, more: c.shell || 'sh' }).always(function () {
      setTimeout(function () {
        var f = document.getElementById('ch-console');
        if (f && S.sel === c.name) f.src = '/logterminal/' + encodeURIComponent(n) + '/' + (force ? '?r=' + Date.now() : '');
      }, 300);
    });
  }
  function openDrawer(n) {
    if (S.sel !== n) { if (S.tab === 'console') S.tab = 'info'; S.consoleFor = ''; }
    S.sel = n;
    renderDrawer(true);
    $('tr.row.sel, .ch-nitem.sel').removeClass('sel');
    $('[data-act=open][data-n="' + cssEsc(n) + '"]').addClass('sel');
  }
  function closeDrawer() {
    S.sel = null; S.consoleFor = '';
    root.classList.remove('ch-open');
    $('#ch-drawer').empty();
    $('tr.row.sel, .ch-nitem.sel').removeClass('sel');
  }
  function cssEsc(s) { return String(s).replace(/["\\]/g, '\\$&'); }
  var logBusy = false;
  function loadLogs(n, quiet) {
    if (logBusy) return;
    logBusy = true;
    api('logs', { name: n, tail: S.tail }).done(function (r) {
      S.log = r.log; S.logFor = n;
      if (r.diag) { S.diag = r.diag; S.diagFor = n; }
      if (S.sel === n && S.tab === 'logs') {
        var c = byName(n);
        if (c) updateDiag(c);
        var el = document.getElementById('ch-log');
        if (el) {
          var b = el.parentNode, atEnd = !quiet || b.scrollHeight - b.scrollTop - b.clientHeight < 40;
          if (el.textContent !== (r.log || 'No output.')) el.textContent = r.log || 'No output.';
          if (atEnd) b.scrollTop = b.scrollHeight;
        }
      }
    }).fail(function (x) { if (!quiet) toast(err(x), true); }).always(function () { logBusy = false; });
  }

  // drag the left edge of the panel to resize it
  (function () {
    var drag = null;
    $(root).on('mousedown', '#ch-resizer', function (ev) {
      ev.preventDefault();
      drag = { x: ev.clientX, w: S.panelW };
      root.classList.add('ch-resizing');
    });
    $(document).on('mousemove', function (ev) {
      if (!drag) return;
      S.panelW = drag.w + (drag.x - ev.clientX);
      applyPanelWidth();
    }).on('mouseup', function () {
      if (!drag) return;
      drag = null;
      root.classList.remove('ch-resizing');
      store.set('panelW', S.panelW);
    });
    $(root).on('keydown', '#ch-resizer', function (ev) {
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      ev.preventDefault();
      S.panelW += ev.key === 'ArrowLeft' ? 40 : -40;
      applyPanelWidth();
      store.set('panelW', S.panelW);
    });
    $(window).on('resize', applyPanelWidth);
  })();

  /* ---------- actions ---------- */
  function act(c, a) {
    return unraid(EVENTS, { action: a, container: c.id }).then(function (r) {
      var res = typeof r === 'string' ? (function () { try { return JSON.parse(r); } catch (e) { return {}; } })() : r;
      var msg = (res && res.success && res.success !== true ? res.success : '') || (res && res.error) || '';
      if (msg) toast(c.name + ': ' + msg, true);
      if (a === 'start' || a === 'restart') watchStart(c, msg);
    }, function (x) {
      if (a === 'start' || a === 'restart') watchStart(c, err(x));
    });
  }
  function seq(list, fn) {
    var p = $.Deferred().resolve().promise();
    list.forEach(function (c) { p = p.then(function () { return fn(c); }); });
    return p;
  }
  function runMany(list, a, label) {
    if (!list.length) return;
    toast(label + ' ' + list.length + ' container' + (list.length > 1 ? 's' : '') + ' …');
    seq(list, function (c) { return act(c, a); }).always(function () { load(); });
  }
  /* ---------- remove containers ---------- */
  // Uses Unraid's own Events.php (remove_container / remove_image), like the Docker tab. Running
  // containers are stopped first so they shut down cleanly. The Unraid template stays, so a
  // container can be added again later (Apps › Previous Apps, or Add Container › template).
  // An image is only removed when no other container uses it any more.
  function eventOk(r) {
    var res = typeof r === 'string' ? (function () { try { return JSON.parse(r); } catch (e) { return {}; } })() : r;
    return res && res.success === true ? '' : String((res && (res.success || res.error)) || 'Unknown error');
  }
  function removeContainers(list) {
    var skipped = list.filter(function (c) { return jobFor(c.name); });
    list = list.filter(function (c) { return !jobFor(c.name); });
    if (!list.length) { toast('Containers that are being updated cannot be removed now', true); return; }
    var many = list.length > 1, what = many ? list.length + ' containers' : list[0].name;
    var running = list.filter(function (c) { return c.running; }).length;
    var names = list.map(function (c) { return esc(c.name); });
    var text = (many ? '<div style="max-height:140px;overflow:auto;margin-bottom:8px">' + names.join(', ') + '</div>' : '') +
      (running ? '<p>' + (running === list.length ? (many ? 'They are' : 'It is') : running + ' of them ' + (running > 1 ? 'are' : 'is')) + ' running and will be stopped first.</p>' : '') +
      (skipped.length ? '<p>' + skipped.length + ' container' + (skipped.length > 1 ? 's are' : ' is') + ' being updated and stay' + (skipped.length > 1 ? '' : 's') + '.</p>' : '') +
      '<p><label><input id="ch-rmimg" type="checkbox" checked style="display:inline;width:auto;height:auto;margin:0 6px 0 0">also remove the image' + (many ? 's' : '') + '</label></p>' +
      '<p style="font-size:12px;opacity:.75">Volumes and appdata are kept. The Unraid template stays, so you can add ' + (many ? 'them' : 'it') + ' again later.</p>';
    var go = function (withImages) { doRemove(list, withImages); };
    if (typeof window.swal === 'function') {
      window.swal({ title: 'Remove ' + what + '?', text: text, html: true, type: 'warning', showCancelButton: true, confirmButtonText: 'Remove', cancelButtonText: 'Cancel', closeOnConfirm: true },
        function (ok) { if (ok) { var img = $('#ch-rmimg').prop('checked'); go(img !== false); } });
    } else if (window.confirm('Remove ' + what + '?\n\nThe image' + (many ? 's are' : ' is') + ' removed too, volumes and appdata are kept.')) go(true);
  }
  function doRemove(list, withImages) {
    var gone = {}, failed = [];
    list.forEach(function (c) { delete S.checked[c.name]; });
    toast('Removing ' + (list.length > 1 ? list.length + ' containers' : list[0].name) + ' …');
    seq(list, function (c) {
      var stop = c.running ? unraid(EVENTS, { action: 'stop', container: c.id }).then(null, function () { return $.Deferred().resolve().promise(); }) : $.Deferred().resolve().promise();
      return stop.then(function () {
        return unraid(EVENTS, { action: 'remove_container', container: c.id, name: c.name }).then(function (r) {
          var e = eventOk(r);
          if (e) failed.push(c.name + ': ' + e); else gone[c.name] = c;
        }, function (x) { failed.push(c.name + ': ' + err(x)); });
      });
    }).then(function () {
      var removed = Object.keys(gone);
      if (!withImages || !removed.length) return removed;
      // images still used by a container that stays are left alone
      var used = {};
      S.data.containers.forEach(function (x) { if (!gone[x.name] && x.image_id) used[x.image_id] = 1; });
      var imgs = [];
      removed.forEach(function (n) { var id = gone[n].image_id; if (id && !used[id] && imgs.indexOf(id) < 0) imgs.push(id); });
      return seq(imgs, function (id) {
        return unraid(EVENTS, { action: 'remove_image', image: id }).then(function (r) {
          var e = eventOk(r); if (e) failed.push('Image ' + id.replace(/^sha256:/, '').slice(0, 12) + ': ' + e);
        }, function (x) { failed.push('Image: ' + err(x)); });
      }).then(function () { return removed; });
    }).then(function (removed) {
      if (S.sel && gone[S.sel]) closeDrawer();
      // take them out of their folders, so a new container with the same name does not land there by surprise
      var inFolder = removed.filter(function (n) { return (S.data.folders || []).some(function (f) { return (f.containers || []).indexOf(n) >= 0; }); });
      var done = inFolder.length ? apiPost('folder_move', { names: inFolder, folder: '' }) : $.Deferred().resolve().promise();
      return done.then(null, function () { return $.Deferred().resolve().promise(); }).then(function () {
        if (removed.length) toast((removed.length > 1 ? removed.length + ' containers' : removed[0]) + ' removed' + (withImages ? ' (with image' + (removed.length > 1 ? 's' : '') + ')' : ''));
        if (failed.length) toast('Not removed – ' + failed.join(' · '), true);
      });
    }).always(function () { load(); });
  }

  /* ---------- updates in the background (task window + tray at the bottom) ---------- */
  // Unraid 7.4+ has its own task tray: there openDocker() can be minimized and recalled natively.
  // On older versions the update window is a modal that blocks the page until it is done, so
  // Container Hub runs the same Unraid command itself and shows it in a window that can be
  // minimized to a tab at the bottom of the screen. Several updates are queued and run one
  // after the other (Unraid allows only one update_container at a time).
  var STARTCMD = '/webGui/include/StartCommand.php';
  var nativeTray = typeof window.createTask === 'function';
  var T = { jobs: [], view: null, seq: 0, nchan: false, poll: null };
  var tasksEl = null;

  function ownTasks() { return !nativeTray && typeof window.nchan_docker !== 'undefined' && window.nchan_docker && typeof window.nchan_docker.start === 'function'; }
  function jobById(id) { return T.jobs.filter(function (j) { return j.id === id; })[0]; }
  function curJob() { return T.jobs.filter(function (j) { return j.state === 'running' || j.state === 'waiting'; })[0]; }
  function saveJobs() {
    try {
      sessionStorage.setItem('ch-jobs', JSON.stringify(T.jobs.filter(function (j) { return j.state !== 'done'; })
        .map(function (j) { return { names: j.names, title: j.title, cmd: j.cmd, state: j.state }; })));
    } catch (e) {}
  }
  function tasksShell() {
    if (tasksEl) return tasksEl;
    tasksEl = document.createElement('div');
    tasksEl.className = 'ch-tasks ' + (root.classList.contains('ch-dark') ? 'ch-dark' : 'ch-light');
    tasksEl.innerHTML =
      '<div class="ch-tw" role="dialog" aria-label="Container update" hidden>' +
        '<div class="ch-tw-head"><span class="ch-tw-title"></span><span class="ch-tw-state"></span>' +
          '<button type="button" class="ch-tw-x" data-tact="min" title="Minimize – keeps running in the background">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M5 18h14"/></svg></button>' +
        '</div>' +
        '<div class="ch-tw-body"></div>' +
        '<div class="ch-tw-foot"><span class="ch-tw-note ch-muted"></span><span class="ch-grow"></span>' +
          '<button type="button" class="ch-tbtn" data-tact="min">Run in background</button>' +
          '<button type="button" class="ch-tbtn pri" data-tact="dismiss">Close</button></div>' +
      '</div>' +
      '<div class="ch-tray" role="toolbar" aria-label="Container updates"></div>';
    document.body.appendChild(tasksEl);
    $(tasksEl).on('click', '[data-tact]', function () {
      var a = $(this).data('tact'), id = +$(this).data('tid') || T.view;
      if (a === 'min') showJob(null);
      else if (a === 'show') showJob(T.view === id && !$(tasksEl).find('.ch-tw').prop('hidden') ? null : id);
      else if (a === 'dismiss') dismissJob(id);
    });
    return tasksEl;
  }
  function stateLabel(j) {
    return { queued: 'Queued', waiting: 'Waiting for another Docker task', running: 'In progress', done: 'Finished' }[j.state];
  }
  function renderTasks() {
    var el = tasksShell(), w = $(el).find('.ch-tw'), j = T.view != null ? jobById(T.view) : null;
    $(el).find('.ch-tray').html(T.jobs.map(function (x) {
      var icon = x.state === 'done' ? '<span class="ch-tt-ok">&#10003;</span>' : x.state === 'queued' ? '<span class="ch-tt-q">&hellip;</span>' : '<span class="ch-tt-spin"></span>';
      return '<span class="ch-ttab s-' + x.state + (T.view === x.id && j ? ' on' : '') + '">' +
        '<button type="button" class="ch-tt-main" data-tact="show" data-tid="' + x.id + '" title="' + esc(x.title + ' – ' + stateLabel(x)) + '">' + icon + '<span class="t">' + esc(x.title) + '</span></button>' +
        (x.state === 'done' || x.state === 'queued' ? '<button type="button" class="ch-tt-x" data-tact="dismiss" data-tid="' + x.id + '" title="' + (x.state === 'queued' ? 'Cancel' : 'Remove') + '">×</button>' : '') +
        '</span>';
    }).join(''));
    document.body.classList.toggle('ch-has-tray', T.jobs.length > 0);
    syncQueueButtons();
    if (!j) { w.prop('hidden', true); return; }
    w.prop('hidden', false).attr('data-state', j.state);
    w.find('.ch-tw-title').text(j.title);
    w.find('.ch-tw-state').text(stateLabel(j));
    var body = w.find('.ch-tw-body')[0];
    $(body).children().each(function () { this.hidden = this !== j.log; });
    var queued = T.jobs.filter(function (x) { return x.state === 'queued'; }).length;
    w.find('.ch-tw-note').text(j.state === 'queued' ? 'Starts when the current update is finished.' : queued ? queued + ' more update' + (queued > 1 ? 's' : '') + ' queued' : '');
    w.find('[data-tact=dismiss]').text(j.state === 'queued' ? 'Cancel' : 'Close').prop('hidden', j.state === 'running' || j.state === 'waiting');
    w.find('.ch-tbtn[data-tact=min]').prop('hidden', j.state === 'done');
  }
  // the Update buttons in the list and details panel show the queue state, so redraw them when it changes
  var queueSig = '';
  function syncQueueButtons() {
    var sig = T.jobs.map(function (j) { return j.names.join('*') + ':' + j.state + (j.refreshing ? '+' : ''); }).join('|');
    if (sig === queueSig) return;
    queueSig = sig;
    if (S.data) render();
  }
  function showJob(id) {
    T.view = id;
    renderTasks();
    if (id != null) { var b = $(tasksEl).find('.ch-tw-body')[0]; b.scrollTop = b.scrollHeight; }
  }
  function dismissJob(id) {
    var j = jobById(id);
    if (!j || j.state === 'running' || j.state === 'waiting') { showJob(null); return; }
    T.jobs = T.jobs.filter(function (x) { return x !== j; });
    if (j.log && j.log.parentNode) j.log.parentNode.removeChild(j.log);
    if (T.view === id) T.view = null;
    saveJobs();
    renderTasks();
  }
  function addJob(names, state) {
    var j = {
      id: ++T.seq, names: names, state: state || 'queued',
      title: names.length > 1 ? 'Updating ' + names.length + ' containers' : 'Updating ' + names[0],
      cmd: 'update_container ' + names.map(encodeURIComponent).join('*'),
      log: document.createElement('pre')
    };
    j.log.className = 'ch-tw-log';
    tasksShell().querySelector('.ch-tw-body').appendChild(j.log);
    T.jobs.push(j);
    return j;
  }
  function nchan(on) {
    if (on === T.nchan) return;
    T.nchan = on;
    try { if (on) window.nchan_docker.start(); else window.nchan_docker.stop(); } catch (e) {}
  }
  function nextJob() {
    if (curJob()) return;
    var j = T.jobs.filter(function (x) { return x.state === 'queued'; })[0];
    if (!j) { setTimeout(function () { if (!curJob()) nchan(false); }, 2000); return; }
    startJob(j);
  }
  // Unraid's /sub/docker handler writes into pre#swaltext and the last .logLine on the page,
  // so the running job's log gets that id and moves to the end of the window body.
  function bindLog(j) {
    $('#swaltext').removeAttr('id');
    j.log.id = 'swaltext';
    j.log.parentNode.appendChild(j.log);
  }
  function startJob(j) {
    j.state = 'waiting';
    bindLog(j);
    nchan(true);
    saveJobs();
    renderTasks();
    unraid(STARTCMD, { cmd: j.cmd, start: 0 }).done(function (pid) {
      if (+$.trim(pid) > 0) { j.state = 'running'; saveJobs(); renderTasks(); }
      watchJob(j); // pid 0: another update_container is still running – wait for it, then try again
    }).fail(function () { watchJob(j); });
  }
  function watchJob(j) {
    clearTimeout(T.poll);
    T.poll = setTimeout(function () {
      unraid(STARTCMD, { cmd: j.cmd, pid: 1 }).done(function (pid) {
        var busy = +$.trim(pid) > 0;
        if (j.state === 'waiting') { if (busy) watchJob(j); else startJob(j); return; }
        if (busy) { watchJob(j); return; }
        finishJob(j);
      }).fail(function () { watchJob(j); });
    }, j.state === 'waiting' ? 3000 : 2000);
  }
  function finishJob(j) {
    j.state = 'done';
    j.refreshing = Date.now();
    if (j.log.id === 'swaltext') j.log.removeAttribute('id');
    saveJobs();
    renderTasks();
    toast((j.names.length > 1 ? j.names.length + ' containers' : j.names[0]) + ' updated');
    load();
    nextJob();
  }
  function update(names) {
    if (!names.length) return;
    if (ownTasks()) {
      var had = names.length;
      names = names.filter(function (n) { return !jobFor(n); });
      if (!names.length) { toast(had > 1 ? 'These containers are already in the update queue' : 'Already in the update queue'); return; }
    }
    if (!ownTasks()) {
      if (typeof window.openDocker !== 'function') { location.href = '/Docker'; return; }
      window.openDocker('update_container ' + names.map(encodeURIComponent).join('*'), names.length > 1 ? 'Updating ' + names.length + ' containers' : 'Updating ' + names[0], '', 'chReload');
      return;
    }
    var busy = !!curJob(), j = addJob(names);
    if (busy) { toast('Queued: ' + j.title.replace(/^Updating /, '')); renderTasks(); }
    else { T.view = j.id; nextJob(); }
    saveJobs();
  }
  // after leaving and coming back to the Docker page: pick up running and queued updates again
  function resumeJobs() {
    if (!ownTasks()) return;
    var saved = [];
    try { saved = JSON.parse(sessionStorage.getItem('ch-jobs') || '[]') || []; } catch (e) {}
    if (!saved.length) return;
    saved.forEach(function (s) {
      if (!s || !s.names || !s.names.length) return;
      var j = addJob(s.names, s.state === 'running' ? 'running' : 'queued');
      if (j.state === 'running') {
        j.log.innerHTML = '<p class="ch-muted">The page was reloaded – output continues from here.</p><p class="logLine"></p>';
        bindLog(j);
        nchan(true);
        watchJob(j);
      }
    });
    renderTasks();
    nextJob();
  }
  $(window).on('beforeunload', function () {
    // queued updates are started from this page; running ones continue on the server
    if (T.jobs.some(function (j) { return j.state === 'queued'; })) return 'Queued container updates start only while this page is open.';
  });
  // same command as Unraid's "force update": pull the tag again and recreate, even when no newer image is known
  function forceUpdate(names) {
    if (!names.length) { toast('Force update works only for containers with an Unraid template'); return; }
    var what = names.length > 1 ? names.length + ' containers' : names[0];
    var text = 'The image is pulled again and ' + (names.length > 1 ? 'the containers are' : 'the container is') + ' recreated, even if no newer version was found.';
    if (typeof window.swal === 'function') {
      window.swal({ title: 'Force update ' + what + '?', text: text, type: 'warning', showCancelButton: true, confirmButtonText: 'Force update', cancelButtonText: 'Cancel', closeOnConfirm: true },
        function (ok) { if (ok) update(names); });
    } else if (window.confirm('Force update ' + what + '?\n\n' + text)) update(names);
  }
  window.chReload = function () { load(); };
  function groupByKey(k) { return groups().filter(function (x) { return x.key === k; })[0]; }

  $(root).on('click', '[data-act]', function (ev) {
    var el = $(this), a = el.data('act'), n = el.data('n') != null ? String(el.data('n')) : '', c = n ? byName(n) : null;
    if (a === 'noop') { ev.stopPropagation(); return; }
    if (a === 'check' || a === 'check-all' || a === 'autostart' || a === 'icon-setting' || a === 'tail' || a === 'follow' || a === 'group' || a === 'folder-set' || a === 'bulk-folder') { ev.stopPropagation(); return; }
    switch (a) {
      case 'view': S.view = el.data('v'); store.set('view', S.view); if (S.view === 'logos') S.icons = null; render(); break;
      case 'kpi': S.view = 'list'; store.set('view', 'list'); S.filter = S.filter === el.data('f') ? 'all' : el.data('f'); render(); break;
      case 'filter': S.filter = el.data('f'); render(); break;
      case 'sort': var k = el.data('k'); S.sort = [k, S.sort[0] === k ? -S.sort[1] : 1]; store.set('sort', S.sort); render(); break;
      case 'toggle':
        ev.stopPropagation();
        var g = String(el.data('g')), gr = groupByKey(g);
        S.collapsed[g] = !(gr && isCollapsed(gr)); store.set('collapsed', S.collapsed); render(); break;
      case 'expand-all': case 'collapse-all':
        groups().forEach(function (x) { S.collapsed[x.key] = a === 'collapse-all'; }); store.set('collapsed', S.collapsed); render(); break;
      case 'group-start': case 'group-stop': case 'group-update':
        ev.stopPropagation();
        var gs = groupByKey(String(el.data('g')));
        if (!gs) break;
        if (a === 'group-start') runMany(gs.items.filter(function (x) { return !x.running; }), 'start', 'Starting');
        else if (a === 'group-stop') runMany(gs.items.filter(function (x) { return x.running; }), 'stop', 'Stopping');
        else update(gs.items.filter(canUpdate).map(function (x) { return x.name; }));
        break;
      case 'open':
        if (!n) break;
        if (el.data('t') && S.sel !== n) { S.tab = el.data('t'); S.consoleFor = ''; S.logFor = ''; }
        if (el.data('t') === 'logs' && c && c.state === 'restarting') S.follow = true;
        openDrawer(n);
        break;
      case 'diag-dismiss': if (n) { delete S.failed[n]; renderDrawer(false); } break;
      case 'close': closeDrawer(); break;
      case 'dtab': S.tab = el.data('t'); if (S.tab !== 'console') S.consoleFor = ''; renderDrawer(false); break;
      case 'do':
        ev.stopPropagation();
        if (!c) break;
        el.prop('disabled', true);
        act(c, el.data('a')).always(function () { load(); });
        break;
      case 'restart-tree':
        var deps = S.data.containers.filter(function (x) { return x.netmode === 'container:' + n && x.running; });
        toast('Restarting ' + n + ' and ' + deps.length + ' dependent container' + (deps.length === 1 ? '' : 's') + ' …');
        act(c, 'restart').then(function () { return seq(deps, function (d) { return act(d, 'restart'); }); }).always(function () { load(); });
        break;
      case 'bulk':
        var sel = S.data.containers.filter(function (x) { return S.checked[x.name]; }), ba = el.data('a');
        if (ba === 'update') update(sel.filter(canUpdate).map(function (x) { return x.name; }));
        else if (ba === 'force') forceUpdate(sel.filter(function (x) { return canForce(x) && !jobFor(x.name); }).map(function (x) { return x.name; }));
        else if (ba === 'remove') removeContainers(sel);
        else runMany(sel.filter(function (x) { return ba === 'start' ? !x.running : x.running; }), ba, { start: 'Starting', stop: 'Stopping', restart: 'Restarting' }[ba]);
        break;
      case 'uncheck': S.checked = {}; render(); break;
      case 'folder-create':
        var box = el.closest('.ch-newfolder'), inp = box.find('input'), nm = $.trim(inp.val());
        if (!nm) { inp.focus(); break; }
        if (el.closest('.ch-bulk').length) S.checked = {};
        moveToFolder(JSON.parse(inp.attr('data-names') || '[]'), '', nm);
        break;
      case 'folder-cancel':
        render();
        break;
      case 'remove': ev.stopPropagation(); if (c) removeContainers([c]); break;
      case 'update': ev.stopPropagation(); if (c && !jobFor(c.name)) update([c.name]); break;
      case 'force': ev.stopPropagation(); if (c && canForce(c) && !jobFor(c.name)) forceUpdate([c.name]); break;
      case 'update-all': update(S.data.containers.filter(canUpdate).map(function (x) { return x.name; })); break;
      case 'console-window': if (c && typeof window.openTerminal === 'function') window.openTerminal('docker', c.name, c.shell || 'sh'); break;
      case 'console-reconnect': if (c) startConsole(c, true); break;
      case 'fulllog': if (c && typeof window.openTerminal === 'function') window.openTerminal('docker', c.name, '.log'); break;
      case 'edit': if (c && c.template) location.href = '/Docker/UpdateContainer?xmlTemplate=edit:' + encodeURIComponent(c.template) + (el.data('a') === 'text' ? '#text' : ''); break;
      case 'logs': if (c) { S.logFor = ''; renderDrawer(false); } break;
      case 'icon-scan':
        S.busy = true; render();
        apiPost('icons_scan', { force: 1 }).done(function (r) {
          var x = r.result || {};
          toast(x.busy ? 'A search is already running' : 'Checked ' + (x.checked || 0) + ': ' + (x.applied || 0) + ' applied, ' + (x.review || 0) + ' to check, ' + (x.none || 0) + ' without match');
        }).fail(function (x) { toast(err(x), true); }).always(function () { S.busy = false; S.icons = null; load(); });
        break;
      case 'icon-apply':
        el.prop('disabled', true);
        apiPost('icon_apply', { name: n, url: el.data('u'), source: el.data('s') }).done(function (r) { toast(r.message); })
          .fail(function (x) { toast(err(x), true); }).always(function () { S.icons = null; load(); });
        break;
      case 'icon-url':
        var u = $.trim(el.siblings('input').val());
        if (!u) { el.siblings('input').focus(); break; }
        apiPost('icon_apply', { name: n, url: u, source: 'manual' }).done(function (r) { toast(r.message); })
          .fail(function (x) { toast(err(x), true); }).always(function () { S.icons = null; load(); });
        break;
      case 'gal-open':
        var gf = el.data('fid') != null ? String(el.data('fid')) : null;
        var gfo = gf != null && (S.data.folders || []).filter(function (x) { return x.id === gf; })[0];
        openGallery(gf != null ? { fid: gf, label: 'folder ' + (gfo ? gfo.name : gf) } : { name: n, label: n });
        break;
      case 'ficon-url':
        var fu = $.trim(el.siblings('input').val());
        if (!fu) { el.siblings('input').focus(); break; }
        setFolderIcon(String(el.data('fid')), fu);
        break;
      case 'fold-new':
        var fn = $.trim($('#ch-fnew').val());
        if (!fn) { $('#ch-fnew').focus(); break; }
        folderApi('folder_create', { name: fn });
        break;
      case 'fold-edit':
        ev.stopPropagation();
        S.view = 'folders'; store.set('view', S.view); render();
        var fr = $('.ch-frow[data-fid="' + String(el.data('fid')).replace(/"/g, '') + '"]');
        if (fr.length) { fr[0].scrollIntoView({ block: 'center' }); fr.addClass('ch-flash').find('[data-act=fold-name]').focus(); }
        break;
      case 'fold-up': case 'fold-down':
        var ids = (S.data.folders || []).map(function (x) { return x.id; }), fi = ids.indexOf(String(el.data('fid'))), to = fi + (a === 'fold-up' ? -1 : 1);
        if (fi < 0 || to < 0 || to >= ids.length) break;
        ids.splice(to, 0, ids.splice(fi, 1)[0]);
        // show the new order right away
        S.data.folders.splice(to, 0, S.data.folders.splice(fi, 1)[0]);
        render();
        apiPost('folder_order', { ids: ids }).fail(function (x) { toast(err(x), true); }).always(function () { load(); });
        break;
      case 'fold-del':
        var fd = folderById(String(el.data('fid')));
        if (!fd) break;
        confirmBox('Delete folder ' + fd.name + '?', fd.containers.length
          ? 'The ' + fd.containers.length + ' container' + (fd.containers.length === 1 ? '' : 's') + ' in it stay as they are and are just in no folder afterwards.'
          : 'The folder is empty.', 'Delete', function () { folderApi('folder_delete', { folder: fd.id }); });
        break;
      case 'fold-out':
        moveToFolder([n], '');
        break;
      case 'fold-import':
        confirmBox('Take over the Folder View folders again?', 'The folders in Container Hub are replaced by the ones Folder View has now. A backup of the current folders is kept (folders-before-import.json).',
          'Take over', function () { folderApi('folder_import', {}); });
        break;
      case 'ficon-set':
        setFolderIcon(String(el.data('fid')), String(el.data('u') || ''));
        break;
      case 'icon-reset':
        apiPost('icon_reset', { name: n }).done(function (r) { toast(r.message); }).fail(function (x) { toast(err(x), true); }).always(function () { S.icons = null; load(); });
        break;
    }
  });
  $(root).on('change', '[data-act]', function () {
    var el = $(this), a = el.data('act'), n = el.data('n') != null ? String(el.data('n')) : '';
    if (a === 'check') { S.checked[n] = this.checked; render(); }
    else if (a === 'check-all') {
      var on = this.checked;
      S.data.containers.filter(function (c) { return matches(c) && passFilter(c); }).forEach(function (c) { S.checked[c.name] = on; });
      render();
    }
    else if (a === 'group') { S.group = this.value; store.set('group', S.group); render(); }
    else if (a === 'folder-set' || a === 'bulk-folder') {
      var names = a === 'folder-set' ? [n] : S.data.containers.filter(function (x) { return S.checked[x.name]; }).map(function (x) { return x.name; });
      if (this.value === '+') {
        var pk = el.closest('.ch-folderpick');
        el.prop('hidden', true);
        pk.find('.ch-newfolder').prop('hidden', false).find('input').attr('data-names', JSON.stringify(names)).val('').focus();
      } else if (this.value !== '~') {
        if (a === 'bulk-folder') S.checked = {};
        moveToFolder(names, this.value);
      }
    }
    else if (a === 'fold-name' || a === 'fold-regex') {
      var ff = folderById(String(el.data('fid'))), key = a === 'fold-name' ? 'name' : 'regex', val = $.trim(this.value);
      if (!ff || val === ff[key]) return;
      if (key === 'name' && !val) { this.value = ff.name; return; }
      var pp = { folder: ff.id }; pp[key] = val;
      folderApi('folder_update', pp);
    }
    else if (a === 'tail') { S.tail = +this.value; S.logFor = ''; renderDrawer(false); }
    else if (a === 'follow') { S.follow = this.checked; if (S.follow && S.sel) loadLogs(S.sel, true); }
    else if (a === 'autostart') {
      var c = byName(n), on2 = this.checked;
      unraid(UPDCFG, { action: 'autostart', container: encodeURIComponent(n), auto: on2 ? 'true' : 'false', wait: c ? c.wait : '' })
        .done(function () { toast('Autostart for ' + n + (on2 ? ' enabled' : ' disabled')); }).fail(function (x) { toast(err(x), true); }).always(function () { load(); });
    } else if (a === 'icon-setting') {
      var p = {}; p[el.data('k')] = this.checked ? '1' : '0';
      apiPost('settings', p).done(function (r) { S.iconSettings = r.settings; }).fail(function (x) { toast(err(x), true); });
    }
  });
  $(root).on('input', '#ch-q', function () { S.q = $.trim(this.value).toLowerCase(); render(); });
  $(root).on('keydown', '.ch-urlin input', function (ev) { if (ev.key === 'Enter') $(this).siblings('[data-act=icon-url],[data-act=ficon-url]').click(); });
  $(root).on('keydown', '.ch-fedit', function (ev) {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    if (this.id === 'ch-fnew') $(root).find('[data-act=fold-new]').click();
    else this.blur();
  });
  $(root).on('keydown', '.ch-newfolder input', function (ev) {
    if (ev.key === 'Enter') { ev.preventDefault(); $(this).siblings('[data-act=folder-create]').click(); }
    else if (ev.key === 'Escape') { ev.stopPropagation(); $(this).siblings('[data-act=folder-cancel]').click(); }
  });

  // drag rows onto a folder header (or "Not in a folder"); checked rows move together
  $(root).on('dragstart', 'tr.row[draggable]', function (ev) {
    var n = String($(this).data('n'));
    var names = S.checked[n] ? Object.keys(S.checked).filter(function (k) { return S.checked[k]; }) : [n];
    S.drag = names;
    var dt = ev.originalEvent.dataTransfer;
    dt.effectAllowed = 'move';
    try { dt.setData('text/plain', names.join(', ')); } catch (e) {}
    $(this).addClass('ch-dragging');
    root.classList.add('ch-dnd');
  });
  $(root).on('dragend', 'tr.row[draggable]', function () {
    S.drag = null;
    $(this).removeClass('ch-dragging');
    $('.ch-drop').removeClass('ch-drop');
    root.classList.remove('ch-dnd');
  });
  $(root).on('dragover', 'tbody.grp[data-fid]', function (ev) {
    if (!S.drag) return;
    ev.preventDefault();
    ev.originalEvent.dataTransfer.dropEffect = 'move';
    if (!this.classList.contains('ch-drop')) { $('.ch-drop').removeClass('ch-drop'); this.classList.add('ch-drop'); }
  });
  $(root).on('dragleave', 'tbody.grp[data-fid]', function (ev) {
    if (!this.contains(ev.originalEvent.relatedTarget)) this.classList.remove('ch-drop');
  });
  $(root).on('drop', 'tbody.grp[data-fid]', function (ev) {
    if (!S.drag) return;
    ev.preventDefault();
    var names = S.drag;
    S.drag = null;
    $('.ch-drop').removeClass('ch-drop');
    root.classList.remove('ch-dnd');
    moveToFolder(names, String($(this).attr('data-fid')));
  });
  $(document).on('keydown', function (ev) {
    if (ev.key === 'Escape' && tasksEl && T.view != null) { showJob(null); return; }
    if (ev.key === 'Escape' && S.sel && S.tab !== 'console') closeDrawer();
  });

  /* ---------- data loading ---------- */
  var loading = false;
  function load() {
    if (loading) return;
    loading = true;
    var t0 = Date.now();
    api('state').done(function (r) {
      S.data = r;
      T.jobs.forEach(function (j) { if (j.refreshing && j.refreshing <= t0) j.refreshing = 0; });
      queueSig = '';
      S.data.networks = r.networks || {};
      if (S.view === 'logos') { loadIcons(); }
      render();
    }).fail(function (x) {
      if (!S.data) $('#ch-body').html('<div class="ch-empty">Could not load containers: ' + esc(err(x)) + '</div>');
    }).always(function () { loading = false; });
  }
  function loadStats() {
    api('stats').done(function (r) {
      S.stats = r.stats || {};
      Object.keys(S.stats).forEach(function (n) {
        var h = S.hist[n] = S.hist[n] || [];
        h.push(S.stats[n].cpu);
        if (h.length > 30) h.shift();
      });
      render();
    });
  }
  function busyUi() {
    var a = document.activeElement;
    return $('#ch-q').is(':focus') || (a && (a.tagName === 'SELECT' || $(a).closest('.ch-newfolder, .ch-urlin').length || $(a).is('.ch-fedit'))) || root.classList.contains('ch-resizing') || !!S.drag;
  }
  /* ---------- inside the Docker tab: Container Hub replaces the classic list ---------- */
  // Unraid stacks all pages of the Docker menu in one .content box (or shows them as
  // tabs). Container Hub sits first; the classic "Docker Containers" section stays in the
  // page (Unraid's own scripts keep working) and can be switched back to.
  function embedInDockerTab() {
    var content = root.parentNode;
    if (!content || !/^\/Docker\/?$/.test(location.pathname)) return;
    var table = document.getElementById('docker_containers');
    if (!table) return;
    var top = table;
    while (top.parentNode && top.parentNode !== content) top = top.parentNode;
    if (top.parentNode !== content) return; // tabbed view: the classic list has its own tab
    var kids = Array.prototype.slice.call(content.children);
    var isTitle = function (el) { return el.classList && el.classList.contains('title'); };
    var at = kids.indexOf(top), start = at;
    while (start > 0 && !isTitle(kids[start])) start--;
    if (!isTitle(kids[start])) return;
    var classic = [];
    for (var i = start; i < kids.length && (i === start || !isTitle(kids[i])); i++) classic.push(kids[i]);
    var ownTitle = null;
    for (var j = kids.indexOf(root) - 1; j >= 0; j--) { if (isTitle(kids[j])) { ownTitle = kids[j]; break; } }
    var hub = ownTitle ? [ownTitle, root] : [root];

    function slot(title) { return title && (title.querySelector('.right') || title); }
    function addSwitch(title, label, toClassic) {
      var s = slot(title);
      if (!s || s.querySelector('.ch-switch')) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ch-switch';
      b.textContent = label;
      b.addEventListener('click', function () { show(toClassic); });
      s.appendChild(b);
    }
    function show(classicView, initial) {
      if (!initial) store.set('classic', classicView);
      classic.forEach(function (el) { el.style.display = classicView ? '' : 'none'; });
      hub.forEach(function (el) { el.style.display = classicView ? 'none' : ''; });
      // the classic table sizes its columns when it becomes visible
      if (classicView) $(window).trigger('resize');
      else if (!initial) load();
    }
    addSwitch(ownTitle, 'Classic view', true);
    addSwitch(classic[0], 'Container Hub', false);
    show(store.get('classic', false), true);
  }

  // the classic section comes after this page in the document, so wait until it is parsed
  $(embedInDockerTab);
  renderShell();
  load();
  loadStats();
  resumeJobs();
  setInterval(function () { if (!document.hidden && !busyUi()) load(); }, 10000);
  setInterval(function () { if (!document.hidden && !busyUi()) loadStats(); }, 15000);
})();
