// P10-06a: SQLite is the dev/test database, Postgres is the deploy target.
// prisma/schema.postgres.prisma is generated from prisma/schema.prisma, and this
// suite is the guard that the two can never drift: same models, same fields,
// same types, same block attributes — only the datasource provider differs.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const SQLITE_SCHEMA = path.join(process.cwd(), "prisma", "schema.prisma");
const PG_SCHEMA = path.join(process.cwd(), "prisma", "schema.postgres.prisma");
const GENERATOR = path.join(process.cwd(), "scripts", "make-pg-schema.mjs");

const DATASOURCE_RE = /datasource\s+db\s*\{[^}]*\}/;

const sqlite = fs.readFileSync(SQLITE_SCHEMA, "utf8");
const postgres = fs.readFileSync(PG_SCHEMA, "utf8");

function stripComments(src: string): string {
  return src.replace(/\/\/[^\n]*/g, "");
}

type Model = { fields: string[]; attributes: string[] };

/** Model name -> its field lines and `@@` block attributes, whitespace-normalised. */
function parseModels(src: string): Map<string, Model> {
  const models = new Map<string, Model>();
  for (const match of stripComments(src).matchAll(/model\s+(\w+)\s*\{([\s\S]*?)\n\}/g)) {
    const [, name, body] = match;
    const lines = body
      .split("\n")
      .map((line) => line.trim().replace(/\s+/g, " "))
      .filter(Boolean);
    models.set(name, {
      fields: lines.filter((line) => !line.startsWith("@@")),
      attributes: lines.filter((line) => line.startsWith("@@")),
    });
  }
  return models;
}

describe("P10-06a postgres schema mirror", () => {
  it("is a verbatim copy apart from the datasource block", () => {
    expect(postgres.replace(DATASOURCE_RE, "DATASOURCE")).toBe(
      sqlite.replace(DATASOURCE_RE, "DATASOURCE")
    );
  });

  it("points the datasource at Postgres while SQLite keeps its own", () => {
    expect(sqlite).toMatch(/datasource db \{\s*provider = "sqlite"/);
    expect(postgres).toMatch(/datasource db \{\s*provider = "postgresql"/);
    // Same env var on both sides: one deployment, one DATABASE_URL.
    expect(postgres).toMatch(/url\s*=\s*env\("DATABASE_URL"\)/);
    expect(sqlite).toMatch(/url\s*=\s*env\("DATABASE_URL"\)/);
  });

  it("declares exactly the same models, fields, types and block attributes", () => {
    const sqliteModels = parseModels(sqlite);
    const pgModels = parseModels(postgres);

    expect([...pgModels.keys()]).toEqual([...sqliteModels.keys()]);
    expect(sqliteModels.size).toBeGreaterThan(0);

    for (const [name, model] of sqliteModels) {
      expect(pgModels.get(name), `model ${name}`).toEqual(model);
    }
  });

  it("is up to date with scripts/make-pg-schema.mjs", () => {
    // Regenerating in check mode is how CI fails on a stale mirror after a
    // schema.prisma edit that forgot to run the generator.
    const out = execFileSync(process.execPath, [GENERATOR, "--check"], {
      cwd: process.cwd(),
      encoding: "utf8",
    });
    expect(out).toContain("up to date");
  });
});
