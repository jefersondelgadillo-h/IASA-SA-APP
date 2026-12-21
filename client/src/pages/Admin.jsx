import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { getAdminPassword, setAdminPassword, clearAdminPassword } from "../lib/session.js";
import { downloadBlob } from "../lib/download.js";
import StatusBadge from "../components/StatusBadge.jsx";
import SectionHeader from "../components/SectionHeader.jsx";
import StatTile from "../components/StatTile.jsx";
import ProgressBar from "../components/ProgressBar.jsx";
import EmptyState from "../components/EmptyState.jsx";
import Logo from "../components/Logo.jsx";
import { formatWeekLabel, generateWeekOptions } from "../lib/isoWeek.js";

const STATUS_TONES = { Pendiente: "gray", "En progreso": "amber", Completado: "green", "Con problema": "red" };

function nextMonday() {
  const d = new Date();
  const day = d.getDay();
  const diff = (8 - day) % 7 || 7; // proxima semana; si hoy es lunes, ofrece el lunes siguiente
  const monday = day === 1 ? d : new Date(d.setDate(d.getDate() + diff));
  if (day === 1) return d.toISOString().slice(0, 10);
  return monday.toISOString().slice(0, 10);
}

function thisMonday() {
  const d = new Date();
  const day = d.getDay();
  const diff = (day + 6) % 7; // dias desde el lunes de esta semana
  const monday = new Date(d);
  monday.setDate(d.getDate() - diff);
  return monday.toISOString().slice(0, 10);
}

const TURNOS = ["1ra", "2da", "3ra"];

function emptyShiftRows() {
  return Object.fromEntries(TURNOS.map((t) => [t, { mecanico: "", electrico: "" }]));
}

function TechnicianRow({ technician, onSaved }) {
  const [name, setName] = useState(technician.name || "");
  const [role, setRole] = useState(technician.role || "");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const dirty = name !== (technician.name || "") || role !== (technician.role || "");
  const incomplete = !technician.name || !technician.role;

  async function handleSave() {
    setSaving(true);
    setErr("");
    try {
      await onSaved(technician.id, { name: name.trim(), role: role || null });
    } catch (e) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <tr className={`border-b last:border-0 ${incomplete ? "bg-amber-50" : ""}`}>
      <td className="py-2 pr-3 font-mono text-xs whitespace-nowrap">{technician.code}</td>
      <td className="py-2 pr-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nombre completo"
          className="w-full border border-gray-300 rounded-lg p-1.5 text-sm"
        />
      </td>
      <td className="py-2 pr-3">
        <input
          value={role}
          onChange={(e) => setRole(e.target.value)}
          placeholder="Sin definir"
          list="technician-roles"
          className="w-full border border-gray-300 rounded-lg p-1.5 text-sm"
        />
      </td>
      <td className="py-2 pr-3">
        <button
          onClick={handleSave}
          disabled={!dirty || saving}
          className="text-xs bg-iasa-blue text-white rounded-full px-3 py-1.5 disabled:opacity-40"
        >
          {saving ? "..." : "Guardar"}
        </button>
        {err && <p className="text-xs text-red-600 mt-1">{err}</p>}
      </td>
    </tr>
  );
}

