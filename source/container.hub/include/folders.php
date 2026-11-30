<?php
// Container Hub – its own container folders (no Folder View needed any more)
//
// Stored in /boot/config/plugins/container.hub/folders.json:
//   {"folders": [{"id", "name", "icon", "regex", "containers": [...]}, ...], "imported": {...}}
// The list order is the display order. On the first start the folders of the Folder View
// plugin (v3, v2 or v1) are copied over once; Folder View's own file is only ever read.

const CH_FOLDERS = CH_CFG . '/folders.json';
const CH_FOLDER_ICONS = CH_CFG . '/folder-icons';
const CH_FV_PLUGINS = ['folder.view3', 'folder.view2', 'folder.view'];

// Folder View's folder file, if there is one
function ch_fv_file() {
  foreach (CH_FV_PLUGINS as $p) {
    $f = "/boot/config/plugins/$p/docker.json";
    if (is_file($f)) return ['plugin' => $p, 'file' => $f];
  }
  return null;
}

// same id format as Folder View
function ch_folder_id() {
  return substr(str_replace(['+', '/', '='], '', base64_encode(random_bytes(15))), 0, 20);
}

function ch_folder_clean(array $f) {
  return [
    'id' => (string)($f['id'] ?? ''),
    'name' => trim((string)($f['name'] ?? '')),
    'icon' => trim((string)($f['icon'] ?? '')),
    'regex' => trim((string)($f['regex'] ?? '')),
    'containers' => array_values(array_unique(array_filter(array_map('strval', (array)($f['containers'] ?? [])), 'strlen'))),
  ];
}

function ch_regex_ok($rx) {
  return $rx === '' || @preg_match('/' . str_replace('/', '\/', $rx) . '/i', '') !== false;
}

function ch_regex_match($rx, $name) {
  return $rx !== '' && @preg_match('/' . str_replace('/', '\/', $rx) . '/i', $name) === 1;
}

// read the folders; the very first time, take over the Folder View folders
function ch_folders_data() {
  if (is_file(CH_FOLDERS)) {
    $d = ch_json_read(CH_FOLDERS, null);
    if (is_array($d) && isset($d['folders']) && is_array($d['folders'])) {
      $d['folders'] = array_values(array_filter(array_map('ch_folder_clean', $d['folders']), function ($f) { return $f['id'] !== '' && $f['name'] !== ''; }));
      return $d;
    }
    // unreadable file: keep a copy instead of silently starting over
    @copy(CH_FOLDERS, CH_FOLDERS . '.broken-' . date('YmdHis'));
  }
  $d = ['folders' => []];
  $fv = ch_fv_file();
  if ($fv) {
    try {
      $d = ch_fv_import_data($fv);
    } catch (Throwable $e) {
      $d = ['folders' => [], 'import_error' => $e->getMessage()];
    }
  }
  ch_json_write(CH_FOLDERS, $d);
  return $d;
}

// Folder View folders in Container Hub's format (Folder View's file is not changed)
function ch_fv_import_data(array $fv) {
  $raw = json_decode((string)@file_get_contents($fv['file']), true);
  if (!is_array($raw)) throw new Exception('Could not read the Folder View folders');
  $folders = [];
  $seen = [];
  foreach ($raw as $id => $fo) {
    if (!is_array($fo)) continue;
    $id = preg_replace('/[^A-Za-z0-9_-]/', '', (string)$id) ?: ch_folder_id();
    $f = ch_folder_clean(['id' => $id, 'name' => $fo['name'] ?? $id, 'icon' => $fo['icon'] ?? '',
      'regex' => $fo['regex'] ?? '', 'containers' => $fo['containers'] ?? []]);
    if ($f['name'] === '') $f['name'] = $id;
    if (!ch_regex_ok($f['regex'])) $f['regex'] = '';
    // a container belongs to one folder only
    $f['containers'] = array_values(array_filter($f['containers'], function ($n) use (&$seen) { if (isset($seen[$n])) return false; $seen[$n] = 1; return true; }));
    $f['icon'] = ch_folder_icon_keep($id, $f['icon']);
    $folders[$id] = $f;
  }
  // Folder View keeps the order of its folders in the Docker page order ("folder-<id>" entries)
  $order = [];
  foreach ((array)@parse_ini_file('/boot/config/plugins/dockerMan/userprefs.cfg') as $v) {
    if (preg_match('/^folder-(.+)$/', (string)$v, $m) && isset($folders[$m[1]])) $order[$m[1]] = $folders[$m[1]];
  }
  $folders = array_values($order + $folders);
  return ['folders' => $folders, 'imported' => ['from' => $fv['plugin'], 'at' => time(), 'count' => count($folders)]];
}

