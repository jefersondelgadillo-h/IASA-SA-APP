const BASE = "/api";

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      ...(options.body && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  const isJson = res.headers.get("content-type")?.includes("application/json");
  const data = isJson ? await res.json() : null;
  if (!res.ok) {
    throw new Error(data?.error || `Error ${res.status}`);
  }
  return data;
}

// Descarga un archivo protegido con la clave de admin (export a Excel/CSV).
async function downloadFile(path, password, fallbackFilename) {
  const res = await fetch(`${BASE}${path}`, { headers: { "x-admin-password": password } });
  if (!res.ok) {
    const isJson = res.headers.get("content-type")?.includes("application/json");
    const data = isJson ? await res.json() : null;
    throw new Error(data?.error || `Error ${res.status}`);
  }
  const blob = await res.blob();
  const match = (res.headers.get("content-disposition") || "").match(/filename="?([^"]+)"?/);
  const filename = match ? match[1] : fallbackFilename;
  return { blob, filename };
}

export const api = {
  getTechnicians: () => request("/technicians"),
  getWeeks: () => request("/weeks"),
  getSchedule: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
    return request(`/schedule?${qs.toString()}`);
  },
  updateStatus: (id, body) =>
    request(`/activities/${id}/status`, { method: "PATCH", body: JSON.stringify(body) }),
  // Actualiza de una sola vez todas las filas/dias de una orden fusionada
  // (una sola notificacion a Power Automate en vez de una por dia).
  updateStatusBulk: (ids, body) =>
    request(`/activities/status`, { method: "PATCH", body: JSON.stringify({ ids, ...body }) }),
  getHistory: (id) => request(`/activities/${id}/history`),
  getShifts: (week) => {
    const qs = week ? `?week=${encodeURIComponent(week)}` : "";
    return request(`/shifts${qs}`);
  },

  adminLogin: (password) =>
    request("/admin/login", { method: "POST", headers: { "x-admin-password": password } }),
  adminDashboard: (password, week) => {
    const qs = week ? `?week=${week}` : "";
    return request(`/admin/dashboard${qs}`, { headers: { "x-admin-password": password } });
  },
  adminUpload: (password, file, weekStart) => {
    const form = new FormData();
    form.append("file", file);
    form.append("week_start", weekStart);
    return request("/admin/upload", {
      method: "POST",
      headers: { "x-admin-password": password },
      body: form,
    });
  },
  adminGetTechnicians: (password) => request("/admin/technicians", { headers: { "x-admin-password": password } }),
  adminUpdateTechnician: (password, id, body) =>
    request(`/admin/technicians/${id}`, {
      method: "PATCH",
      headers: { "x-admin-password": password },
      body: JSON.stringify(body),
    }),
  adminDeleteWeek: (password, weekStart) =>
    request(`/admin/weeks/${weekStart}`, { method: "DELETE", headers: { "x-admin-password": password } }),
  adminExportHistory: (password, format = "xlsx") =>
    downloadFile(`/admin/export?format=${format}`, password, `historial.${format}`),
  adminSaveShifts: (password, body) =>
    request("/admin/shifts", {
      method: "PUT",
      headers: { "x-admin-password": password },
      body: JSON.stringify(body),
    }),
};
