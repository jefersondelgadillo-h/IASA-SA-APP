const TURNO_LABELS = { "1ra": "1ra", "2da": "2da", "3ra": "3ra" };

// Tabla rapida de "quien esta de turno" (1ra/2da/3ra, mecanico/electrico)
// en la semana que se esta viendo. Se oculta si el supervisor todavia no
// cargo ningun turno para esa semana, para no mostrar una tabla vacia.
export default function ShiftRosterCard({ weekLabel, turnos }) {
  if (!turnos || turnos.every((t) => !t.mecanico && !t.electrico)) return null;

  return (
    <section className="rounded-2xl border border-gray-200 overflow-hidden">
      <div className="bg-iasa-blue text-white text-center font-bold text-sm py-2 uppercase tracking-wide">
        Turnos{weekLabel ? ` · ${weekLabel}` : ""}
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-gray-50 text-gray-500 text-xs uppercase">
            <th className="py-2 pl-4 pr-2 text-left">Turno</th>
            <th className="py-2 px-2 text-left">Mecanicos</th>
            <th className="py-2 pl-2 pr-4 text-left">Electricos</th>
          </tr>
        </thead>
        <tbody>
          {turnos.map((t) => (
            <tr key={t.turno} className="border-t border-gray-100">
              <td className="py-2 pl-4 pr-2 font-medium text-gray-700 whitespace-nowrap">
                {TURNO_LABELS[t.turno] || t.turno}
              </td>
              <td className="py-2 px-2 text-gray-700">{t.mecanico || "—"}</td>
              <td className="py-2 pl-2 pr-4 text-gray-700">{t.electrico || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