export default function Admin() {
  const [password, setPassword] = useState(getAdminPassword() || "");
  const [authed, setAuthed] = useState(!!getAdminPassword());
  const [loginError, setLoginError] = useState("");

  const [weekStart, setWeekStart] = useState(nextMonday());
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState("");
  const [uploadErr, setUploadErr] = useState("");
  const [newTechnicianCodes, setNewTechnicianCodes] = useState([]);

  const [dashboard, setDashboard] = useState(null);
  const [dashError, setDashError] = useState("");
  const [statusFilter, setStatusFilter] = useState("Todos");
  const [weeksList, setWeeksList] = useState([]);
  const [dashboardWeek, setDashboardWeek] = useState(null);

  const [technicians, setTechnicians] = useState([]);
  const [techError, setTechError] = useState("");

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  const [deletingWeek, setDeletingWeek] = useState(false);
  const [confirmDeleteWeek, setConfirmDeleteWeek] = useState(false);
  const [deleteWeekError, setDeleteWeekError] = useState("");

  const [shiftWeek, setShiftWeek] = useState(thisMonday());
  const [shiftRows, setShiftRows] = useState(emptyShiftRows());
  const [shiftsLoading, setShiftsLoading] = useState(false);
  const [shiftsSaving, setShiftsSaving] = useState(false);
  const [shiftsMsg, setShiftsMsg] = useState("");
  const [shiftsErr, setShiftsErr] = useState("");

  async function handleLogin() {
    setLoginError("");
    try {
      await api.adminLogin(password);
      setAdminPassword(password);
      setAuthed(true);
    } catch (err) {
      setLoginError(err.message);
    }
  }

  function handleLogout() {
    clearAdminPassword();
    setAuthed(false);
    setPassword("");
  }

  async function loadDashboard(week) {
    setDashError("");
    try {
      const data = await api.adminDashboard(getAdminPassword(), week);
      setDashboard(data);
      setDashboardWeek(data.week);
    } catch (err) {
      setDashError(err.message);
    }
  }

  async function loadWeeksList() {
    try {
      setWeeksList(await api.getWeeks());
    } catch {
      setWeeksList([]);
    }
  }

  async function loadTechnicians() {
    setTechError("");
    try {
      const data = await api.adminGetTechnicians(getAdminPassword());
      setTechnicians(data);
    } catch (err) {
      setTechError(err.message);
    }
  }

  function handleWeekChange(week) {
    loadDashboard(week);
  }

  async function handleDeleteWeek() {
    if (!dashboardWeek) return;
    setDeletingWeek(true);
    setDeleteWeekError("");
    try {
      await api.adminDeleteWeek(getAdminPassword(), dashboardWeek);
      setConfirmDeleteWeek(false);
      const remaining = weeksList.filter((w) => w.week_start !== dashboardWeek);
      setWeeksList(remaining);
      const nextWeek = remaining[0]?.week_start;
      await loadDashboard(nextWeek);
    } catch (err) {
      setDeleteWeekError(err.message);
    } finally {
      setDeletingWeek(false);
    }
  }

  useEffect(() => {
    if (authed) {
      loadDashboard();
      loadTechnicians();
      loadWeeksList();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed]);

  // Turnos (1ra/2da/3ra) de la semana elegida en esa seccion: se recargan
  // cada vez que el supervisor cambia de semana en el selector.
  useEffect(() => {
    if (!authed || !shiftWeek) return;
    let cancelled = false;
    setShiftsLoading(true);
    setShiftsMsg("");
    setShiftsErr("");
    api
      .getShifts(shiftWeek)
      .then((data) => {
        if (cancelled) return;
        const rows = emptyShiftRows();
        for (const t of data.turnos || []) {
          rows[t.turno] = { mecanico: t.mecanico || "", electrico: t.electrico || "" };
        }
        setShiftRows(rows);
      })
      .catch((err) => {
        if (!cancelled) setShiftsErr(err.message);
      })
      .finally(() => {
        if (!cancelled) setShiftsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authed, shiftWeek]);

  function handleShiftFieldChange(turno, field, value) {
    setShiftRows((prev) => ({ ...prev, [turno]: { ...prev[turno], [field]: value } }));
  }

  async function handleSaveShifts() {
    setShiftsSaving(true);
    setShiftsMsg("");
    setShiftsErr("");
    try {
      await api.adminSaveShifts(getAdminPassword(), {
        week_start: shiftWeek,
        turnos: TURNOS.map((t) => ({ turno: t, ...shiftRows[t] })),
      });
      setShiftsMsg("Turnos guardados.");
    } catch (err) {
      setShiftsErr(err.message);
    } finally {
      setShiftsSaving(false);
    }
  }

  async function handleUpload(e) {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setUploadMsg("");
    setUploadErr("");
    setNewTechnicianCodes([]);
    try {
      const res = await api.adminUpload(getAdminPassword(), file, weekStart);
      setUploadMsg(`Cargado: ${res.activities_loaded} actividades para la semana ${res.week_start}.`);
      setNewTechnicianCodes(res.new_technicians || []);
      setFile(null);
      loadDashboard(res.week_start);
      loadTechnicians();
      loadWeeksList();
    } catch (err) {
      setUploadErr(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function handleExport(format) {
    setExporting(true);
    setExportError("");
    try {
      const { blob, filename } = await api.adminExportHistory(getAdminPassword(), format);
      downloadBlob(blob, filename);
    } catch (err) {
      setExportError(err.message);
    } finally {
      setExporting(false);
    }
  }

  async function handleSaveTechnician(id, body) {
    const updated = await api.adminUpdateTechnician(getAdminPassword(), id, body);
    setTechnicians((prev) => prev.map((t) => (t.id === id ? updated : t)));
  }

  if (!authed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100 px-6">
        <div className="w-full max-w-sm bg-white rounded-2xl shadow p-6">
          <div className="flex justify-center mb-4">
            <Logo className="h-12" fallbackClassName="text-lg font-bold" />
          </div>
          <h1 className="text-lg font-bold mb-4 text-center">Panel de administracion</h1>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Clave de administrador"
            className="w-full border border-gray-300 rounded-xl p-3 text-sm mb-3"
            onKeyDown={(e) => e.key === "Enter" && handleLogin()}
          />
          {loginError && <p className="text-sm text-red-600 mb-3">{loginError}</p>}
          <button onClick={handleLogin} className="w-full bg-iasa-blue text-white font-semibold rounded-xl py-3">
            Entrar
          </button>
          <Link to="/" className="block text-center text-xs text-gray-400 underline mt-4">
            Volver a la programacion
          </Link>
        </div>
      </div>
    );
  }

  const activities =
    dashboard?.activities.filter((a) => statusFilter === "Todos" || a.status === statusFilter) || [];
  const incompleteCount = technicians.filter((t) => !t.name || !t.role).length;

  return (
    <div className="min-h-screen bg-gray-100 pb-10">
      <header className="bg-iasa-blue text-white px-4 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="bg-white rounded-lg px-2 py-1 shrink-0">
            <Logo className="h-6" fallbackClassName="text-iasa-blue font-bold text-xs" />
          </div>
          <div>
            <p className="font-bold">Panel de administracion</p>
            <p className="text-xs text-white/80">Planta Don Felipe</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Link to="/" className="text-xs bg-white/15 rounded-full px-3 py-1.5">
            Ver programacion
          </Link>
          <button onClick={handleLogout} className="text-xs bg-white/15 rounded-full px-3 py-1.5">
            Salir
          </button>
        </div>
      </header>

      <main className="px-4 mt-4 space-y-6">
        <section className="bg-white rounded-2xl shadow-sm p-4">
          <SectionHeader icon="📂" title="Cargar programacion semanal (Excel)" />
          <form onSubmit={handleUpload} className="space-y-3">
            <div>
              <label className="block text-sm text-gray-600 mb-1">Semana</label>
              <select
                value={weekStart}
                onChange={(e) => setWeekStart(e.target.value)}
                className="w-full border border-gray-300 rounded-xl p-2.5 text-sm"
              >
                {generateWeekOptions().map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm text-gray-600 mb-1">Archivo .xlsx</label>
              <input
                type="file"
                accept=".xlsx,.xls"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="w-full text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={!file || uploading}
              className="w-full bg-iasa-blue text-white font-semibold rounded-xl py-2.5 disabled:opacity-50"
            >
              {uploading ? "Cargando..." : "Cargar archivo"}
            </button>
            {uploadMsg && <p className="text-sm text-green-700">{uploadMsg}</p>}
            {uploadErr && <p className="text-sm text-red-600">{uploadErr}</p>}
            {newTechnicianCodes.length > 0 && (
              <p className="text-sm text-amber-700 bg-amber-50 rounded-lg p-2">
                Se detectaron {newTechnicianCodes.length} codigo(s) nuevo(s) sin nombre registrado:{" "}
                <strong>{newTechnicianCodes.join(", ")}</strong>. Completalos abajo en "Tecnicos" para que puedan
                iniciar sesion y para que sus actividades se clasifiquen correctamente.
              </p>
            )}
          </form>
        </section>

        <section className="bg-white rounded-2xl shadow-sm p-4">
          <SectionHeader icon="🕑" title="Turnos de la semana" />
          <p className="text-xs text-gray-500 mb-3">
            Quien esta de 1ra/2da/3ra, por especialidad. Se ve en la pantalla principal de los tecnicos para esa
            semana.
          </p>
          <div className="mb-3">
            <label className="block text-sm text-gray-600 mb-1">Semana</label>
            <select
              value={shiftWeek}
              onChange={(e) => setShiftWeek(e.target.value)}
              className="w-full border border-gray-300 rounded-xl p-2.5 text-sm"
            >
              {generateWeekOptions().map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto -mx-4 px-4">
            <table className="w-full text-sm min-w-[480px]">
              <thead>
                <tr className="text-left text-gray-500 border-b">
                  <th className="py-2 pr-3">Turno</th>
                  <th className="py-2 pr-3">Mecanicos</th>
                  <th className="py-2 pr-3">Electricos</th>
                </tr>
              </thead>
              <tbody>
                {TURNOS.map((t) => (
                  <tr key={t} className="border-b last:border-0">
                    <td className="py-2 pr-3 font-medium text-gray-700 whitespace-nowrap">{t}</td>
                    <td className="py-2 pr-3">
                      <input
                        value={shiftRows[t].mecanico}
                        onChange={(e) => handleShiftFieldChange(t, "mecanico", e.target.value)}
                        disabled={shiftsLoading}
                        placeholder="Nombre"
                        className="w-full border border-gray-300 rounded-lg p-1.5 text-sm disabled:opacity-50"
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        value={shiftRows[t].electrico}
                        onChange={(e) => handleShiftFieldChange(t, "electrico", e.target.value)}
                        disabled={shiftsLoading}
                        placeholder="Nombre"
                        className="w-full border border-gray-300 rounded-lg p-1.5 text-sm disabled:opacity-50"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button
            onClick={handleSaveShifts}
            disabled={shiftsSaving || shiftsLoading}
            className="w-full bg-iasa-blue text-white font-semibold rounded-xl py-2.5 mt-3 disabled:opacity-50"
          >
            {shiftsSaving ? "Guardando..." : "Guardar turnos"}
          </button>
          {shiftsMsg && <p className="text-sm text-green-700 mt-2">{shiftsMsg}</p>}
          {shiftsErr && <p className="text-sm text-red-600 mt-2">{shiftsErr}</p>}
        </section>

        <section className="bg-white rounded-2xl shadow-sm p-4">
          <SectionHeader icon="📤" title="Exportar historial de cambios" />
          <p className="text-xs text-gray-500 mb-3">
            Descarga todos los cambios de estado registrados hasta ahora (todas las semanas cargadas), con fecha,
            actividad, responsable, estado anterior/nuevo y comentario — listo para analizar en Excel.
          </p>
          <div className="flex flex-wrap gap-2 items-center">
            <button
              onClick={() => handleExport("xlsx")}
              disabled={exporting}
              className="text-sm bg-iasa-blue text-white font-semibold rounded-xl px-4 py-2 disabled:opacity-50"
            >
              {exporting ? "Generando..." : "Exportar a Excel"}
            </button>
            <button
              onClick={() => handleExport("csv")}
              disabled={exporting}
              className="text-sm border border-iasa-blue text-iasa-blue font-semibold rounded-xl px-4 py-2 disabled:opacity-50"
            >
              {exporting ? "Generando..." : "Exportar a CSV"}
            </button>
          </div>
          {exportError && <p className="text-sm text-red-600 mt-2">{exportError}</p>}
        </section>

        <section className="bg-white rounded-2xl shadow-sm p-4">
          <SectionHeader
            icon="📊"
            title="Tablero de mantenimiento"
            action={
              <button onClick={() => handleWeekChange(dashboardWeek)} className="text-xs text-iasa-blue underline">
                Actualizar
              </button>
            }
          />
          {weeksList.length > 1 && (
            <label className="flex items-center gap-2 text-xs text-gray-500 mb-3">
              Semana
              <select
                value={dashboard?.week || ""}
                onChange={(e) => handleWeekChange(e.target.value)}
                className="border border-gray-300 rounded-lg px-2 py-1 text-xs"
              >
                {weeksList.map((w) => (
                  <option key={w.week_start} value={w.week_start}>
                    {formatWeekLabel(w.week_start)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {dashboard?.uploaded_at && (
            <p className="text-xs text-gray-400 mb-3">
              Cargado el {new Date(dashboard.uploaded_at).toLocaleString()}
            </p>
          )}

          {dashError && <p className="text-sm text-red-600 mb-2">{dashError}</p>}

          {dashboardWeek && (
            <div className="mb-4">
              {!confirmDeleteWeek ? (
                <button
                  onClick={() => setConfirmDeleteWeek(true)}
                  className="text-xs text-red-600 underline"
                >
                  🗑️ Eliminar la programacion de la {dashboardWeek && formatWeekLabel(dashboardWeek)}
                </button>
              ) : (
                <div className="bg-red-50 border border-red-200 rounded-xl p-3">
                  <p className="text-sm text-red-800 font-medium mb-1">
                    ¿Eliminar por completo la {dashboardWeek && formatWeekLabel(dashboardWeek)}?
                  </p>
                  <p className="text-xs text-red-700 mb-2">
                    Se borran todas sus actividades y su historial de cambios. No se puede deshacer.
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={handleDeleteWeek}
                      disabled={deletingWeek}
                      className="text-xs bg-red-600 text-white rounded-full px-3 py-1.5 disabled:opacity-50"
                    >
                      {deletingWeek ? "Eliminando..." : "Si, eliminar"}
                    </button>
                    <button
                      onClick={() => setConfirmDeleteWeek(false)}
                      disabled={deletingWeek}
                      className="text-xs border border-gray-300 rounded-full px-3 py-1.5"
                    >
                      Cancelar
                    </button>
                  </div>
                  {deleteWeekError && <p className="text-xs text-red-600 mt-2">{deleteWeekError}</p>}
                </div>
              )}
            </div>
          )}

          {dashboard && dashboard.stats.total > 0 && (
            <>
              <div className="grid grid-cols-5 gap-2 mb-4">
                <StatTile label="Total" value={dashboard.stats.total || 0} tone="blue" />
                <StatTile label="Pendiente" value={dashboard.stats.Pendiente || 0} />
                <StatTile label="En progreso" value={dashboard.stats["En progreso"] || 0} tone="amber" />
                <StatTile label="Completado" value={dashboard.stats.Completado || 0} tone="green" />
                <StatTile
                  label="Con problema"
                  value={dashboard.stats["Con problema"] || 0}
                  tone={dashboard.stats["Con problema"] > 0 ? "red" : "default"}
                />
              </div>

              <div className="space-y-2 mb-4">
                {["Pendiente", "En progreso", "Completado", "Con problema"].map((s) => (
                  <ProgressBar
                    key={s}
                    label={s}
                    value={dashboard.stats[s] || 0}
                    total={dashboard.stats.total}
                    tone={STATUS_TONES[s]}
                  />
                ))}
              </div>

              {dashboard.stats["Sin clasificar"] > 0 && (
                <p className="text-xs text-amber-800 bg-amber-50 rounded-lg p-2 mb-4">
                  ⚠️ {dashboard.stats["Sin clasificar"]} actividad(es) sin especialidad clasificada. Completa el rol
                  del tecnico correspondiente en la seccion "Tecnicos" de abajo.
                </p>
              )}
            </>
          )}

          <div className="flex gap-2 overflow-x-auto pb-2 mb-2">
            {["Todos", "Pendiente", "En progreso", "Completado", "Con problema"].map((s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`whitespace-nowrap text-xs font-medium rounded-full px-3 py-1.5 border ${
                  statusFilter === s ? "bg-iasa-blue text-white border-iasa-blue" : "border-gray-200 text-gray-600"
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto -mx-4 px-4">
            <table className="w-full text-sm min-w-[820px]">
              <thead>
                <tr className="text-left text-gray-500 border-b">
                  <th className="py-2 pr-3">Fecha</th>
                  <th className="py-2 pr-3">Orden</th>
                  <th className="py-2 pr-3">Tipo</th>
                  <th className="py-2 pr-3">Actividad</th>
                  <th className="py-2 pr-3">Area / Equipo</th>
                  <th className="py-2 pr-3">Responsable</th>
                  <th className="py-2 pr-3">Horas</th>
                  <th className="py-2 pr-3">Estado</th>
                  <th className="py-2 pr-3">Comentario</th>
                  <th className="py-2 pr-3">Actualizado</th>
                </tr>
              </thead>
              <tbody>
                {activities.map((a) => (
                  <tr key={a.id} className="border-b last:border-0 align-top">
                    <td className="py-2 pr-3 whitespace-nowrap">{a.activity_date || "-"}</td>
                    <td className="py-2 pr-3 whitespace-nowrap text-xs text-gray-500">{a.order_number || "-"}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">{a.activity_type || "Sin clasificar"}</td>
                    <td className="py-2 pr-3">{a.description}</td>
                    <td className="py-2 pr-3">{[a.area, a.equipment].filter(Boolean).join(" · ")}</td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {(a.resolved_names || []).join(", ") || a.assigned_to || "-"}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">{a.planned_hours ?? "-"}</td>
                    <td className="py-2 pr-3">
                      <StatusBadge status={a.status} />
                    </td>
                    <td className="py-2 pr-3 max-w-[220px]">{a.status_comment || ""}</td>
                    <td className="py-2 pr-3 whitespace-nowrap text-xs text-gray-500">
                      {a.status_updated_by ? `${a.status_updated_by}` : ""}
                      <br />
                      {a.status_updated_at ? new Date(a.status_updated_at).toLocaleString() : ""}
                    </td>
                  </tr>
                ))}
                {activities.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-4">
                      <EmptyState
                        icon="📭"
                        title="No hay actividades para mostrar"
                        message="Sube el Excel de la semana o cambia el filtro de estado."
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white rounded-2xl shadow-sm p-4">
          <SectionHeader
            icon="👷"
            title={`Tecnicos${incompleteCount > 0 ? ` (${incompleteCount} por completar)` : ""}`}
            action={
              <button onClick={loadTechnicians} className="text-xs text-iasa-blue underline">
                Actualizar
              </button>
            }
          />
          <p className="text-xs text-gray-500 mb-3">
            El codigo viene del Excel (columna "Puesto"). Completa el nombre y el rol para que ese tecnico pueda
            iniciar sesion en la app. Solo "Mecanico" y "Electrico" clasifican la especialidad de sus actividades;
            otros roles (Supervisor, Mantenimiento...) igual pueden iniciar sesion y ver sus propias actividades.
          </p>
          <datalist id="technician-roles">
            <option value="Mecanico" />
            <option value="Electrico" />
            <option value="Supervisor" />
            <option value="Mantenimiento" />
          </datalist>
          {techError && <p className="text-sm text-red-600 mb-2">{techError}</p>}
          <div className="overflow-x-auto -mx-4 px-4">
            <table className="w-full text-sm min-w-[520px]">
              <thead>
                <tr className="text-left text-gray-500 border-b">
                  <th className="py-2 pr-3">Codigo</th>
                  <th className="py-2 pr-3">Nombre</th>
                  <th className="py-2 pr-3">Rol</th>
                  <th className="py-2 pr-3"></th>
                </tr>
              </thead>
              <tbody>
                {technicians.map((t) => (
                  <TechnicianRow key={t.id} technician={t} onSaved={handleSaveTechnician} />
                ))}
                {technicians.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-4">
                      <EmptyState
                        icon="👷"
                        title="Todavia no hay tecnicos"
                        message="Sube un Excel para detectarlos automaticamente."
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
