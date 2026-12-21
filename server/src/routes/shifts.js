import { Router } from "express";
import db from "../db.js";
import { adminAuth } from "../middleware/adminAuth.js";

const router = Router();

const TURNOS = ["1ra", "2da", "3ra"];

async function currentWeekStart() {
  const row = await db.prepare("SELECT week_start FROM weeks ORDER BY week_start DESC LIMIT 1").get();
  return row ? row.week_start : null;
}

function fillTurnos(rows) {
  const byTurno = new Map(rows.map((r) => [r.turno, r]));
  return TURNOS.map((turno) => ({
    turno,
    mecanico: byTurno.get(turno)?.mecanico || "",
    electrico: byTurno.get(turno)?.electrico || "",
  }));
}

// Quien esta de turno (1ra/2da/3ra, mecanico/electrico) en una semana.
// Acceso publico (sin clave): cualquier tecnico puede verlo desde la
// pantalla principal. Siempre devuelve las 3 filas, aunque esten vacias.
router.get("/shifts", async (req, res) => {
  const week = req.query.week || (await currentWeekStart());
  if (!week) return res.json({ week: null, turnos: fillTurnos([]) });

  const rows = await db
    .prepare("SELECT turno, mecanico, electrico FROM shift_assignments WHERE week_start = ?")
    .all(week);

  res.json({ week, turnos: fillTurnos(rows) });
});

// Guarda los turnos de una semana (reemplaza lo que hubiera). Protegido con
// la clave de administrador, igual que la carga del Excel semanal.
router.put("/admin/shifts", adminAuth, async (req, res) => {
  const { week_start, turnos } = req.body || {};

  if (!week_start || !/^\d{4}-\d{2}-\d{2}$/.test(week_start)) {
    return res.status(400).json({ error: "Indica la semana (YYYY-MM-DD)." });
  }
  if (!Array.isArray(turnos) || turnos.length === 0) {
    return res.status(400).json({ error: "Faltan los turnos a guardar." });
  }
  for (const t of turnos) {
    if (!t || !TURNOS.includes(t.turno)) {
      return res.status(400).json({ error: "Turno invalido." });
    }
  }

  await db.transaction(async (tx) => {
    for (const t of turnos) {
      await tx
        .prepare(
          `INSERT INTO shift_assignments (week_start, turno, mecanico, electrico, updated_at)
           VALUES (?, ?, ?, ?, datetime('now'))
           ON CONFLICT(week_start, turno) DO UPDATE SET
             mecanico = excluded.mecanico, electrico = excluded.electrico, updated_at = excluded.updated_at`
        )
        .run(
          week_start,
          t.turno,
          t.mecanico && t.mecanico.trim() ? t.mecanico.trim() : null,
          t.electrico && t.electrico.trim() ? t.electrico.trim() : null
        );
    }
  });

  const rows = await db
    .prepare("SELECT turno, mecanico, electrico FROM shift_assignments WHERE week_start = ?")
    .all(week_start);

  res.json({ week: week_start, turnos: fillTurnos(rows) });
});

export default router;
