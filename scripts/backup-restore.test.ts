import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  databaseProblems,
  partProblems,
  RESTORE_FTS_ROWID,
  restoreSql,
} from "../worker/scripts/backup-restore";
import {
  type Manifest,
  PAGE_BYTES,
  PAGE_ROWS,
  pageQuery,
  RESTORE_COUNTER,
  SPLIT_BYTES,
} from "../worker/src/backup/sql";
import type { Env } from "../worker/src/env";
import { deletePermanently } from "../worker/src/mail/trash";

// The restore tool's checks (worker/scripts/backup-restore.ts) on files in a temporary directory
// and an in-memory SQLite database; no wrangler call is made.

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Writes each table's parts and returns the manifest that describes them. */
function exportOf(tables: Record<string, string[]>): { manifest: Manifest; dir: string } {
  const dir = mkdtempSync(join(tmpdir(), "restore-test-"));
  dirs.push(dir);
  const manifest: Manifest = {
    format: 1,
    exportId: "2026-11-19T0300Z",
    startedAt: 0,
    finishedAt: 0,
    migration: null,
    tables: Object.entries(tables).map(([name, texts]) => ({
      name,
      rows: texts.length,
      lastRowid: texts.length,
      parts: texts.map((text, seq) => {
        const file = `part-${name}-${String(seq).padStart(5, "0")}.sql`;
        writeFileSync(join(dir, file), text);
        const md5 = createHash("md5").update(text).digest("hex");
        return { key: `backups/d1/2026-11-19T0300Z/${file}`, bytes: Buffer.byteLength(text), md5 };
      }),
    })),
  };
  return { manifest, dir };
}

const M8 = `INSERT INTO "messages" ("id","subject","seq","spam","spam_at","from_key") VALUES ('a','x',1,0,NULL,NULL);\n`;
const M7 = `INSERT INTO "messages" ("id","subject") VALUES ('b','y');\n`;

describe("partProblems", () => {
  test("refuses an export whose parts of one table have different column sets", () => {
    const { manifest, dir } = exportOf({ messages: [M8, M7] });
    expect(partProblems(manifest, dir)).toEqual([
      "messages: the parts have different columns (part-messages-00000.sql: 6, part-messages-00001.sql: 2); the export was written by two versions of the Worker, restore another export",
    ]);
  });

  test("accepts an export written wholly by one version, M7 included", () => {
    const split = `INSERT INTO "messages" ("id","subject") VALUES ('c','');\nUPDATE "messages" SET "subject" = "subject" || 'long' WHERE "id" = 'c';\n`;
    expect(partProblems(...withDir(exportOf({ messages: [M7, split, ""] })))).toEqual([]);
    expect(partProblems(...withDir(exportOf({ messages: [M8, M8] })))).toEqual([]);
  });

  test("reads only the first INSERT of a part, not a stored value that looks like one", () => {
    const part = [
      `INSERT INTO "drafts" ("id","body") VALUES ('a','hi`,
      `INSERT INTO "drafts" (x) VALUES (');`,
      "",
    ].join("\n");
    expect(partProblems(...withDir(exportOf({ drafts: [part, part] })))).toEqual([]);
  });
});

const withDir = ({ manifest, dir }: { manifest: Manifest; dir: string }) =>
  [manifest, dir] as const;

/** A part as the Worker writes it: the export's own page query, run on SQLite. */
function realPart(columns: string[]): string {
  const db = new Database(":memory:");
  db.run(`CREATE TABLE messages (${columns.join(", ")})`);
  db.run(`INSERT INTO messages VALUES (${columns.map(() => "'v'").join(", ")})`);
  const table = { name: "messages", columns, key: ["id"] };
  const rows = db.query(pageQuery(table)).all(0, PAGE_ROWS, PAGE_BYTES, SPLIT_BYTES) as {
    s: string;
  }[];
  return `${rows.map((r) => r.s).join("\n")}\n`;
}

test("partProblems reads the column list of the Worker's own INSERT text", () => {
  const m8 = realPart(["id", "subject", "seq", "spam"]);
  const m7 = realPart(["id", "subject"]);
  expect(partProblems(...withDir(exportOf({ messages: [m8, m8] })))).toEqual([]);
  expect(partProblems(...withDir(exportOf({ messages: [m8, m7] })))).toHaveLength(1);
});

