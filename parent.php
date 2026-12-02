<?php
/* Teacher Wallet - parent link backend. Upload this folder (parent.php + p.html) to the host.
   The app writes each student's parent summary here. The parent page reads it by an unguessable token.
   Writing needs the teacher's private key (bound to the token on the first write). Reading needs only the token. */
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { http_response_code(204); exit; }

function out($a, $code = 200) { http_response_code($code); echo json_encode($a, JSON_UNESCAPED_UNICODE); exit; }

$dir = __DIR__ . '/data';
if (!is_dir($dir)) { @mkdir($dir, 0755, true); @file_put_contents($dir . '/index.html', ''); }
if (!is_dir($dir) || !is_writable($dir)) out(['ok' => false, 'error' => 'NO_STORAGE'], 500);

$action = $_GET['action'] ?? '';
$tokRe = '/^[a-f0-9]{32}$/';

if ($action === 'get') {
  $t = $_GET['t'] ?? '';
  if (!preg_match($tokRe, $t)) out(['ok' => false, 'error' => 'BAD_TOKEN'], 400);
  $f = $dir . '/' . $t . '.json';
  if (!is_file($f)) out(['ok' => false, 'error' => 'NOT_FOUND'], 404);
  $j = json_decode(@file_get_contents($f), true);
  if (!$j || !isset($j['d'])) out(['ok' => false, 'error' => 'NOT_FOUND'], 404);
  out(['ok' => true, 'd' => $j['d'], 'u' => $j['u'] ?? 0]);
}

if ($action === 'put' || $action === 'del') {
  if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') out(['ok' => false, 'error' => 'POST_ONLY'], 405);
  $raw = file_get_contents('php://input');
  if (strlen($raw) > 70000) out(['ok' => false, 'error' => 'TOO_BIG'], 413);
  $b = json_decode($raw, true);
  if (!is_array($b)) out(['ok' => false, 'error' => 'BAD_JSON'], 400);
  $t = $b['t'] ?? ''; $k = $b['k'] ?? '';
  if (!is_string($t) || !preg_match($tokRe, $t)) out(['ok' => false, 'error' => 'BAD_TOKEN'], 400);
  if (!is_string($k) || !preg_match('/^[a-f0-9]{32,64}$/', $k)) out(['ok' => false, 'error' => 'BAD_KEY'], 400);
  $kh = hash('sha256', $k);
  $f = $dir . '/' . $t . '.json';
  if (is_file($f)) {
    $old = json_decode(@file_get_contents($f), true);
    if (!$old || !isset($old['kh']) || !hash_equals($old['kh'], $kh)) out(['ok' => false, 'error' => 'FORBIDDEN'], 403);
  } else if ($action === 'put') {
    $n = count(glob($dir . '/*.json') ?: []);
    if ($n >= 3000) out(['ok' => false, 'error' => 'FULL'], 507);
  }
  if ($action === 'del') { if (is_file($f)) @unlink($f); out(['ok' => true]); }
  $d = $b['d'] ?? null;
  if (!is_array($d) || !isset($d['n'])) out(['ok' => false, 'error' => 'BAD_DATA'], 400);
  $save = json_encode(['kh' => $kh, 'u' => time(), 'd' => $d], JSON_UNESCAPED_UNICODE);
  if (@file_put_contents($f, $save, LOCK_EX) === false) out(['ok' => false, 'error' => 'WRITE_FAILED'], 500);
  out(['ok' => true, 'u' => time()]);
}

out(['ok' => false, 'error' => 'BAD_ACTION'], 400);
