#!/usr/bin/env node
// P10-06a: the repo develops and tests on SQLite but deploys to Postgres.
// Rather than hand-maintain two schemas, this mirrors prisma/schema.prisma with
// only the datasource block swapped, so models/fields/types can never drift.
//
//   node scripts/make-pg-schema.mjs          regenerate prisma/schema.postgres.prisma
//   node scripts/make-pg-schema.mjs --check  fail if the committed mirror is stale
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const source = path.join(root, "prisma", "schema.prisma");
const target = path.join(root, "prisma", "schema.postgres.prisma");

const PG_DATASOURCE = `datasource db {
  provider = "postgresql"
  url = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")
}`;

const DATASOURCE_RE = /datasource\s+db\s*\{[^}]*\}/;

/** Swap the SQLite datasource for the Postgres one, leaving every model intact. */
export function makePostgresSchema(sqliteSchema) {
  if (!DATASOURCE_RE.test(sqliteSchema)) {
    throw new Error(`No "datasource db { ... }" block in ${source}.`);
  }
  return sqliteSchema.replace(DATASOURCE_RE, PG_DATASOURCE);
}

function main() {
  const check = process.argv.includes("--check");
  const sqliteSchema = fs.readFileSync(source, "utf8");
  const expected = makePostgresSchema(sqliteSchema);

  if (check) {
    const actual = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : null;
    if (!actual) {
      console.error(
        `${path.relative(root, target)} is missing. Run: node scripts/make-pg-schema.mjs`
      );
      process.exit(1);
    }
    if (actual !== expected) {
      console.error(
        `${path.relative(root, target)} is stale. Regenerate it: node scripts/make-pg-schema.mjs`
      );
      process.exit(1);
    }
    console.log(`${path.relative(root, target)} is up to date`);
    return;
  }

  fs.writeFileSync(target, expected);
  console.log(`wrote ${path.relative(root, target)}`);
}

main();
