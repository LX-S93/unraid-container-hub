<?php
// Container Hub – take over the Folder View folders right at install time (only if not done yet)
$docroot = '/usr/local/emhttp';
require_once __DIR__ . '/lib.php';
$had = is_file(CH_FOLDERS);
$d = ch_folders_data();
if (!$had && !empty($d['imported'])) echo ' ' . $d['imported']['count'] . " folders taken over from Folder View\n";
if (!empty($d['import_error'])) echo ' Folder View folders could not be taken over: ' . $d['import_error'] . "\n";
