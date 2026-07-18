import { Database } from "bun:sqlite";
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";

export interface StoredSession {
  id: string;
  projectPath: string;
  provider: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredEvent {
  id: number;
  sessionId: string;
  type: string;
  payload: unknown;
  createdAt: string;
}

export interface UsageRecord {
  sessionId: string;
  turnId: string;
  localDate: string;
  model: string;
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  costUsd: number;
}

export class SessionStore {
  private constructor(private readonly database: Database) {}

  static async open(path: string): Promise<SessionStore> {
    await mkdir(dirname(path), { recursive: true });
    const database = new Database(path, { create: true, strict: true });
    database.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    database.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        project_path TEXT NOT NULL,
        provider TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS approvals (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        risk TEXT NOT NULL,
        summary TEXT NOT NULL,
        approved INTEGER NOT NULL,
        phrase_matched INTEGER NOT NULL,
        operations_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS usage_ledger (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
        turn_id TEXT NOT NULL,
        local_date TEXT NOT NULL,
        model TEXT NOT NULL,
        input_tokens INTEGER NOT NULL,
        cached_input_tokens INTEGER NOT NULL,
        cache_write_tokens INTEGER NOT NULL,
        output_tokens INTEGER NOT NULL,
        reasoning_tokens INTEGER NOT NULL,
        cost_usd REAL NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS usage_date_idx ON usage_ledger(local_date);
      CREATE INDEX IF NOT EXISTS usage_turn_idx ON usage_ledger(turn_id);
    `);
    return new SessionStore(database);
  }

  close(): void {
    this.database.close();
  }

  createSession(projectPath: string, provider: string, id: string = crypto.randomUUID(), now = new Date()): StoredSession {
    const timestamp = now.toISOString();
    this.database.query("INSERT INTO sessions (id, project_path, provider, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
      .run(id, projectPath, provider, timestamp, timestamp);
    return { id, projectPath, provider, createdAt: timestamp, updatedAt: timestamp };
  }

  listSessions(projectPath?: string): StoredSession[] {
    const rows = projectPath
      ? this.database.query("SELECT * FROM sessions WHERE project_path = ? ORDER BY updated_at DESC").all(projectPath)
      : this.database.query("SELECT * FROM sessions ORDER BY updated_at DESC").all();
    return (rows as Array<Record<string, unknown>>).map((row) => ({
      id: row.id as string,
      projectPath: row.project_path as string,
      provider: row.provider as string,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    }));
  }

  getSession(id: string): StoredSession | undefined {
    const row = this.database.query("SELECT * FROM sessions WHERE id = ?").get(id) as Record<string, unknown> | null;
    if (!row) return undefined;
    return {
      id: row.id as string,
      projectPath: row.project_path as string,
      provider: row.provider as string,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
    };
  }

  appendEvent(sessionId: string, type: string, payload: unknown, now = new Date()): void {
    const timestamp = now.toISOString();
    const transaction = this.database.transaction(() => {
      this.database.query("INSERT INTO events (session_id, type, payload_json, created_at) VALUES (?, ?, ?, ?)")
        .run(sessionId, type, JSON.stringify(payload), timestamp);
      this.database.query("UPDATE sessions SET updated_at = ? WHERE id = ?").run(timestamp, sessionId);
    });
    transaction();
  }

  events(sessionId: string): StoredEvent[] {
    const rows = this.database.query("SELECT * FROM events WHERE session_id = ? ORDER BY id").all(sessionId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: row.id as number,
      sessionId: row.session_id as string,
      type: row.type as string,
      payload: JSON.parse(row.payload_json as string) as unknown,
      createdAt: row.created_at as string,
    }));
  }

  recordApproval(
    sessionId: string,
    value: { risk: string; summary: string; approved: boolean; phraseMatched: boolean; operations: unknown },
    now = new Date(),
  ): void {
    this.database.query("INSERT INTO approvals (session_id, risk, summary, approved, phrase_matched, operations_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(sessionId, value.risk, value.summary, value.approved ? 1 : 0, value.phraseMatched ? 1 : 0, JSON.stringify(value.operations), now.toISOString());
  }

  recordUsage(record: UsageRecord, now = new Date()): void {
    this.database.query(`INSERT INTO usage_ledger (
      session_id, turn_id, local_date, model, input_tokens, cached_input_tokens,
      cache_write_tokens, output_tokens, reasoning_tokens, cost_usd, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        record.sessionId,
        record.turnId,
        record.localDate,
        record.model,
        record.inputTokens,
        record.cachedInputTokens,
        record.cacheWriteTokens,
        record.outputTokens,
        record.reasoningTokens,
        record.costUsd,
        now.toISOString(),
      );
  }

  usageForDay(localDate: string): number {
    const row = this.database.query("SELECT COALESCE(SUM(cost_usd), 0) AS total FROM usage_ledger WHERE local_date = ?").get(localDate) as { total: number };
    return row.total;
  }

  usageForTurn(turnId: string): number {
    const row = this.database.query("SELECT COALESCE(SUM(cost_usd), 0) AS total FROM usage_ledger WHERE turn_id = ?").get(turnId) as { total: number };
    return row.total;
  }
}