describe("databaseProblems", () => {
  const restored = (rows: [string, number][]) => {
    const db = new Database(":memory:");
    db.run("CREATE TABLE messages (id TEXT PRIMARY KEY, seq INTEGER)");
    for (const [id, seq] of rows) db.run("INSERT INTO messages VALUES (?, ?)", [id, seq]);
    return <T>(sql: string) => db.query(sql).all() as T[];
  };
  const manifest = (rows: number) => exportOf({ messages: Array(rows).fill(M7) }).manifest;

  test("fails a restore where two messages hold the same seq", () => {
    const run = restored([
      ["a", 1],
      ["b", 2],
      ["c", 2],
    ]);
    expect(databaseProblems(manifest(3), run).problems).toEqual([
      "messages: seq 2 is held by 2 rows; the counter would hand out a seq that a row already has",
    ]);
  });

  test("passes counts that match, distinct seq values and no foreign key problem", () => {
    const run = restored([
      ["a", 1],
      ["b", 2],
    ]);
    expect(databaseProblems(manifest(2), run)).toEqual({ problems: [], notes: [] });
    expect(databaseProblems(manifest(3), run).problems).toEqual(["messages: 2 rows, manifest 3"]);
  });
});

describe("restoreSql", () => {
  const migrations = join(import.meta.dir, "..", "worker", "migrations");
  const migrate = (db: Database, upTo: (name: string) => boolean) => {
    for (const file of readdirSync(migrations)
      .filter((f) => f.endsWith(".sql") && upTo(f))
      .sort()) {
      db.exec(
        readFileSync(join(migrations, file), "utf8").replaceAll("--> statement-breakpoint", ""),
      );
    }
  };
  const M7_ROW = `INSERT INTO "messages" ("id","address_id","direction","status","envelope_from","envelope_to","raw_size","r2_key","received_at") VALUES ('m7','1','in','stored','a@example.com','b@example.com',1,'k',1);\n`;

  test("imports an export from before 0016 into a database at its migration, then 0016 numbers it", () => {
    const db = new Database(":memory:");
    migrate(db, (f) => f < "0016");
    const { manifest, dir } = exportOf({ messages: [M7_ROW] });
    db.exec(restoreSql({ ...manifest, migration: "0015_backups.sql" }, dir));
    migrate(db, (f) => f.startsWith("0016"));
    expect(db.query("SELECT seq FROM messages WHERE id = 'm7'").get()).toEqual({ seq: 1 });
    expect(db.query("SELECT value FROM counters WHERE name = 'messages_seq'").get()).toEqual({
      value: 1,
    });
  });

  test("moves the counter past the restored seq values of an export from 0016 on", () => {
    const { manifest, dir } = exportOf({ messages: [M8] });
    expect(restoreSql(manifest, dir)).toContain(RESTORE_COUNTER);
    const old = exportOf({ messages: [M7] });
    expect(restoreSql(old.manifest, old.dir)).not.toContain(RESTORE_COUNTER);
  });

  test("cleans premature FTS rows on restore so reparse, resend and purge leave no orphan FTS", async () => {
    const db = new Database(":memory:");
    migrate(db, () => true);
    // Source exported trashed A (fts_rowid = 1), stored B (NULL), sending C (NULL) and parsed D
    // (fts_rowid = 10). Before messages_fts was exported, A was purged, B was parsed (reusing
    // rowid 1), and C finished sending (rowid 2).
    const msgA = `INSERT INTO "messages" ("id","address_id","direction","status","envelope_from","envelope_to","raw_size","r2_key","trashed","trashed_at","received_at","seq","fts_rowid") VALUES ('a',1,'in','parsed','s@x','r@x',1,'k1',1,100,1000,1,1);\n`;
    const msgB = `INSERT INTO "messages" ("id","address_id","direction","status","envelope_from","envelope_to","raw_size","r2_key","trashed","trashed_at","received_at","seq","fts_rowid") VALUES ('b',1,'in','stored','s@x','r@x',1,'k2',0,NULL,2000,2,NULL);\n`;
    const msgC = `INSERT INTO "messages" ("id","address_id","direction","status","envelope_from","envelope_to","raw_size","r2_key","trashed","trashed_at","received_at","seq","fts_rowid") VALUES ('c',1,'out','sending','r@x','s@x',1,'k3',0,NULL,2500,3,NULL);\n`;
    const msgD = `INSERT INTO "messages" ("id","address_id","direction","status","envelope_from","envelope_to","raw_size","r2_key","trashed","trashed_at","received_at","seq","fts_rowid") VALUES ('d',1,'in','parsed','s@x','r@x',1,'k4',0,NULL,3000,4,10);\n`;
    const ftsB = `INSERT INTO "messages_fts" ("rowid","message_id","subject","sender","body") VALUES (1,'b','subj b','s@x','body b');\n`;
    const ftsC = `INSERT INTO "messages_fts" ("rowid","message_id","subject","sender","body") VALUES (2,'c','subj c','r@x','body c');\n`;
    const ftsD = `INSERT INTO "messages_fts" ("rowid","message_id","subject","sender","body") VALUES (10,'d','subj d','s@x','body d');\n`;
    const { manifest, dir } = exportOf({
      messages: [msgA + msgB + msgC + msgD],
      messages_fts: [ftsB + ftsC + ftsD],
    });
    const fixedManifest: Manifest = {
      ...manifest,
      migration: "0017_fts_rowid.sql",
      tables: manifest.tables.map((t) => ({
        ...t,
        rows: t.name === "messages" ? 4 : 3,
      })),
    };
    const sql = restoreSql(fixedManifest, dir);
    for (const stmt of RESTORE_FTS_ROWID) expect(sql).toContain(stmt);
    db.exec(sql);
    expect(databaseProblems(fixedManifest, (q) => db.query(q).all() as never[])).toEqual({
      problems: [],
      notes: ["messages_fts: 2 row(s) without a parent removed"],
    });
    expect(db.query("SELECT id, fts_rowid FROM messages ORDER BY id").all()).toEqual([
      { id: "a", fts_rowid: null },
      { id: "b", fts_rowid: null },
      { id: "c", fts_rowid: null },
      { id: "d", fts_rowid: 10 },
    ]);

    // After restore, consumer parses B and send finishes C, each inserting its single FTS row.
    db.exec(`
      INSERT INTO messages_fts (message_id, subject, sender, body)
        SELECT id, 'subj b', 's@x', 'body b' FROM messages WHERE id = 'b' AND status = 'stored';
      UPDATE messages SET status = 'parsed', fts_rowid = last_insert_rowid()
        WHERE id = 'b' AND status = 'stored';
      INSERT INTO messages_fts (message_id, subject, sender, body)
        SELECT id, 'subj c', 'r@x', 'body c' FROM messages WHERE id = 'c' AND status = 'sending';
      UPDATE messages SET status = 'sent', fts_rowid = last_insert_rowid()
        WHERE id = 'c' AND status = 'sending';
      UPDATE messages SET trashed = 1, trashed_at = 200 WHERE id IN ('b', 'c');
    `);

    // Minimal D1 adapter over the in-memory SQLite DB to exercise the real deletePermanently().
    type SqlStmt = { sql: string; params: unknown[] };
    const execStmt = (st: SqlStmt) => ({
      results: db.query(st.sql).all(...(st.params as never[])),
    });
    const wrap = (sql: string, params: unknown[] = []): D1PreparedStatement =>
      ({
        sql,
        params,
        bind: (...p: unknown[]) => wrap(sql, p),
        all: async () => execStmt({ sql, params }),
        run: async () => execStmt({ sql, params }),
        first: async () => execStmt({ sql, params }).results[0] ?? null,
      }) as unknown as D1PreparedStatement;
    const d1 = {
      prepare: (q: string) => wrap(q),
      batch: async (list: unknown[]) => db.transaction(() => (list as SqlStmt[]).map(execStmt))(),
    } as unknown as D1Database;
    const deletedKeys: string[] = [];
    const env = {
      DB: d1,
      MAIL: { delete: async (keys: string[]) => deletedKeys.push(...keys) },
    } as unknown as Env;

    const { deleted } = await deletePermanently(env, "trash", ["a", "b", "c"]);
    expect(deleted.sort()).toEqual(["a", "b", "c"]);
    expect(deletedKeys.sort()).toEqual(["k1", "k2", "k3"]);
    expect(db.query("SELECT id FROM messages ORDER BY id").all()).toEqual([{ id: "d" }]);
    expect(db.query("SELECT rowid, message_id FROM messages_fts ORDER BY rowid").all()).toEqual([
      { rowid: 10, message_id: "d" },
    ]);
  });
});