// Folder View icons that live on this server (its own images, uploads, /mnt/… paths) would break
// once Folder View is removed, so they are copied into Container Hub's config. Web addresses stay.
function ch_folder_icon_keep($id, $icon) {
  if ($icon === '' || preg_match('~^(https?:|data:image/)~i', $icon)) return $icon;
  $path = parse_url($icon, PHP_URL_PATH) ?: $icon;
  $path = rawurldecode($path);
  $cands = [$path, '/usr/local/emhttp' . $path];
  // Folder View's images are in the package, a copy of the package is on the flash drive
  if (preg_match('~^/plugins/(folder\.view\d?)/(.+)$~', $path, $m)) $cands[] = "/boot/config/plugins/{$m[1]}/{$m[2]}";
  foreach ($cands as $f) {
    if (strpos($f, '..') !== false || !is_file($f) || filesize($f) > 5 * 1048576) continue;
    $data = file_get_contents($f);
    $ext = strtolower(pathinfo($f, PATHINFO_EXTENSION));
    if (!in_array($ext, ['png', 'svg', 'gif', 'jpg', 'jpeg', 'webp', 'ico'])) $ext = 'png';
    @mkdir(CH_FOLDER_ICONS, 0777, true);
    foreach (glob(CH_FOLDER_ICONS . '/' . $id . '.*') as $old) @unlink($old);
    file_put_contents(CH_FOLDER_ICONS . "/$id.$ext", $data);
    return '/plugins/container.hub/include/api.php?action=folder_icon_file&id=' . rawurlencode($id) . '&v=' . time();
  }
  return $icon;
}

function ch_folder_icon_file($id) {
  $id = preg_replace('/[^A-Za-z0-9_-]/', '', (string)$id);
  if ($id === '') return null;
  $f = glob(CH_FOLDER_ICONS . '/' . $id . '.*');
  return $f ? $f[0] : null;
}

// change the folders under a lock; $fn gets the folder list by reference and returns a result
function ch_folders_change(callable $fn) {
  @mkdir(CH_CFG, 0777, true);
  $lock = fopen(CH_FOLDERS . '.lock', 'c');
  if ($lock) flock($lock, LOCK_EX);
  try {
    $d = ch_folders_data();
    $res = $fn($d['folders'], $d);
    $d['folders'] = array_values($d['folders']);
    ch_json_write(CH_FOLDERS, $d);
    return $res;
  } finally {
    if ($lock) { flock($lock, LOCK_UN); fclose($lock); }
  }
}

function ch_folder_index(array $folders, $id) {
  foreach ($folders as $i => $f) if ($f['id'] === (string)$id) return $i;
  throw new Exception('This folder does not exist any more');
}

function ch_folder_name_free(array $folders, $name, $except = '') {
  foreach ($folders as $f) {
    if ($f['id'] !== $except && strcasecmp($f['name'], $name) === 0) throw new Exception("There is already a folder called $name");
  }
}

function ch_folder_check_name($name) {
  $name = trim(preg_replace('/\s+/', ' ', (string)$name));
  if ($name === '') throw new Exception('Please enter a folder name');
  if ((function_exists('mb_strlen') ? mb_strlen($name) : strlen($name)) > 60) throw new Exception('The folder name is too long (60 characters at most)');
  return $name;
}

// for the page: folders, with containers that a folder regex pulls in
function ch_folders(array $containerNames = []) {
  $d = ch_folders_data();
  $out = [];
  $taken = [];
  foreach ($d['folders'] as $f) foreach ($f['containers'] as $n) $taken[$n] = 1;
  foreach ($d['folders'] as $f) {
    $f['by_regex'] = [];
    if ($f['regex'] !== '') {
      foreach ($containerNames as $n) {
        if (!isset($taken[$n]) && ch_regex_match($f['regex'], $n)) { $f['containers'][] = $n; $f['by_regex'][] = $n; $taken[$n] = 1; }
      }
    }
    $out[] = $f;
  }
  $fv = ch_fv_file();
  return ['folders' => $out, 'imported' => $d['imported'] ?? null, 'import_error' => $d['import_error'] ?? null,
    'folderview' => $fv ? $fv['plugin'] : null, 'folderview_installed' => (bool)array_filter(CH_FV_PLUGINS, function ($p) { return is_dir("/usr/local/emhttp/plugins/$p"); })];
}

function ch_folder_create($name, $icon = '') {
  $name = ch_folder_check_name($name);
  return ch_folders_change(function (&$folders) use ($name, $icon) {
    ch_folder_name_free($folders, $name);
    $ids = array_column($folders, 'id');
    do { $id = ch_folder_id(); } while (in_array($id, $ids, true));
    $folders[] = ['id' => $id, 'name' => $name, 'icon' => (string)$icon, 'regex' => '', 'containers' => []];
    return ['message' => "Folder $name created", 'folder' => $id];
  });
}

