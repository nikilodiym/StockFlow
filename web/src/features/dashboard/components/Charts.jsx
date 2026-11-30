import { useState } from "react";
import { fmt } from "../../../shared/lib/format";
import { Empty, Segments, Table } from "../../../shared/ui";
import { chartScale } from "../model";
export function CategoryChart({ categories, warehouse, reports }) {
  const [view, setView] = useState("chart");
  const maximum = Math.max(1, ...categories.map(c => Math.abs(Number(c.stock)) || 0));
  return (
    <section className="panel chart-panel">
      <div className="panel-heading">
        <div>
          <h2>{reports ? "Статистика залишків" : "Залишки за категоріями"}</h2>
          <small>{warehouse || "Усі склади"}</small>
        </div>
        <Segments
          items={[
            ["chart", "Графік"],
            ["table", "Таблиця"],
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      {view === "chart" ? (
        <div className="category-chart" role="img" aria-label="Залишки за категоріями">
          {categories.map((c) => (
            <div className="category-bar" key={c.id}>
              <span>{c.name}</span>
              <div className="bar-track">
                <i
                  style={{
                    width: `${(Math.abs(Number(c.stock)) / maximum) * 100}%`,
                  }}
                />
              </div>
              <span>{fmt(c.stock)}</span>
            </div>
          ))}
        </div>
      ) : (
        <Table headers={["Категорія", "Залишок"]} empty={!categories.length}>
          {categories.map((c) => (
            <tr key={c.id}>
              <td>{c.name}</td>
              <td>{fmt(c.stock)}</td>
            </tr>
          ))}
        </Table>
      )}
    </section>
  );
}
export function ScanChart({ preview, reports, manager = false, activity }) {
  const [view, setView] = useState("chart"),
    [period, setPeriod] = useState("today");
  const week = reports || period === "week",
    sampleValues = week
      ? [790, 0, 0, 750, 805, 908, 174]
      : [
          manager ? 38 : 44,
          manager ? 64 : 75,
          manager ? 46 : 54,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
        ],
    sampleLabels = week
      ? ["16.10", "17.10", "18.10", "19.10", "20.10", "21.10", "22.10"]
      : [
          "08",
          "09",
          "10",
          "11",
          "12",
          "13",
          "14",
          "15",
          "16",
          "17",
          "18",
          "19",
        ];
  const series = week ? activity?.scan_days : activity?.scan_hours;
  const values = preview ? sampleValues : (series || []).map(row => row.count);
  const labels = preview ? sampleLabels : (series || []).map(row => row.label);
  const scale = preview ? (week ? 1000 : 85) : chartScale(values);
  return (
    <section className="panel chart-panel">
      <div className="panel-heading">
        <div>
          <h2>Динаміка сканування</h2>
          <small>
            {reports && preview
              ? "Останні 7 днів, 22.10 ще триває"
              : week
                ? "За останні 7 днів"
                : "Сьогодні за годинами"}
          </small>
        </div>
        <div className="chart-controls">
          {!reports && (
            <Segments
              items={[
                ["today", "Сьогодні"],
                ["week", "7 днів"],
              ]}
              value={period}
              onChange={setPeriod}
            />
          )}
          <Segments
            items={[
              ["chart", "Графік"],
              ["table", "Таблиця"],
            ]}
            value={view}
            onChange={setView}
          />
        </div>
      </div>
      {!preview && !activity ? (
        <Empty>Не вдалося завантажити статистику сканувань.</Empty>
      ) : view === "chart" ? (
        <div className={`scan-chart ${!preview && !week ? "full-day" : ""}`} role="img" aria-label="Динаміка сканування">
          <div className="y-axis">
            <span>{preview ? (week ? "1 000" : "80") : fmt(scale)}</span>
            <span>{preview ? (week ? "500" : "40") : fmt(scale / 2)}</span>
            <span>0</span>
          </div>
          <div className="plot">
            {values.map((n, i) => (
              <div className="scan-column" key={i} title={`${labels[i]}: ${n} сканувань`}>
                <div className="column-space">
                  {n > 0 ? (
                    <div
                      className={`column ${i === (week ? 6 : 2) ? "green" : ""}`}
                      style={{ height: `${(n / scale) * 100}%` }}
                    >
                      <b>{n}</b>
                    </div>
                  ) : (
                    <div className="zero">—</div>
                  )}
                </div>
                <small>{labels[i]}</small>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <Table headers={["Період", "Сканувань"]}>
          {values.map((n, i) => (
            <tr key={i}>
              <td>{labels[i]}</td>
              <td>{n}</td>
            </tr>
          ))}
        </Table>
      )}
    </section>
  );
}
