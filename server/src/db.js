import { createClient } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { seedTechnicians } from "./services/seedTechnicians.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, "..", "data");
fs.mkdirSync(dataDir, { recursive: true });

// Si TURSO_DATABASE_URL esta configurada, los datos se guardan en Turso (persisten
// entre reinicios/redeploys, incluso en el plan gratis de Render que borra el disco
// local). Sin eso configurado, sigue usando un archivo SQLite local como antes
// (util para desarrollo). Ver docs/TURSO.md.
const client = createClient({
  url: process.env.TURSO_DATABASE_URL || `file:${path.join(dataDir, "iasa.db")}`,
  authToken: process.env.TURSO_AUTH_TOKEN,
  // Mantiene los enteros como Number normal (no BigInt), igual que
  // better-sqlite3, para no romper comparaciones (===) en todo el codigo.
  intMode: "number",
});

function normalizeArgs(params) {
  if (params.length === 1 && params[0] && typeof params[0] === "object" && !Array.isArray(params[0])) {
    return params[0];
  }
  return params;
}

// Envoltorio delgado con la misma forma que usaba better-sqlite3
// (db.prepare(sql).get/.all/.run(...)) para no tener que reescribir cada
// consulta del proyecto, solo agregar async/await donde se usan.
// "executor" es el cliente o, dentro de una transaccion, el objeto tx.
function boundPrepare(sql, executor) {
  return {
    async get(...params) {
      const res = await executor.execute({ sql, args: normalizeArgs(params) });
      return res.rows[0];
    },
    async all(...params) {
      const res = await executor.execute({ sql, args: normalizeArgs(params) });
      return res.rows;
    },
    async run(...params) {
      const res = await executor.execute({ sql, args: normalizeArgs(params) });
      return { lastInsertRowid: Number(res.lastInsertRowid ?? 0), changes: res.rowsAffected };
    },
  };
}

function prepare(sql) {
  return boundPrepare(sql, client);
}

// Ejecuta una funcion que hace varias operaciones dentro de una transaccion
// atomica. Reemplaza al patron "const tx = db.transaction(fn); tx();" de
// better-sqlite3: aqui se usa como "await db.transaction(async (tx) => {...})",
// y dentro se usa tx.prepare(...) (no db.prepare) para que las consultas
// corran dentro de la misma transaccion.
async function withTransaction(fn) {
  const tx = await client.transaction("write");
  const txDb = { prepare: (sql) => boundPrepare(sql, tx) };
  try {
    const result = await fn(txDb);
    await tx.commit();
    return result;
  } finally {
    // Si no se llego a commit() (error en el camino), close() hace el
    // rollback automaticamente. Si ya se hizo commit, no hace nada.
    tx.close();
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS technicians (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT,
  role TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS weeks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  week_start TEXT NOT NULL UNIQUE,
  source_filename TEXT,
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  week_id INTEGER NOT NULL REFERENCES weeks(id) ON DELETE CASCADE,
  order_number TEXT,
  activity_date TEXT,
  area TEXT,
  equipment TEXT,
  description TEXT NOT NULL,
  activity_type TEXT CHECK (activity_type IS NULL OR activity_type IN ('Mecanico', 'Electrico')),
  assigned_to TEXT,
  assigned_codes TEXT NOT NULL DEFAULT ',',
  planned_hours REAL,
  status TEXT NOT NULL DEFAULT 'Pendiente' CHECK (status IN ('Pendiente', 'En progreso', 'Completado', 'Con problema')),
  status_comment TEXT,
  status_updated_by TEXT,
  status_updated_at TEXT,
  row_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS activity_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  old_status TEXT,
  new_status TEXT NOT NULL,
  comment TEXT,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_activities_week ON activities(week_id);
CREATE INDEX IF NOT EXISTS idx_activities_codes ON activities(assigned_codes);
CREATE INDEX IF NOT EXISTS idx_history_activity ON activity_history(activity_id);

-- Quien esta de turno (1ra/2da/3ra) cada semana, por especialidad. Se guarda
-- por "week_start" (no por week_id/FK a weeks) porque el supervisor puede
-- cargar los turnos de una semana antes de que exista su Excel de
-- actividades, o aunque nunca llegue a subirse uno.
CREATE TABLE IF NOT EXISTS shift_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  week_start TEXT NOT NULL,
  turno TEXT NOT NULL CHECK (turno IN ('1ra', '2da', '3ra')),
  mecanico TEXT,
  electrico TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(week_start, turno)
);

CREATE INDEX IF NOT EXISTS idx_shift_assignments_week ON shift_assignments(week_start);
`;

// Crea las tablas si no existen, corre migraciones si hace falta, y precarga
// el roster inicial de tecnicos. Se debe esperar (await db.ready) antes de
// arrancar el servidor.
async function init() {
  await client.execute("PRAGMA foreign_keys = ON");

  // Los indicadores semanales (Fallas de equipos / Cumpl. anual) se
  // quitaron de la programacion semanal; se elimina la tabla si quedo de
  // una version anterior.
  await client.execute("DROP TABLE IF EXISTS week_indicators");

  // Se quito la funcionalidad de laminadores (checklists, mediciones de
  // rodillos, reseteos de horometro): la app se enfoca solo en la
  // programacion semanal. Se eliminan sus tablas si quedaron de una
  // version anterior (orden: hijas antes que padres, por las FK).
  await client.execute("DROP TABLE IF EXISTS rodillo_reports");
  await client.execute("DROP TABLE IF EXISTS laminador_resets");
  await client.execute("DROP TABLE IF EXISTS checklist_report_items");
  await client.execute("DROP TABLE IF EXISTS checklist_reports");
  await client.execute("DROP TABLE IF EXISTS checklist_items");
  await client.execute("DROP TABLE IF EXISTS laminadores");

  await client.executeMultiple(SCHEMA);

  await seedTechnicians(db);
}

const db = { prepare, transaction: withTransaction };
db.ready = init();

export default db;