// rename and/or change the regex
function ch_folder_update($id, array $p) {
  return ch_folders_change(function (&$folders) use ($id, $p) {
    $i = ch_folder_index($folders, $id);
    $msg = [];
    if (array_key_exists('name', $p)) {
      $name = ch_folder_check_name($p['name']);
      if ($name !== $folders[$i]['name']) {
        ch_folder_name_free($folders, $name, $folders[$i]['id']);
        $msg[] = 'Folder ' . $folders[$i]['name'] . " renamed to $name";
        $folders[$i]['name'] = $name;
      }
    }
    if (array_key_exists('regex', $p)) {
      $rx = trim((string)$p['regex']);
      if (!ch_regex_ok($rx)) throw new Exception('This is not a valid regular expression');
      if ($rx !== $folders[$i]['regex']) {
        $folders[$i]['regex'] = $rx;
        $msg[] = $rx === '' ? 'Automatic matching of ' . $folders[$i]['name'] . ' turned off' : 'Matching rule of ' . $folders[$i]['name'] . ' saved';
      }
    }
    return ['message' => $msg ? implode(' · ', $msg) : 'Nothing changed', 'folder' => $folders[$i]['id']];
  });
}

// delete a folder; its containers simply are in no folder afterwards
function ch_folder_delete($id) {
  return ch_folders_change(function (&$folders) use ($id) {
    $i = ch_folder_index($folders, $id);
    $f = $folders[$i];
    array_splice($folders, $i, 1);
    if ($p = ch_folder_icon_file($f['id'])) @unlink($p);
    $n = count($f['containers']);
    return ['message' => 'Folder ' . $f['name'] . ' deleted' . ($n ? " · $n container" . ($n > 1 ? 's are' : ' is') . ' in no folder now' : '')];
  });
}

// new order: the given ids first in that order, unknown ids are ignored, missing folders keep their place at the end
function ch_folder_order(array $ids) {
  return ch_folders_change(function (&$folders) use ($ids) {
    $by = [];
    foreach ($folders as $f) $by[$f['id']] = $f;
    $new = [];
    foreach ($ids as $id) if (isset($by[(string)$id])) { $new[] = $by[(string)$id]; unset($by[(string)$id]); }
    $folders = array_merge($new, array_values($by));
    return ['message' => 'Order saved'];
  });
}

// set (or clear with '') the icon of a folder
function ch_folder_set_icon($id, $url) {
  $url = trim((string)$url);
  if ($url !== '' && !preg_match('~^https?://~i', $url)) throw new Exception('Please enter an http(s) address');
  return ch_folders_change(function (&$folders) use ($id, $url) {
    $i = ch_folder_index($folders, $id);
    $folders[$i]['icon'] = $url;
    if ($p = ch_folder_icon_file($folders[$i]['id'])) @unlink($p);
    $name = $folders[$i]['name'];
    return $url === '' ? "Logo of folder $name removed" : "Logo of folder $name saved";
  });
}

// Put containers into a folder (or take them out of every folder with $target = '').
// A container is in one folder afterwards. With $newName the folder is created first.
function ch_folder_move(array $names, $target, $newName = '') {
  $names = array_values(array_unique(array_filter(array_map('strval', $names), 'strlen')));
  if (!$names) throw new Exception('No container selected');
  $newName = trim((string)$newName);
  if ($newName !== '') $newName = ch_folder_check_name($newName);
  return ch_folders_change(function (&$folders) use ($names, $target, $newName) {
    $target = (string)$target;
    if ($newName !== '') {
      $target = '';
      foreach ($folders as $f) if (strcasecmp($f['name'], $newName) === 0) { $target = $f['id']; break; }
      if ($target === '') {
        $ids = array_column($folders, 'id');
        do { $target = ch_folder_id(); } while (in_array($target, $ids, true));
        $folders[] = ['id' => $target, 'name' => $newName, 'icon' => '', 'regex' => '', 'containers' => []];
      }
    }
    if ($target !== '') ch_folder_index($folders, $target);
    $stuck = [];
    $tname = '';
    foreach ($folders as &$f) {
      $list = array_values(array_diff($f['containers'], $names));
      if ($f['id'] === $target) { $list = array_merge($list, $names); $tname = $f['name']; }
      $f['containers'] = $list;
    }
    unset($f);
    // a container that is in no folder is still pulled in by a matching folder regex
    if ($target === '') {
      foreach ($names as $n) foreach ($folders as $f) if (ch_regex_match($f['regex'], $n)) { $stuck[$n] = $f['name']; break; }
    }
    $what = count($names) > 1 ? count($names) . ' containers' : $names[0];
    $msg = $target === '' ? "$what removed from folders" : "$what moved to $tname";
    foreach ($stuck as $n => $fn) $msg .= " · $n still shows in $fn (matching rule)";
    return ['message' => $msg, 'folder' => $target];
  });
}

// take the Folder View folders again (replaces the Container Hub folders)
function ch_folders_reimport() {
  $fv = ch_fv_file();
  if (!$fv) throw new Exception('No Folder View folders found');
  return ch_folders_change(function (&$folders, &$d) use ($fv) {
    $new = ch_fv_import_data($fv);
    // keep a backup of what is replaced
    ch_json_write(CH_CFG . '/folders-before-import.json', ['folders' => $folders]);
    $folders = $new['folders'];
    $d['imported'] = $new['imported'];
    unset($d['import_error']);
    return ['message' => count($folders) . ' folders taken over from Folder View'];
  });
}
