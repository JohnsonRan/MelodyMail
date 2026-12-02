import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { deletePermanently } from "../src/mail/trash";

// Migration 0017 on a database that already holds rows (worker/AGENTS.md, "Compatibility"). The
// second database starts empty in this file; the main one is migrated by the setup file.

const db = env.RESTORE_DB;
const before = env.TEST_MIGRATIONS.filter((m) => m.name < "0017");
const m0017 = env.TEST_MIGRATIONS.filter((m) => m.name.startsWith("0017"));

describe("migration 0017", () => {
  it("backfills fts_rowid from messages_fts and deletes by rowid afterwards", async () => {
    await applyD1Migrations(db, before);
    await db.batch([
      db.prepare(
        `INSERT INTO messages (id, address_id, direction, status, envelope_from, envelope_to,
           raw_size, r2_key, trashed, trashed_at, received_at)
         VALUES ('m1', 1, 'in', 'parsed', 'a@b.c', 'd@e.f', 1, 'raw/m1', 1, 100, 1000)`,
      ),
      db.prepare(
        `INSERT INTO messages (id, address_id, direction, status, envelope_from, envelope_to,
           raw_size, r2_key, trashed, trashed_at, received_at)
         VALUES ('m2', 1, 'in', 'parsed', 'a@b.c', 'd@e.f', 1, 'raw/m2', 0, NULL, 2000)`,
      ),
      db.prepare(
        `INSERT INTO messages (id, address_id, direction, status, envelope_from, envelope_to,
           raw_size, r2_key, received_at)
         VALUES ('m3', 1, 'in', 'stored', 'a@b.c', 'd@e.f', 1, 'raw/m3', 3000)`,
      ),
      db.prepare(
        "INSERT INTO messages_fts (message_id, subject, sender, body) VALUES ('m1', 's1', 'a@b.c', 'first')",
      ),
      db.prepare(
        "INSERT INTO messages_fts (message_id, subject, sender, body) VALUES ('m2', 's2', 'a@b.c', 'second')",
      ),
    ]);

    await applyD1Migrations(db, m0017);

    const fts = await db.prepare("SELECT rowid, message_id FROM messages_fts ORDER BY rowid").all<{
      rowid: number;
      message_id: string;
    }>();
    const rows = await db
      .prepare("SELECT id, fts_rowid AS ftsRowid FROM messages ORDER BY id")
      .all<{ id: string; ftsRowid: number | null }>();
    expect(rows.results).toEqual([
      { id: "m1", ftsRowid: fts.results[0]?.rowid },
      { id: "m2", ftsRowid: fts.results[1]?.rowid },
      { id: "m3", ftsRowid: null },
    ]);

    // Deleting the backfilled Trash row removes only its FTS entry via fts_rowid.
    await deletePermanently({ ...env, DB: db }, "trash", ["m1"]);
    const remaining = await db
      .prepare("SELECT message_id FROM messages_fts ORDER BY rowid")
      .all<{ message_id: string }>();
    expect(remaining.results).toEqual([{ message_id: "m2" }]);

    // A row written by pre-0017 code (fts_rowid NULL despite being parsed) still drops its FTS row,
    // and both the FTS delete and the message delete roll back together if the batch fails.
    await db.batch([
      db.prepare(
        `INSERT INTO messages (id, address_id, direction, status, envelope_from, envelope_to,
           raw_size, r2_key, trashed, trashed_at, received_at)
         VALUES ('legacy', 1, 'in', 'parsed', 'a@b.c', 'd@e.f', 1, 'raw/legacy', 1, 200, 4000)`,
      ),
      db.prepare(
        "INSERT INTO messages_fts (message_id, subject, sender, body) VALUES ('legacy', 'sl', 'a@b.c', 'legacy')",
      ),
    ]);
    await db
      .prepare(
        `CREATE TRIGGER fail_legacy_delete BEFORE DELETE ON messages WHEN OLD.id = 'legacy'
         BEGIN SELECT RAISE(ABORT, 'injected_delete_failure'); END`,
      )
      .run();
    await expect(deletePermanently({ ...env, DB: db }, "trash", ["legacy"])).rejects.toThrow(
      /injected_delete_failure/,
    );
    await db.prepare("DROP TRIGGER fail_legacy_delete").run();
    const afterAbort = await db
      .prepare("SELECT message_id FROM messages_fts ORDER BY rowid")
      .all<{ message_id: string }>();
    expect(afterAbort.results).toEqual([{ message_id: "m2" }, { message_id: "legacy" }]);

    await deletePermanently({ ...env, DB: db }, "trash", ["legacy"]);
    const afterLegacy = await db
      .prepare("SELECT message_id FROM messages_fts ORDER BY rowid")
      .all<{ message_id: string }>();
    expect(afterLegacy.results).toEqual([{ message_id: "m2" }]);

    // A stale fts_rowid pointing to another message's FTS entry must never delete that other row.
    const m2Rowid = fts.results[1]?.rowid;
    await db
      .prepare(
        `INSERT INTO messages (id, address_id, direction, status, envelope_from, envelope_to,
           raw_size, r2_key, trashed, trashed_at, fts_rowid, received_at)
         VALUES ('stale', 1, 'in', 'parsed', 'a@b.c', 'd@e.f', 1, 'raw/stale', 1, 300, ?, 5000)`,
      )
      .bind(m2Rowid)
      .run();
    await deletePermanently({ ...env, DB: db }, "trash", ["stale"]);
    const afterStale = await db
      .prepare("SELECT message_id FROM messages_fts ORDER BY rowid")
      .all<{ message_id: string }>();
    expect(afterStale.results).toEqual([{ message_id: "m2" }]);
  });
});
