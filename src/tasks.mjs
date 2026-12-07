import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { catalog, execute, mockModels, select } from './executor.mjs';

const decode = row => ({ ...row, initial: JSON.parse(row.initial), selection: JSON.parse(row.selection),
  usage: JSON.parse(row.usage), cancel_requested: Boolean(row.cancel_requested) });

export class Tasks {
  constructor({ directory, mode = 'mock', executor = execute, timeout = 120000 }) {
    if (!['mock', 'codex'].includes(mode)) throw Error('INVALID_EXECUTOR_MODE');
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    this.directory = directory; this.mode = mode; this.executor = executor; this.timeout = timeout;
    this.db = new DatabaseSync(join(directory, 'tasks.sqlite'));
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS tasks(
        id TEXT PRIMARY KEY, mode TEXT NOT NULL, request TEXT NOT NULL, initial TEXT NOT NULL,
        selection TEXT NOT NULL, status TEXT NOT NULL, pid INTEGER, started INTEGER, finished INTEGER,
        receipt TEXT, output TEXT, usage TEXT, error TEXT, cancel_requested INTEGER DEFAULT 0, review TEXT
      );
      CREATE UNIQUE INDEX IF NOT EXISTS one_running ON tasks(status) WHERE status='running';
    `);
  }

  close() {
    if (this.db.isOpen) this.db.close();
  }

  get(id) {
    const row = this.db.prepare('SELECT * FROM tasks WHERE id=? AND mode=?').get(id, this.mode);
    if (!row) throw Error('TASK_NOT_FOUND');
    return decode(row);
  }

  recover() {
    const stuck = this.db.prepare("SELECT id,pid,started FROM tasks WHERE status='running'").get();
    if (!stuck) return;
    let dead = false;
    try { process.kill(stuck.pid, 0); } catch (e) {
      dead = e.code === 'ESRCH';
    }
    const now = Date.now();
    if (dead || (Number.isFinite(stuck.started) && now - stuck.started > this.timeout + 30000))
      this.db.prepare("UPDATE tasks SET status='interrupted', finished=? WHERE id=? AND pid=? AND status='running'").run(now, stuck.id, stuck.pid);
  }

  models(signal) { return this.mode === 'mock' ? mockModels : catalog(signal); }

  async plan(id, request, settings, signal) {
    const initial = JSON.stringify({ model: settings.model ?? null, effort: settings.effort ?? null });
    const existing = this.db.prepare('SELECT id FROM tasks WHERE id=?').get(id);
    if (!existing) {
      const selection = select(await this.models(signal), settings);
      this.db.prepare("INSERT OR IGNORE INTO tasks(id,mode,request,initial,selection,status) VALUES(?,?,?,?,?,'planned')")
        .run(id, this.mode, request, initial, JSON.stringify(selection));
    }
    const job = this.get(id);
    if (job.request !== request || JSON.stringify(job.initial) !== initial) throw Error('ID_CONFLICT');
    return job;
  }

  async amend(id, settings, signal) {
    const current = this.get(id);
    if (current.status !== 'planned') throw Error('ALREADY_STARTED');
    const selection = select(await this.models(signal), { ...current.selection, ...settings });
    const change = this.db.prepare("UPDATE tasks SET selection=? WHERE id=? AND status='planned' AND selection=?")
      .run(JSON.stringify(selection), id, JSON.stringify(current.selection));
    if (!change.changes) throw Error('STATE_CHANGED');
    return this.get(id);
  }

  cancel(id) {
    this.get(id);
    this.db.prepare("UPDATE tasks SET cancel_requested=1, status=CASE WHEN status='planned' THEN 'cancelled' ELSE status END WHERE id=? AND status IN ('planned','running')").run(id);
    return this.get(id);
  }

  review(id, note) {
    const job = this.get(id);
    if (job.status === 'reviewed' && job.review === note) return job;
    if (!this.db.prepare("UPDATE tasks SET status='reviewed',review=? WHERE id=? AND status='awaiting_review'").run(note, id).changes)
      throw Error('NOT_AWAITING_REVIEW');
    return this.get(id);
  }

  async run(id, signal) {
    this.db.exec('BEGIN IMMEDIATE');
    let job;
    try {
      this.recover();
      job = this.get(id);
      if (job.status !== 'planned') { this.db.exec('COMMIT'); return job; }
      if (this.db.prepare("SELECT id FROM tasks WHERE status='running'").get()) throw Error('BUSY');
      if (this.mode === 'codex') {
        const count = this.db.prepare("SELECT count(*) n FROM tasks WHERE mode='codex' AND started>=?").get(Date.now()-86400000).n;
        if (count >= 6) throw Error('DAILY_START_LIMIT');
      }
      this.db.prepare("UPDATE tasks SET status='running',pid=?,started=? WHERE id=?").run(process.pid, Date.now(), id);
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }

    const stop = new AbortController();
    const cancel = () => stop.abort(Error('cancelled'));
    const timer = setTimeout(() => stop.abort(Error('timeout')), this.timeout);
    const poll = setInterval(() => { if (this.get(id).cancel_requested) cancel(); }, 50);
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    let jobDir;
    try {
      jobDir = mkdtempSync(join(this.directory, 'job-'));
      const result = await this.executor({ ...job, directory: jobDir, signal: stop.signal });
      if (this.get(id).cancel_requested) cancel();
      stop.signal.throwIfAborted();
      this.db.prepare("UPDATE tasks SET status=CASE WHEN cancel_requested=1 THEN 'cancelled' ELSE 'awaiting_review' END, receipt=?,output=?,usage=?,finished=? WHERE id=? AND status='running'")
        .run(randomUUID(), result.output, JSON.stringify(result.usage ?? null), Date.now(), id);
    } catch (e) {
      const status = stop.signal.aborted ? stop.signal.reason.message : 'failed';
      this.db.prepare("UPDATE tasks SET status=?,error=?,finished=? WHERE id=? AND status='running'").run(status, String(e.message).slice(0,400), Date.now(), id);
    } finally {
      clearInterval(poll);
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      if (jobDir) rmSync(jobDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
    return this.get(id);
  }
}
