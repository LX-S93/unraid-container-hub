/* Container Hub – "Edit as text" for Unraid's Add/Update Container page.
 * Shows all paths, ports, variables, labels and devices of the template form as plain text,
 * docker-run style, and writes the edited text back into the form. Nothing is saved until
 * Unraid's own "Apply" runs, so templates and container creation stay Unraid's own.
 */
(function ($) {
  'use strict';
  if (!$ || window.chEditText) return;
  window.chEditText = true;

  var PATH_MODES = ['rw', 'ro', 'rw,slave', 'ro,slave', 'rw,shared', 'ro,shared'];
  var FIELDS = ['Name', 'Target', 'Default', 'Mode', 'Description', 'Type', 'Display', 'Required', 'Mask'];

  function form() { return $('#configLocation').closest('form'); }

  // ---- read the current form --------------------------------------------------------------
  function readEntries() {
    var list = [];
    form().find('[id^=ConfigNum]').each(function () {
      var box = $(this);
      // Unraid's edit dialog nests a fresh ConfigNum div inside the old one: only use the innermost
      if (box.find('[id^=ConfigNum]').length) return;
      var e = { el: box };
      FIELDS.forEach(function (f) { e[f] = String(box.find('input[name="conf' + f + '[]"]').val() || ''); });
      e.Value = String(box.find('[name="confValue[]"]').val() || '');
      list.push(e);
    });
    return list;
  }

  function keyOf(e) {
    switch (e.Type) {
      case 'Port': return 'Port:' + e.Target + '/' + (e.Mode || 'tcp').toLowerCase();
      case 'Device': return 'Device:' + (e.Value || e.Target);
      default: return e.Type + ':' + e.Target;
    }
  }

  function lineOf(e) {
    switch (e.Type) {
      case 'Variable': return '-e ' + e.Target + '=' + e.Value;
      case 'Label': return '-l ' + e.Target + '=' + e.Value;
      case 'Path': return '-v ' + e.Value + ':' + e.Target + (e.Mode && e.Mode !== 'rw' ? ':' + e.Mode : '');
      case 'Port': return '-p ' + e.Value + ':' + e.Target + ((e.Mode || 'tcp').toLowerCase() === 'udp' ? '/udp' : '');
      case 'Device': return '--device ' + (e.Value || e.Target);
    }
    return null;
  }

  function defaultName(e) {
    if (e.Type === 'Variable' || e.Type === 'Label') return e.Target;
    if (e.Type === 'Path') return 'Path ' + e.Target;
    if (e.Type === 'Port') return 'Port ' + e.Target;
    return 'Device ' + e.Value;
  }

  var SECTIONS = [['Variable', 'Variables'], ['Path', 'Paths'], ['Port', 'Ports'], ['Label', 'Labels'], ['Device', 'Devices']];

  function toText(list) {
    var out = [
      '# One setting per line. Lines starting with # are ignored.',
      '#   -e KEY=value            variable (a plain KEY=value line works too)',
      '#   -v /mnt/host:/container[:ro]   path',
      '#   -p 8080:80[/udp]        port (host:container)',
      '#   -l key=value            label',
      '#   --device /dev/xyz       device',
      '#   #: Display name         optional, names the next line',
      '# Delete a line to remove the setting, add a line to add one.'
    ];
    SECTIONS.forEach(function (s) {
      var items = list.filter(function (e) { return e.Type === s[0]; });
      if (!items.length) return;
      out.push('', '# ' + s[1]);
      items.forEach(function (e) {
        var l = lineOf(e);
        if (l === null) return;
        if (e.Name && e.Name !== defaultName(e) && !/^Host (Path|Port|Key|Variable|Label|Device) \d+$/.test(e.Name)) out.push('#: ' + e.Name);
        out.push(l);
      });
    });
    return out.join('\n') + '\n';
  }

  // ---- parse the text -----------------------------------------------------------------------
  function parse(text) {
    var res = [], errors = [], name = '';
    text.replace(/\r/g, '').split('\n').forEach(function (raw, i) {
      var line = raw.replace(/^\s+/, '').replace(/\s+$/, '');
      if (!line) return;
      if (line.indexOf('#:') === 0) { name = line.slice(2).trim(); return; }
      if (line.charAt(0) === '#') return;
      var m, e = null;
      if ((m = /^(-e|--env)(?:\s+|=)(.*)$/.exec(line))) e = kv('Variable', m[2]);
      else if ((m = /^(-l|--label)(?:\s+|=)(.*)$/.exec(line))) e = kv('Label', m[2]);
      else if ((m = /^(-v|--volume)(?:\s+|=)(.*)$/.exec(line))) e = path(m[2]);
      else if ((m = /^(-p|--publish)(?:\s+|=)(.*)$/.exec(line))) e = port(m[2]);
      else if ((m = /^--device(?:\s+|=)(.*)$/.exec(line))) e = { Type: 'Device', Value: unq(m[1]), Target: unq(m[1]) };
      else if (/^[A-Za-z_][A-Za-z0-9_.\-]*=/.test(line)) e = kv('Variable', line.replace(/^export\s+/, ''));
      else if (/^export\s+[A-Za-z_]/.test(line)) e = kv('Variable', line.replace(/^export\s+/, ''));
      if (!e || e.error) { errors.push('Line ' + (i + 1) + ': ' + (e && e.error ? e.error : 'not understood') + ' – "' + line + '"'); name = ''; return; }
      if (name) e.Name = name;
      name = '';
      e.line = i + 1;
      res.push(e);
    });
    // a key given twice (e.g. a .env added at the end): the last line wins
    var last = {};
    res.forEach(function (e, i) { if (e.Type === 'Variable' || e.Type === 'Label') last[e.Type + ':' + e.Target] = i; });
    res = res.filter(function (e, i) { return !(e.Type === 'Variable' || e.Type === 'Label') || last[e.Type + ':' + e.Target] === i; });
    return { list: res, errors: errors };
  }

  // strips one pair of surrounding quotes, so values copied from a shell or .env file work
  function unq(s) {
    s = s.trim();
    if (s.length > 1 && (s[0] === '"' || s[0] === "'") && s[s.length - 1] === s[0]) s = s.slice(1, -1);
    return s;
  }

  function kv(type, s) {
    s = s.replace(/^\s+/, '');
    var q = s.charAt(0) === '"' || s.charAt(0) === "'" ? s.charAt(0) : '';
    if (q && s.slice(-1) === q) s = s.slice(1, -1);
    var p = s.indexOf('=');
    if (p < 1) return { error: 'expected KEY=value' };
    var k = s.slice(0, p).trim();
    if (/\s/.test(k)) return { error: 'the key must not contain spaces' };
    return { Type: type, Target: k, Value: unq(s.slice(p + 1)) };
  }

  function path(s) {
    var parts = unq(s).split(':'), mode = 'rw';
    if (parts.length > 2 && PATH_MODES.indexOf(parts[parts.length - 1]) >= 0) mode = parts.pop();
    if (parts.length < 2) return { error: 'expected /host/path:/container/path' };
    var target = parts.pop(), host = parts.join(':');
    if (!host || !target) return { error: 'expected /host/path:/container/path' };
    return { Type: 'Path', Value: host, Target: target, Mode: mode };
  }

  function port(s) {
    var m = /^(?:([\d.]+|\[[0-9a-f:]+\]):)?(\d*):(\d+)(?:\/(tcp|udp))?$/i.exec(unq(s));
    if (!m) {
      var only = /^(\d+)(?:\/(tcp|udp))?$/i.exec(unq(s));
      if (only) return { Type: 'Port', Value: only[1], Target: only[1], Mode: (only[2] || 'tcp').toLowerCase() };
      return { error: 'expected hostport:containerport, e.g. 8080:80 or 53:53/udp' };
    }
    if (m[1]) return { error: 'binding a port to one IP is not supported by Unraid templates' };
    return { Type: 'Port', Value: m[2], Target: m[3], Mode: (m[4] || 'tcp').toLowerCase() };
  }

  // ---- write back into the form -------------------------------------------------------------
  function setValue(el, v) {
    var f = el.find('[name="confValue[]"]');
    if (f.is('select') && !f.find('option').filter(function () { return this.value === v; }).length) {
      f.append($('<option>').val(v).text(v));
    }
    f.val(v);
  }

  function buttonsHtml(num, hidden) {
    var b = "<button type='button' onclick='editConfigPopup(" + num + ",false)'>Edit</button>" +
      "<button type='button' onclick='removeConfig(" + num + ")'>Remove</button>";
    return "<span class='flex flex-row items-center gap-4'>" + (hidden ? "<span class='advanced'>" + b + '</span>' : b) + '</span>';
  }

  function plan(text) {
    var p = parse(text);
    if (p.errors.length) return p;
    var cur = readEntries(), pool = {}, ch = { add: [], change: [], remove: [], same: 0 };
    cur.forEach(function (e) { (pool[keyOf(e)] = pool[keyOf(e)] || []).push(e); });
    var seen = {};
    p.list.forEach(function (n) {
      var k = keyOf(n);
      if (seen[k] && n.Type === 'Device') p.errors.push('Line ' + n.line + ': ' + k.replace(':', ' ') + ' appears twice');
      seen[k] = true;
      var old = (pool[k] || []).shift();
      if (!old) { ch.add.push(n); return; }
      var diff = old.Value !== n.Value || (n.Mode && old.Mode !== n.Mode) || (n.Name && n.Name !== old.Name);
      if (diff) ch.change.push({ old: old, n: n }); else ch.same++;
    });
    Object.keys(pool).forEach(function (k) { pool[k].forEach(function (e) { ch.remove.push(e); }); });
    p.changes = ch;
    return p;
  }

  function apply(ch) {
    ch.remove.forEach(function (e) { e.el.remove(); });
    ch.change.forEach(function (c) {
      var el = c.old.el;
      setValue(el, c.n.Value);
      if (c.n.Mode) el.find('input[name="confMode[]"]').val(c.n.Mode);
      if (c.n.Type === 'Device') el.find('input[name="confTarget[]"]').val(c.n.Value);
      if (c.n.Name && c.n.Name !== c.old.Name) {
        el.find('input[name="confName[]"]').val(c.n.Name);
        var label = el.find('i.fa').first().parent();
        if (label.length) label.html(label.find('i.fa').first().prop('outerHTML') + '&nbsp;&nbsp;' + $('<span>').text(c.n.Name).html() + ':');
      }
    });
    ch.add.forEach(function (n) {
      if (typeof window.makeConfig !== 'function') return;
      window.confNum = (window.confNum || 0) + 1;
      var o = {
        Name: n.Name || defaultName(n), Target: n.Target, Default: '', Mode: n.Mode || '',
        Description: '', Type: n.Type, Display: 'always', Required: 'false', Mask: 'false',
        Value: n.Value, Number: window.confNum
      };
      if (n.Type === 'Variable' && /(pass(word)?|secret|token|api_?key)$/i.test(n.Target)) o.Mask = 'true';
      o.Buttons = buttonsHtml(o.Number, false);
      $('#configLocation').append(window.makeConfig(o));
    });
    if (typeof window.reloadTriggers === 'function') window.reloadTriggers();
    $('input[name="contName"]').trigger('change');
  }

  function summary(ch) {
    var s = [];
    if (ch.add.length) s.push(ch.add.length + ' added');
    if (ch.change.length) s.push(ch.change.length + ' changed');
    if (ch.remove.length) s.push(ch.remove.length + ' removed');
    return s.length ? s.join(', ') : 'no changes';
  }

  function detail(ch) {
    var rows = [];
    ch.add.forEach(function (n) { rows.push(['add', '+ ' + lineOf(n)]); });
    ch.change.forEach(function (c) { rows.push(['chg', '~ ' + lineOf(c.n) + (c.n.Name && c.n.Name !== c.old.Name ? '   (name: ' + c.n.Name + ')' : '')]); });
    ch.remove.forEach(function (e) { rows.push(['del', '- ' + lineOf(e)]); });
    return rows;
  }

  // ---- dialog -------------------------------------------------------------------------------
  var CSS =
    '.chx-ov{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:10050;display:flex;align-items:center;justify-content:center}' +
    '.chx-dlg{width:min(980px,94vw);max-height:92vh;display:flex;flex-direction:column;gap:10px;padding:18px 20px;border-radius:10px;box-shadow:0 10px 40px rgba(0,0,0,.4);box-sizing:border-box}' +
    '.chx-dlg h3{margin:0;font-size:1.6rem}' +
    '.chx-dlg p{margin:0;font-size:1.25rem;opacity:.8}' +
    '.chx-dlg textarea{width:100%;min-height:46vh;flex:1;box-sizing:border-box;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:1.3rem;line-height:1.45;padding:10px;border-radius:6px;border:1px solid rgba(128,128,128,.5);background:transparent;color:inherit;white-space:pre;overflow:auto;resize:vertical;tab-size:4}' +
    '.chx-msg{font-size:1.25rem;max-height:20vh;overflow:auto;font-family:ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap}' +
    '.chx-msg .err{color:#e5484d}.chx-msg .add{color:#30a46c}.chx-msg .chg{color:#d9822b}.chx-msg .del{color:#e5484d}' +
    '.chx-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.chx-bar .sp{flex:1}' +
    '.chx-bar button,.chx-bar label.btn{margin:0!important}' +
    '.chx-open{margin-left:14px}';

  function open() {
    if ($('.chx-ov').length) return;
    if (!$('#chx-css').length) $('<style id="chx-css">').text(CSS).appendTo('head');
    var bodyBg = getComputedStyle(document.body).backgroundColor;
    if (!bodyBg || bodyBg === 'rgba(0, 0, 0, 0)' || bodyBg === 'transparent') bodyBg = '#fff';
    var name = $('input[name="contName"]').val() || 'container';
    var start = toText(readEntries());
    var ov = $('<div class="chx-ov">').html(
      '<div class="chx-dlg" role="dialog" aria-modal="true">' +
      '<h3>Edit settings as text</h3>' +
      '<p>Paths, ports, variables, labels and devices of <b class="chx-name"></b>. Changes go into this form only – click Unraid\'s <b>Apply</b> afterwards (or use "Apply &amp; recreate").</p>' +
      '<textarea spellcheck="false" autocomplete="off"></textarea>' +
      '<div class="chx-msg"></div>' +
      '<div class="chx-bar">' +
      '<button type="button" data-x="copy">Copy</button>' +
      '<button type="button" data-x="save">Save as .txt</button>' +
      '<label class="btn"><button type="button" data-x="load">Load .txt / .env …</button><input type="file" accept=".txt,.env,text/plain" style="display:none"></label>' +
      '<button type="button" data-x="reset">Reset</button>' +
      '<span class="sp"></span>' +
      '<button type="button" data-x="check">Check</button>' +
      '<button type="button" data-x="apply">Apply to form</button>' +
      '<button type="button" data-x="submit">Apply &amp; recreate</button>' +
      '<button type="button" data-x="close">Cancel</button>' +
      '</div></div>');
    ov.find('.chx-dlg').css({ background: bodyBg, color: getComputedStyle(document.body).color });
    ov.find('.chx-name').text(name);
    var ta = ov.find('textarea').val(start), msg = ov.find('.chx-msg');
    $('body').append(ov);
    ta.trigger('focus');

    function show(p) {
      msg.empty();
      if (p.errors.length) {
        p.errors.forEach(function (e) { $('<div class="err">').text(e).appendTo(msg); });
        return false;
      }
      $('<div>').text('Result: ' + summary(p.changes) + (p.changes.same ? ' (' + p.changes.same + ' unchanged)' : '')).appendTo(msg);
      detail(p.changes).forEach(function (r) { $('<div>').addClass(r[0]).text(r[1]).appendTo(msg); });
      return true;
    }
    function close() { ov.remove(); $(document).off('keydown.chx'); }

    ov.on('click', '[data-x]', function () {
      var x = $(this).data('x'), p;
      switch (x) {
        case 'close': close(); break;
        case 'reset': ta.val(toText(readEntries())); msg.empty(); break;
        case 'copy':
          ta[0].select();
          if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(ta.val());
          else document.execCommand('copy');
          msg.text('Copied to the clipboard.');
          break;
        case 'save':
          var a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([ta.val()], { type: 'text/plain' }));
          a.download = (name || 'container').replace(/[^\w.-]+/g, '_') + '-settings.txt';
          document.body.appendChild(a); a.click(); a.remove();
          setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
          break;
        case 'load': $(this).siblings('input[type=file]').trigger('click'); break;
        case 'check': show(plan(ta.val())); break;
        case 'apply':
        case 'submit':
          p = plan(ta.val());
          if (!show(p)) return;
          apply(p.changes);
          close();
          if (x === 'submit') {
            var f = form(), b = f.find('input[type=submit]').first();
            if (b.length) b.trigger('click'); else f.trigger('submit');
          } else {
            notice('Text applied: ' + summary(p.changes) + '. Click Apply to recreate the container with the new settings.');
          }
          break;
      }
    });
    ov.on('change', 'input[type=file]', function () {
      var f = this.files && this.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        var cur = ta.val(), txt = String(r.result);
        // a plain .env file adds to the current settings; a full export replaces them
        var full = /^\s*(-[evpl]\s|--(env|volume|publish|label|device))/m.test(txt);
        ta.val(full ? txt : cur.replace(/\s*$/, '\n') + '\n# from ' + f.name + '\n' + txt);
        msg.text(full ? 'Loaded ' + f.name + '.' : 'Added the lines of ' + f.name + ' at the end. Existing keys are overwritten.');
      };
      r.readAsText(f);
      this.value = '';
    });
    ov.on('mousedown', function (e) { if (e.target === ov[0]) close(); });
    $(document).on('keydown.chx', function (e) {
      if (e.key === 'Escape') close();
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') ov.find('[data-x=apply]').trigger('click');
    });
  }

  function notice(t) {
    $('.chx-note').remove();
    var n = $('<div class="chx-note">').text(t).css({
      position: 'fixed', right: '20px', bottom: '20px', zIndex: 10040, padding: '12px 16px', borderRadius: '8px',
      background: '#30a46c', color: '#fff', fontSize: '1.3rem', maxWidth: '420px', boxShadow: '0 6px 20px rgba(0,0,0,.3)', cursor: 'pointer'
    }).on('click', function () { n.remove(); });
    $('body').append(n);
    setTimeout(function () { n.fadeOut(400, function () { n.remove(); }); }, 9000);
  }

  // ---- entry point ------------------------------------------------------------------------------
  function inject() {
    var add = $('a[href="javascript:addConfigPopup()"]').first();
    if (!add.length || $('.chx-open').length) return !!add.length;
    $('<a href="#" class="chx-open"><i class="fa fa-fw fa-file-text-o"></i> Edit as text</a>')
      .on('click', function (e) { e.preventDefault(); open(); })
      .insertAfter(add);
    if (/(^|[#&])text\b/.test(location.hash.slice(1))) setTimeout(open, 300);
    return true;
  }

  $(function () {
    if (inject()) return;
    var tries = 0, t = setInterval(function () { if (inject() || ++tries > 40) clearInterval(t); }, 250);
  });

  // for tests
  window.chEditTextApi = { parse: function (t) { return parse(t); }, toText: toText, lineOf: lineOf };
})(window.jQuery);
