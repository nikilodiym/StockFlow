import { WifiOff, TriangleAlert, CircleCheck, Download } from "lucide-react";
import { CategoryChart, ScanChart } from "./Charts";
import { Table, Tile, Button, Empty, fmt, initials, dateParts } from "./ui";
import { exportCSV } from "./api";
import { inWarehouse, inventoryDifferences } from "./analytics";
export function Events({ a, compact = false }) {
  return (
    <div className={`events ${compact ? "compact" : ""}`}>
      {a.data.events.length ? (
        a.data.events.map((e) => {
          const Icon =
            e.kind === "error"
              ? WifiOff
              : e.kind === "conflict"
                ? TriangleAlert
                : CircleCheck;
          return (
            <button
              className="event-row"
              key={e.id}
              onClick={() =>
                e.kind === "conflict" &&
                a.data.documents.some((d) => d.status === "conflict")
                  ? a.open(
                      "document",
                      a.data.documents.find((d) => d.status === "conflict"),
                    )
                  : !compact && a.open("sync")
              }
            >
              <Tile tone={e.kind === "success" ? "" : "red"}>
                <Icon size={24} strokeWidth={1.6} />
              </Tile>
              <span className="event-copy">
                <span>{e.title}</span>
                <small>{e.body}</small>
              </span>
              <span className="event-time">
                {e.time}
                <small>{e.date}</small>
              </span>
            </button>
          );
        })
      ) : (
        <Empty>Синхронізацій ще немає.</Empty>
      )}
    </div>
  );
}
export default function Dashboard({ a, reports = false }) {
  const { data, categories, preview, warehouse, go, open, setLow } = a;
  const activity = data.dashboard?.activity;
  const documents = data.documents.filter(doc => inWarehouse(doc, warehouse));
  const differences = inventoryDifferences(documents, warehouse);
  const selected = data.warehouses.find((w) => String(w.id) === warehouse),
    total = data.products.reduce((sum, p) => sum + Number(p.stock), 0),
    low = data.products.filter((p) => Number(p.stock) <= Number(p.min_stock));
  const active = preview
    ? data.users
        .filter((u) => [5, 7, 9, 6].includes(u.id))
        .sort((x, y) => [5, 7, 9, 6].indexOf(x.id) - [5, 7, 9, 6].indexOf(y.id))
        .filter((u) => !warehouse || String(u.warehouse) === warehouse)
    : activity?.workers || [];
  const metrics = reports
    ? [
        [
          preview ? 3456 : activity?.scans_week ?? "—",
          "Сканів за 7 днів",
          preview ? "У середньому 494 на день" : `У середньому ${fmt((activity?.scans_week || 0) / 7)} на день`,
          "",
        ],
        [
          preview
            ? 12
            : documents.filter(
                (d) =>
                  d.created_at &&
                  Date.now() - new Date(d.created_at).getTime() < 604800000,
              ).length,
          "Документів за 7 днів",
          preview ? "Синхронізовано 6" : `Проведено ${documents.filter(d => (d.server_status ?? d.status) === "posted").length}`,
          "",
        ],
        [
          preview ? 3189 : total,
          "Залишок, од.",
          `${data.products.length} позицій`,
          "",
        ],
        [
          preview
            ? 3
            : differences.length,
          "Розбіжності інвентаризації",
          preview ? "Надлишок +10 · нестача -3" : `Надлишок +${fmt(differences.reduce((sum, row) => sum + Math.max(0, row.difference), 0))} · нестача ${fmt(differences.reduce((sum, row) => sum + Math.min(0, row.difference), 0))}`,
          "",
        ],
        [low.length, "Нижче мінімуму", "Потрібне поповнення", ""],
      ]
    : [
        [
          preview ? (warehouse ? 1923 : 3189) : total,
          "Залишок, од.",
          `${data.products.length} позицій · ${low.length} нижче мін.`,
          "",
        ],
        [
          preview ? (warehouse ? 148 : 174) : activity?.scans_today ?? "—",
          "Сканів сьогодні",
          preview ? "Зміна 08:00–20:00" : "Успішні сканування камерою",
          "",
        ],
        [
          preview
            ? warehouse
              ? 6
              : 7
            : data.dashboard?.documents_today ?? 0,
          "Документів сьогодні",
          preview
            ? "22 жовтня"
            : new Date().toLocaleDateString("uk-UA", {
                day: "numeric",
                month: "long",
              }),
          "",
        ],
        [
          preview ? (warehouse ? 26 : 28) : activity?.pending_count ?? "—",
          "Не синхронізовано",
          preview
            ? warehouse
              ? "записів на 1 пристрої"
              : "записів на 2 пристроях"
            : `документів на ${activity?.pending_devices ?? 0} пристроях`,
          "amber",
        ],
        [
          documents.filter((d) => d.status === "conflict").length,
          "Конфлікт",
          preview ? "ІНВ-0145" : "Невирішені конфлікти",
          "red",
        ],
      ];
  const categoryChart = (
      <CategoryChart
        categories={
          preview && warehouse
            ? categories.map((c) => ({
                ...c,
                stock: ([
                  [320, 131, 81],
                  [104, 44, 28],
                  [205, 84, 53],
                  [467, 187, 118],
                  [226, 91, 57],
                  [84, 34, 21],
                  [517, 207, 130],
                ][c.id - 1] || [0, 0, 0])[Number(warehouse) - 1],
              }))
            : categories
        }
        warehouse={selected?.name}
        reports={reports}
      />
    ),
    scanChart = (
      <ScanChart preview={preview} reports={reports} manager={!a.admin} activity={activity} />
    );
  return (
    <>
      {a.activityError && <div className="load-error" role="status">{a.activityError}</div>}
      {reports && (
        <div className="toolbar">
          <small>
            Період: {preview ? "16–22 жовтня" : "останні 7 днів"} ·{" "}
            {selected?.name || "Усі склади"}
          </small>
          <Button
            icon={Download}
            onClick={() =>
              exportCSV(
                "warego-report.csv",
                ["Розділ", "Період / назва", "Значення", "Облік", "Факт"],
                [
                  ...categories.map(c => ["Залишки", c.name, c.stock]),
                  ...(activity?.scan_days || []).map(row => ["Сканування", row.label, row.count]),
                  ...differences.map(row => ["Інвентаризація", row.product_name, row.difference, row.expected_quantity, row.quantity]),
                  ...low.map(p => ["Низький залишок", p.name, p.stock, p.min_stock]),
                ],
              )
            }
          >
            Експорт звіту CSV
          </Button>
        </div>
      )}
      <div className="metrics">
        {metrics.map(([value, label, help, tone], i) => (
          <button
            className="metric"
            key={label}
            onClick={() => {
              if (i === 4 && !reports) go("documents");
              else if (i === 4) {
                go("catalog");
                setLow(true);
              } else if (i === 3 && !reports) open("sync");
              else if (label.includes("Документ")) go("documents");
              else if (label.includes("Залишок")) go("catalog");
            }}
          >
            <strong className={tone}>
              {typeof value === "number" ? fmt(value) : value}
            </strong>
            <span>{label}</span>
            <small>{help}</small>
          </button>
        ))}
      </div>
      <div className={`dashboard-grid ${reports ? "reports-grid" : a.admin ? "admin-dashboard-grid" : "manager-dashboard-grid"}`}>
        {reports ? (
          <>
            {scanChart}
            {categoryChart}
          </>
        ) : (
          <>
            {categoryChart}
            {scanChart}
          </>
        )}
        {!reports ? (
          <>
            <section className="panel workers-panel">
              <div className="list-heading">
                <h2>Активні комірники</h2>
                <small>
                  {preview
                    ? `${active.filter((u) => u.id !== 6).length} онлайн`
                    : `${active.filter(u => u.online).length} онлайн`}
                </small>
              </div>
              <div className="dashboard-list-body" role="region" aria-label="Активні комірники" tabIndex={0}>
              {active.length ? (
                active.map((u, i) => (
                  <div className="worker-row" key={u.id}>
                    <Tile>{initials(u.name)}</Tile>
                    <span className="worker-name">
                      {u.name}
                      <small>
                        {preview ? `Склад №${u.warehouse}` : u.warehouse_name} ·{" "}
                        {u.code || u.id}
                      </small>
                    </span>
                    <span className="online">
                      <i className={(preview ? u.id === 6 : !u.online) ? "gray" : ""} />
                      {preview ? (u.id === 6 ? "Зміна з 14:00" : "Онлайн") : u.online ? "Онлайн" : "Офлайн"}
                    </span>
                    <span>
                      {preview
                        ? { 5: 148, 7: 14, 9: 12, 6: 0 }[u.id] || 0
                        : fmt(u.scans_today)}
                      <small>Сканів</small>
                    </span>
                    <span>
                      {preview ? { 5: 26, 7: 2 }[u.id] || 0 : fmt(u.pending_count)}
                      <small>у черзі</small>
                    </span>
                    <span>
                      {preview
                        ? { 5: "09:12", 7: "09:12", 9: "10:02", 6: "19:48" }[
                            u.id
                          ]
                        : dateParts(u.last_sync_at || u.last_seen_at)[1]}
                      <small>{preview ? "22.10" : dateParts(u.last_sync_at || u.last_seen_at)[0]}</small>
                    </span>
                  </div>
                ))
              ) : (
                <Empty>{activity ? "Активності ще немає. Увійдіть у застосунок — за наявності з’єднання статистика оновиться автоматично." : "Не вдалося завантажити активність комірників."}</Empty>
              )}
              </div>
            </section>
            <section className="panel sync-panel">
              <div className="list-heading">
                <h2>Журнал останніх синхронізацій</h2>
                <button className="text-button" onClick={() => open("sync")}>
                  Усі
                </button>
              </div>
              <div className="dashboard-list-body" role="region" aria-label="Журнал останніх синхронізацій" tabIndex={0}>
                <Events a={a} />
              </div>
            </section>
          </>
        ) : (
          <>
            <section className="panel report-bottom">
              <div className="list-heading">
                <h2>Розбіжності під час інвентаризації</h2>
                <small>Факт мінус облік</small>
              </div>
              <Table
                headers={["Товар", "Облік", "Факт", "Різниця"]}
                empty={!preview && !differences.length}
              >
                {(preview ? [
                    { product_name: "Фарба акрилова біла 2.5л", expected_quantity: 118, quantity: 126, difference: 8 },
                    { product_name: "Саморізи 3.5×25 (уп. 1000)", expected_quantity: 61, quantity: 58, difference: -3 },
                    { product_name: "Рівень будівельний 60см", expected_quantity: 6, quantity: 8, difference: 2 },
                  ] : differences).map((row, i) => (
                    <tr
                      className="clickable"
                      key={`${row.document?.id || "preview"}-${row.id || i}`}
                      onClick={() =>
                        open(
                          "document",
                          row.document || data.documents.find((d) => d.status === "conflict"),
                        )
                      }
                    >
                      <td>
                        {row.product_name}
                        <small>{preview ? "ІНВ-0145 · Склад №1" : `${row.document.number} · ${row.document.warehouse_name}`}</small>
                      </td>
                      <td>{fmt(row.expected_quantity)}</td>
                      <td>{fmt(row.quantity)}</td>
                      <td>
                        {row.difference > 0 ? "+" : ""}
                        {fmt(row.difference)}
                      </td>
                    </tr>
                  ))}
              </Table>
            </section>
            <section className="panel report-bottom">
              <div className="list-heading">
                <h2>Низький залишок</h2>
                <button
                  className="text-button"
                  onClick={() => {
                    go("catalog");
                    setLow(true);
                  }}
                >
                  Усі
                </button>
              </div>
              <Table
                headers={["Товар", "SKU", "Залишок", "Мінімум"]}
                empty={!low.length}
              >
                {low.slice(0, 4).map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td>{p.sku}</td>
                    <td className="amber">{fmt(p.stock)}</td>
                    <td>{fmt(p.min_stock)}</td>
                  </tr>
                ))}
              </Table>
            </section>
          </>
        )}
      </div>
    </>
  );
}
