/**
 * ASCII Shark 原生 Sidecar 守护进程（sidecars/daemon/main.mjs）
 * - 零外部依赖，使用 Node >= 22 内置 fetch 与 WebSocket
 * - 自动发现 Antigravity DevToolsActivePort 并连接符合条件的主窗口
 * - 通过 Page.addScriptToEvaluateOnNewDocument + Runtime.evaluate 实现零 ASAR 热注入与刷新持久
 * - 通过 Runtime.addBinding (__agAsciiSharkCall) 实现自定义面板配置原子持久化及多窗口同步
 * - 进程终止/插件禁用时自动清理页面 DOM 与 Canvas 渲染资源，做到开关无缝切换
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..', '..');

const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
const APP_DATA = IS_MAC
  ? path.join(os.homedir(), 'Library', 'Application Support')
  : IS_WIN
  ? process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
  : process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config');

const PORT_FILE = path.join(APP_DATA, 'Antigravity', 'DevToolsActivePort');
const CONFIG_FILE = path.join(os.homedir(), '.gemini', 'config', 'ascii-shark.json');
const DEFAULT_CONFIG_FILE = path.join(ROOT_DIR, 'config.default.json');
const PID_FILE = path.join(ROOT_DIR, '.daemon.pid');
const LOG_FILE = path.join(ROOT_DIR, 'daemon.log');
const BINDING_NAME = '__agAsciiSharkCall';
const PLUGIN_VERSION = '1.0.1';

const CSS_PATH = path.join(ROOT_DIR, 'runtime', 'ocean.css');
const RUNTIME_PATH = path.join(ROOT_DIR, 'runtime', 'ocean-runtime.js');

const REMOVE_EXPRESSION = `(() => {
  try { window.__agAsciiSharkRuntime?.destroy?.(); } catch {}
  try { delete globalThis.__agAsciiSharkBoot; } catch {}
  return { ok: true, status: 'removed' };
})()`;

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  try {
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 512 * 1024) {
      fs.writeFileSync(LOG_FILE, '', 'utf8');
    }
    fs.appendFileSync(LOG_FILE, line + '\n', 'utf8');
  } catch {}
}

function writeFileAtomicSync(targetPath, content) {
  const resolved = path.resolve(targetPath);
  const dir = path.dirname(resolved);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = path.join(
    dir,
    `.${path.basename(resolved)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`
  );
  fs.writeFileSync(tmpPath, content, { encoding: 'utf8', mode: 0o600 });
  try {
    let renamed = false;
    let lastErr = null;
    for (let i = 0; i < 3; i++) {
      try {
        fs.renameSync(tmpPath, resolved);
        renamed = true;
        break;
      } catch (err) {
        lastErr = err;
        if (!IS_WIN || !['EBUSY', 'EPERM', 'EACCES', 'EEXIST'].includes(err?.code)) throw err;
      }
    }
    if (!renamed) {
      if (IS_WIN && ['EBUSY', 'EPERM', 'EACCES', 'EEXIST'].includes(lastErr?.code)) {
        fs.copyFileSync(tmpPath, resolved);
        try { fs.unlinkSync(tmpPath); } catch {}
      } else {
        throw lastErr;
      }
    }
  } catch (err) {
    try { fs.unlinkSync(tmpPath); } catch {}
    throw err;
  }
}

function readConfig() {
  try {
    if (!fs.existsSync(CONFIG_FILE) && fs.existsSync(DEFAULT_CONFIG_FILE)) {
      const bundled = JSON.parse(fs.readFileSync(DEFAULT_CONFIG_FILE, 'utf8'));
      writeFileAtomicSync(CONFIG_FILE, JSON.stringify(bundled, null, 2) + '\n');
      log(`[config] initialized from bundled default -> ${CONFIG_FILE}`);
      return bundled;
    }
    if (fs.existsSync(CONFIG_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    }
  } catch (err) {
    log(`[config] read error: ${err?.message || err}`);
  }
  return {
    ocean: true,
    oceanStrength: 0.24,
    speed: 1,
    inkColor: null,
    grain: 1,
    sharks: [
      { id: 'shark-1', kind: 'hammerhead', size: 1, tone: 'auto' },
      { id: 'shark-2', kind: 'classic', size: 0.86, tone: 'auto' },
      { id: 'shark-3', kind: 'classic', size: 0.77, tone: 'auto' },
      { id: 'shark-4', kind: 'nurse', size: 0.84, tone: 'auto' },
      { id: 'shark-5', kind: 'mako', size: 0.7, tone: 'auto' },
    ],
    fishDensity: 1,
    ripple: true,
    rippleStrength: 0.4,
  };
}

function writeConfig(cfg) {
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return false;
  const serialized = JSON.stringify(cfg, null, 2) + '\n';
  if (Buffer.byteLength(serialized, 'utf8') > 65536) return false;
  writeFileAtomicSync(CONFIG_FILE, serialized);
  return true;
}

function readPort() {
  if (process.env.AG_CDP_PORT) {
    const p = parseInt(process.env.AG_CDP_PORT, 10);
    if (Number.isInteger(p) && p > 0) return p;
  }
  try {
    const raw = fs.readFileSync(PORT_FILE, 'utf8');
    const port = parseInt(raw.split(/\r?\n/)[0].trim(), 10);
    return Number.isInteger(port) && port > 0 ? port : null;
  } catch {
    return null;
  }
}

function isEligibleTarget(target) {
  if (!target || target.type !== 'page' || !target.webSocketDebuggerUrl) return false;
  const url = String(target.url || '').trim();
  const title = String(target.title || '').trim();
  if (!url) return false;
  const lowUrl = url.toLowerCase();
  if (
    lowUrl.startsWith('devtools://') ||
    lowUrl.startsWith('data:') ||
    lowUrl.startsWith('about:') ||
    lowUrl.startsWith('chrome:') ||
    lowUrl.startsWith('chrome-extension:') ||
    lowUrl.startsWith('edge:') ||
    lowUrl.startsWith('blob:') ||
    lowUrl.startsWith('plugin:')
  ) {
    return false;
  }
  if (/^(?:untitled|launchpad)$/i.test(title) || /\/launchpad(?:\.html)?(?:[?#]|$)/i.test(lowUrl)) return false;
  if (lowUrl.startsWith('vscode-file://') || lowUrl.startsWith('app://')) return true;
  if (lowUrl.startsWith('file://')) {
    return /workbench|antigravity/i.test(lowUrl) || /\bantigravity\b/i.test(title);
  }
  const m = /^(https?):\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(\/[^?#]*)?(?:[?#]|$)/i.exec(url);
  if (!m) return false;
  const pathname = (m[3] || '/').toLowerCase();
  if (/^\/(?:viewer(?:\/|$)|sandbox(?:\/|$)|stream(?:\/|$)|api(?:\/|$))/.test(pathname)) return false;
  if (/\bantigravity\b/i.test(title)) return true;
  if (m[1].toLowerCase() === 'https' && (!title || /^127\.0\.0\.1(?::\d+)?/.test(title))) return true;
  return false;
}

async function listEligiblePages(port) {
  const res = await fetch(`http://127.0.0.1:${port}/json/list`, {
    signal: AbortSignal.timeout(2500),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const targets = await res.json();
  return Array.isArray(targets) ? targets.filter(isEligibleTarget) : [];
}

class CdpSession {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;
    this.onClose = null;

    ws.addEventListener('message', (evt) => {
      let msg;
      try { msg = JSON.parse(evt.data); } catch { return; }
      if (msg.method) {
        for (const cb of this.listeners.get(msg.method) || []) {
          try { cb(msg.params); } catch {}
        }
        return;
      }
      const p = msg.id && this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else p.resolve(msg.result);
    });

    const handleClose = (reason) => {
      if (this.closed) return;
      this.closed = true;
      for (const p of this.pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error(reason));
      }
      this.pending.clear();
      if (typeof this.onClose === 'function') {
        try { this.onClose(); } catch {}
      }
    };
    ws.addEventListener('close', () => handleClose('CDP closed'));
    ws.addEventListener('error', () => handleClose('CDP error'));
  }

  static connect(wsUrl, timeoutMs = 3000) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      const timer = setTimeout(() => {
        try { ws.close(); } catch {}
        reject(new Error('CDP connect timeout'));
      }, timeoutMs);
      timer.unref?.();
      ws.addEventListener('open', () => { clearTimeout(timer); resolve(new CdpSession(ws)); }, { once: true });
      ws.addEventListener('error', () => { clearTimeout(timer); reject(new Error('CDP connect failed')); }, { once: true });
    });
  }

  send(method, params = {}, timeoutMs = 5000) {
    if (this.closed) return Promise.reject(new Error('CDP closed'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP ${method} timeout`));
      }, timeoutMs);
      timer.unref?.();
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  on(method, cb) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(cb);
  }

  async evaluate(expression, timeoutMs = 5000) {
    const res = await this.send(
      'Runtime.evaluate',
      { expression, returnByValue: true, awaitPromise: false },
      timeoutMs
    );
    if (res?.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'evaluate error');
    }
    return res?.result?.value;
  }

  close() {
    if (this.closed) return;
    try { this.ws.close(); } catch {}
  }
}

function buildBundle(config) {
  const cssSrc = fs.readFileSync(CSS_PATH, 'utf8');
  const runtimeSrc = fs.readFileSync(RUNTIME_PATH, 'utf8');
  const codeHash = crypto
    .createHash('sha256')
    .update(cssSrc)
    .update('\0')
    .update(runtimeSrc)
    .digest('hex')
    .slice(0, 12);

  const safeJson = (val) =>
    JSON.stringify(val).replace(/[<>/\u2028\u2029]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);

  const expr = `(() => {
  try {
    const __asCodeHash = ${safeJson(codeHash)};
    const __asVersion = ${safeJson(PLUGIN_VERSION)};
    const __asCss = ${safeJson(cssSrc)};
    const __asInitialConfig = ${safeJson(config)};

    const __asStart = () => {
      try {
        if (window.__agAsciiSharkRuntime && window.__agAsciiSharkRuntime.codeHash === __asCodeHash) {
          window.__agAsciiSharkRuntime.applyExternalConfig?.(__asInitialConfig);
          return { ok: true, status: 'already-mounted', version: __asVersion };
        }
${runtimeSrc}
        if (typeof globalThis.__agAsciiSharkBoot === 'function') {
          return globalThis.__agAsciiSharkBoot({
            cssText: __asCss,
            initialConfig: __asInitialConfig,
            version: __asVersion,
            codeHash: __asCodeHash,
          });
        }
        return { ok: false, status: 'boot-missing' };
      } catch (err) {
        return { ok: false, status: 'error', error: String(err?.stack || err) };
      }
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        const r = __asStart();
        if (r && r.status === 'skipped-non-host') setTimeout(__asStart, 800);
      }, { once: true });
      return { ok: true, status: 'deferred-dom-loading', version: __asVersion };
    }
    const immediate = __asStart();
    if (immediate && immediate.status === 'skipped-non-host' && document.readyState !== 'complete') {
      window.addEventListener('load', () => { __asStart(); }, { once: true });
    }
    return immediate;
  } catch (err) {
    return { ok: false, status: 'outer-error', error: String(err?.stack || err) };
  }
})()`;

  return { expr, codeHash };
}

function buildConfigPushExpr(config) {
  const safe = JSON.stringify(config).replace(
    /[<>/\u2028\u2029]/g,
    (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
  return `(() => { try { window.__agAsciiSharkRuntime?.applyExternalConfig?.(${safe}); return true; } catch { return false; } })()`;
}

class AsciiSharkDaemon {
  constructor() {
    this.sessions = new Map();
    this.running = false;
    this.busy = false;
    this.timer = null;
    this.fsw = null;
    this.reloadTimer = null;
    this.selfWriteUntil = 0;
    this.ownerToken = crypto.randomBytes(8).toString('hex');
    this.config = readConfig();
    this.bundle = buildBundle(this.config);
  }

  claimPid() {
    try {
      if (fs.existsSync(PID_FILE)) {
        const raw = fs.readFileSync(PID_FILE, 'utf8').trim();
        const prev = raw.startsWith('{') ? JSON.parse(raw) : { pid: parseInt(raw, 10) };
        if (Number.isInteger(prev?.pid) && prev.pid > 0 && prev.pid !== process.pid) {
          try {
            process.kill(prev.pid, 0);
            process.kill(prev.pid);
          } catch {}
        }
      }
    } catch {}
    try {
      writeFileAtomicSync(
        PID_FILE,
        JSON.stringify({ pid: process.pid, token: this.ownerToken, startedAt: Date.now() })
      );
    } catch {}
  }

  releasePid() {
    try {
      if (!fs.existsSync(PID_FILE)) return;
      const cur = JSON.parse(fs.readFileSync(PID_FILE, 'utf8'));
      if (cur?.token === this.ownerToken) fs.unlinkSync(PID_FILE);
    } catch {}
  }

  rebuildBundle() {
    this.config = readConfig();
    this.bundle = buildBundle(this.config);
  }

  async refreshEntryScript(entry) {
    if (!entry || entry.session.closed) return;
    if (entry.scriptId) {
      await entry.session
        .send('Page.removeScriptToEvaluateOnNewDocument', { identifier: entry.scriptId })
        .catch(() => {});
      entry.scriptId = null;
    }
    const added = await entry.session
      .send('Page.addScriptToEvaluateOnNewDocument', { source: this.bundle.expr })
      .catch(() => null);
    entry.scriptId = added?.identifier || null;
  }

  async attachTarget(target) {
    const wsUrl = target.webSocketDebuggerUrl;
    if (this.sessions.has(wsUrl)) return;
    const placeholder = { connecting: true, session: { closed: true } };
    this.sessions.set(wsUrl, placeholder);

    try {
      const session = await CdpSession.connect(wsUrl);
      const entry = { wsUrl, title: target.title || target.url, session, scriptId: null, verified: false };
      this.sessions.set(wsUrl, entry);

      session.onClose = () => {
        if (this.sessions.get(wsUrl) === entry) this.sessions.delete(wsUrl);
      };

      await session.send('Page.enable').catch(() => {});
      await session.send('Runtime.enable').catch(() => {});
      await session.send('Runtime.addBinding', { name: BINDING_NAME }).catch(() => {});

      session.on('Runtime.bindingCalled', async (params) => {
        if (params?.name !== BINDING_NAME) return;
        let msg;
        try { msg = JSON.parse(params.payload); } catch { return; }
        if (msg?.action === 'save-config' && msg.config) {
          try {
            this.selfWriteUntil = Date.now() + 1200;
            if (writeConfig(msg.config)) {
              this.rebuildBundle();
              const pushExpr = buildConfigPushExpr(this.config);
              for (const other of this.sessions.values()) {
                if (!other || other.connecting || other.session.closed) continue;
                await this.refreshEntryScript(other);
                if (other !== entry) {
                  await other.session.evaluate(pushExpr).catch(() => {});
                }
              }
            }
          } catch (err) {
            log(`[binding] save-config failed: ${err?.message || err}`);
          }
        }
      });

      const res = await session
        .evaluate(this.bundle.expr)
        .catch((err) => ({ ok: false, status: 'eval-err', error: err.message }));
      if (res && res.status === 'skipped-non-host') {
        await session.send('Runtime.removeBinding', { name: BINDING_NAME }).catch(() => {});
        session.close();
        this.sessions.delete(wsUrl);
        return;
      }

      await this.refreshEntryScript(entry);
      entry.verified = true;
      log(`[+] attached: ${entry.title} -> ${JSON.stringify(res)}`);
    } catch (err) {
      if (this.sessions.get(wsUrl) === placeholder) this.sessions.delete(wsUrl);
      log(`[!] attach failed (${target.title || wsUrl}): ${err?.message || err}`);
    }
  }

  async verifyEntry(entry) {
    if (!entry || entry.connecting || entry.session.closed) return;
    try {
      const check = await entry.session.evaluate(
        `(() => { const r = window.__agAsciiSharkRuntime; return r ? { alive: true, hash: r.codeHash } : { alive: false }; })()`,
        2500
      );
      if (!check?.alive || check.hash !== this.bundle.codeHash) {
        await this.refreshEntryScript(entry);
        await entry.session.evaluate(this.bundle.expr).catch(() => {});
      }
    } catch {}
  }

  async tick() {
    if (this.busy) return { skipped: true };
    this.busy = true;
    try {
      const port = readPort();
      if (!port) return { port: null, attached: 0 };
      let pages;
      try {
        pages = await listEligiblePages(port);
      } catch {
        return { port, attached: this.sessions.size, unreachable: true };
      }

      const activeUrls = new Set(pages.map((p) => p.webSocketDebuggerUrl));
      for (const [wsUrl, entry] of this.sessions.entries()) {
        if (entry.connecting) continue;
        if (entry.session.closed || !activeUrls.has(wsUrl)) {
          entry.session.close();
          this.sessions.delete(wsUrl);
        }
      }

      await Promise.allSettled(
        pages.map((page) => {
          const existing = this.sessions.get(page.webSocketDebuggerUrl);
          if (!existing) return this.attachTarget(page);
          return this.verifyEntry(existing);
        })
      );

      const attachedCount = [...this.sessions.values()].filter(
        (e) => e && !e.connecting && !e.session.closed
      ).length;
      return { port, attached: attachedCount, pages: pages.map((p) => p.title || p.url) };
    } finally {
      this.busy = false;
    }
  }

  watchConfigFile() {
    try {
      const dir = path.dirname(CONFIG_FILE);
      const base = path.basename(CONFIG_FILE).toLowerCase();
      fs.mkdirSync(dir, { recursive: true });
      this.fsw = fs.watch(dir, { persistent: false }, (_ev, filename) => {
        if (!this.running) return;
        if (filename && path.basename(String(filename)).toLowerCase() !== base) return;
        if (Date.now() < this.selfWriteUntil) return;
        clearTimeout(this.reloadTimer);
        this.reloadTimer = setTimeout(async () => {
          if (!this.running) return;
          this.rebuildBundle();
          const pushExpr = buildConfigPushExpr(this.config);
          for (const entry of this.sessions.values()) {
            if (!entry || entry.connecting || entry.session.closed) continue;
            await this.refreshEntryScript(entry);
            await entry.session.evaluate(pushExpr).catch(() => {});
          }
        }, 160);
        this.reloadTimer.unref?.();
      });
      this.fsw.unref?.();
    } catch {}
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.claimPid();
    log(`[boot] ASCII Shark Daemon started (pid=${process.pid})`);
    this.watchConfigFile();
    this.timer = setInterval(() => { void this.tick(); }, 2500);
    void this.tick();
  }

  async stop(cleanPageDom = true) {
    this.running = false;
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    if (this.reloadTimer) { clearTimeout(this.reloadTimer); this.reloadTimer = null; }
    if (this.fsw) { try { this.fsw.close(); } catch {} this.fsw = null; }
    const entries = [...this.sessions.values()].filter((e) => e && !e.connecting && !e.session.closed);
    await Promise.allSettled(
      entries.map(async (entry) => {
        if (entry.scriptId) {
          await entry.session
            .send('Page.removeScriptToEvaluateOnNewDocument', { identifier: entry.scriptId })
            .catch(() => {});
        }
        await entry.session.send('Runtime.removeBinding', { name: BINDING_NAME }).catch(() => {});
        if (cleanPageDom) {
          await entry.session.evaluate(REMOVE_EXPRESSION, 2500).catch(() => {});
        }
        entry.session.close();
      })
    );
    this.sessions.clear();
    this.releasePid();
    log('[stop] ASCII Shark Daemon stopped');
  }
}

async function runRemoveOnce() {
  const port = readPort();
  if (!port) {
    console.log(JSON.stringify({ ok: true, removed: 0, reason: 'no-port' }));
    return;
  }
  const pages = await listEligiblePages(port);
  let removed = 0;
  for (const page of pages) {
    let session = null;
    try {
      session = await CdpSession.connect(page.webSocketDebuggerUrl);
      await session.evaluate(REMOVE_EXPRESSION);
      removed += 1;
    } catch {} finally {
      session?.close();
    }
  }
  console.log(JSON.stringify({ ok: true, removed }));
}

const args = new Set(process.argv.slice(2));
if (args.has('--remove')) {
  runRemoveOnce().then(() => process.exit(0)).catch((err) => { console.error(err); process.exit(1); });
} else if (args.has('--once')) {
  const daemon = new AsciiSharkDaemon();
  daemon.tick().then(async (res) => {
    console.log(JSON.stringify({ ok: true, ...res }, null, 2));
    await daemon.stop(false);
    process.exit(0);
  }).catch(async (err) => {
    console.error(err);
    await daemon.stop(false);
    process.exit(1);
  });
} else {
  const daemon = new AsciiSharkDaemon();
  daemon.start();
  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    await daemon.stop(true);
    process.exit(0);
  };
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) {
    process.on(sig, () => { void shutdown(); });
  }
  process.on('uncaughtException', (err) => log(`[!] uncaughtException: ${err?.stack || err}`));
  process.on('unhandledRejection', (err) => log(`[!] unhandledRejection: ${err?.stack || err}`));
}
