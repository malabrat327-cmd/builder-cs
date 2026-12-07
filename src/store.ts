import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { AppRecord, MiniAppSpec, MiniAppSpecSchema } from "./types.js";

interface AppRow {
  slug: string;
  owner_telegram_id: number;
  prompt_history: string;
  spec_json: string;
  counter: number;
  selected_ids: string;
  updated_at: string;
}

class SqliteStore {
  private db: Database.Database;

  constructor(dbPath: string = process.env.DB_PATH || "./data/app.db") {
    const resolvedPath = path.resolve(dbPath);
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

    this.db = new Database(resolvedPath);
    this.db.pragma("journal_mode = WAL");
    this.initSchema();
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS apps (
        slug TEXT PRIMARY KEY,
        owner_telegram_id INTEGER NOT NULL,
        prompt_history TEXT NOT NULL,
        spec_json TEXT NOT NULL,
        counter INTEGER NOT NULL DEFAULT 0,
        selected_ids TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_sessions (
        telegram_id INTEGER PRIMARY KEY,
        active_slug TEXT
      );
    `);
  }

  private mapRow(row: AppRow): AppRecord {
    const parsedSpec = MiniAppSpecSchema.parse(JSON.parse(row.spec_json));
    return {
      slug: row.slug,
      ownerTelegramId: row.owner_telegram_id,
      promptHistory: JSON.parse(row.prompt_history) as string[],
      spec: parsedSpec,
      counter: row.counter,
      selectedIds: JSON.parse(row.selected_ids) as string[],
      updatedAt: row.updated_at,
    };
  }

  resetActiveApp(telegramId: number): void {
    this.db
      .prepare(
        `INSERT INTO user_sessions (telegram_id, active_slug)
         VALUES (?, NULL)
         ON CONFLICT(telegram_id) DO UPDATE SET active_slug = NULL`
      )
      .run(telegramId);
  }

  getActiveAppForUser(telegramId: number): AppRecord | undefined {
    const session = this.db
      .prepare("SELECT active_slug FROM user_sessions WHERE telegram_id = ?")
      .get(telegramId) as { active_slug: string | null } | undefined;

    if (!session?.active_slug) {
      return undefined;
    }

    return this.getApp(session.active_slug);
  }

  createOrUpdateApp(
    telegramId: number,
    prompt: string,
    spec: MiniAppSpec,
    existingSlug?: string
  ): AppRecord {
    const slug = existingSlug || spec.slug;
    const existing = this.getApp(slug);
    const now = new Date().toISOString();

    const normalizedSpec: MiniAppSpec = { ...spec, slug };
    const promptHistory = [...(existing?.promptHistory ?? []), prompt];
    const counter = existing?.counter ?? 0;
    const selectedIds = existing?.selectedIds ?? [];

    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO apps (slug, owner_telegram_id, prompt_history, spec_json, counter, selected_ids, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(slug) DO UPDATE SET
             prompt_history = excluded.prompt_history,
             spec_json = excluded.spec_json,
             updated_at = excluded.updated_at`
        )
        .run(
          slug,
          existing?.ownerTelegramId ?? telegramId,
          JSON.stringify(promptHistory),
          JSON.stringify(normalizedSpec),
          counter,
          JSON.stringify(selectedIds),
          now
        );

      this.db
        .prepare(
          `INSERT INTO user_sessions (telegram_id, active_slug)
           VALUES (?, ?)
           ON CONFLICT(telegram_id) DO UPDATE SET active_slug = excluded.active_slug`
        )
        .run(telegramId, slug);
    });

    tx();

    const saved = this.getApp(slug);
    if (!saved) {
      throw new Error(`Не удалось сохранить приложение со slug "${slug}"`);
    }
    return saved;
  }

  getApp(slug: string): AppRecord | undefined {
    const row = this.db
      .prepare("SELECT * FROM apps WHERE slug = ?")
      .get(slug) as AppRow | undefined;

    return row ? this.mapRow(row) : undefined;
  }

  interactWithApp(slug: string, itemId?: string): AppRecord | undefined {
    const current = this.getApp(slug);
    if (!current) {
      return undefined;
    }

    let nextCounter = current.counter;
    const nextSelectedIds = [...current.selectedIds];

    if (!itemId) {
      nextCounter += 1;
    } else {
      const item = current.spec.items.find((i) => i.id === itemId);
      nextCounter += item ? item.pointsDelta : 1;
      if (!nextSelectedIds.includes(itemId)) {
        nextSelectedIds.push(itemId);
      }
    }

    const now = new Date().toISOString();

    this.db
      .prepare(
        `UPDATE apps
         SET counter = ?, selected_ids = ?, updated_at = ?
         WHERE slug = ?`
      )
      .run(nextCounter, JSON.stringify(nextSelectedIds), now, slug);

    return this.getApp(slug);
  }
}

export const store = new SqliteStore();
