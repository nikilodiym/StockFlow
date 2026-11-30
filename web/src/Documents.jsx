import { useEffect, useState } from "react";
import {
  Download,
  Trash2,
  FileText,
  ArrowDownToLine,
  ArrowLeftRight,
  ChevronDown,
} from "lucide-react";
import { types, statuses } from "./data";
import {
  Tabs,
  Button,
  Table,
  Tile,
  Pagination,
  fmt,
  dateParts,
} from "./ui";
import { exportCSV } from "./api";
import { inWarehouse } from "./analytics";
import { documentStatus } from "./documentStatus";
import DocumentStatusBadge from "./DocumentStatusBadge";
export default function Documents({ a }) {
  const {
    data,
    preview,
    warehouse,
    query,
    setQuery,
    pagination,
    setPagination,
    open,
  } = a;
  const [type, setType] = useState("all"),
    [status, setStatus] = useState("all"),
    [period, setPeriod] = useState("all"),
    [reverse, setReverse] = useState(false);
  useEffect(
    () => setPagination(1),
    [type, status, period, reverse, setPagination],
  );
  const warehouseDocuments = data.documents.filter(d => inWarehouse(d, warehouse));
  let visible = warehouseDocuments.filter(
    (d) =>
      `${d.number} ${d.created_by_name} ${(d.lines || []).map((l) => l.product_name).join(" ")}`
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (type === "all" || d.type === type) &&
      (status === "all" || documentStatus(d) === status) &&
      inWarehouse(d, warehouse) &&
      (period === "all" ||
        (preview
          ? period === "week" || d.date === "22.10"
          : d.created_at && (period === "today"
            ? new Date(d.created_at).toLocaleDateString("en-CA", { timeZone: "Europe/Kyiv" }) === new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Kyiv" })
            : new Date(d.created_at).getTime() > Date.now() - 604800000))),
  );
  if (reverse) visible = [...visible].reverse();
  useEffect(() => {
    setPagination(page => Math.min(page, Math.max(1, Math.ceil(visible.length / 10))));
  }, [visible.length, setPagination]);
  const rows = visible.slice((pagination - 1) * 10, pagination * 10);
  return (
    <>
      <div className="toolbar">
        <Tabs
          items={[
            ["all", `Усі ${warehouseDocuments.length}`],
            ...Object.entries(types).map(([id, label]) => [
              id,
              `${label} ${warehouseDocuments.filter((d) => d.type === id).length}`,
            ]),
          ]}
          value={type}
          onChange={setType}
        />
        <Button
          icon={Download}
          onClick={() =>
            exportCSV(
              "warego-documents.csv",
              ["Номер", "Тип", "Склад", "Автор", "Кількість", "Статус"],
              visible.map((d) => [
                d.number,
                types[d.type],
                data.warehouses.find((w) => w.id === d.warehouse)?.name,
                d.created_by_name,
                d.total_quantity,
                statuses[documentStatus(d)],
              ]),
            )
          }
        >
          Експорт CSV
        </Button>
      </div>
      <div className="filters document-filters">
        <input
          placeholder="Номер, автор або товар"
          aria-label="Пошук документів"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="filter-pills">
          {[
            ["all", "Усі дати"],
            ["today", "Сьогодні"],
            ["week", "7 днів"],
          ].map(([id, label]) => (
            <button
              className={period === id ? "selected" : ""}
              onClick={() => setPeriod(id)}
              key={id}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="filter-pills">
          {[
            ["all", "Усі статуси"],
            ["draft", "Чернетка"],
            ["posted", "Проведено"],
            ["synced", "Синхронізовано"],
            ["conflict", "Конфлікт"],
            ["cancelled", "Скасовано"],
          ].map(([id, label]) => (
            <button
              className={status === id ? "selected" : ""}
              onClick={() => setStatus(id)}
              key={id}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <section className="panel documents-table">
        <Table
          headers={[
            "Документ",
            <button className="sort" onClick={() => setReverse(!reverse)}>
              Дата <ChevronDown size={20} />
            </button>,
            "Склад",
            "Автор",
            "Поз",
            "Кількість",
            "Статус",
          ]}
          empty={!rows.length}
        >
          {rows.map((d) => {
            const Icon =
              d.type === "writeoff"
                ? Trash2
                : d.type === "transfer"
                  ? ArrowLeftRight
                  : d.type === "receipt"
                    ? ArrowDownToLine
                    : FileText;
            return (
              <tr
                className="clickable"
                key={d.id}
                onClick={() => open("document", d)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter") open("document", d);
                }}
              >
                <td>
                  <div className="cell-title">
                    <Tile>
                      <Icon size={24} strokeWidth={1.6} />
                    </Tile>
                    <span>
                      {d.number}
                      <small>{types[d.type]}</small>
                    </span>
                  </div>
                </td>
                <td>
                  {d.date || dateParts(d.created_at)[0]}
                  <small>{d.time || dateParts(d.created_at)[1]}</small>
                </td>
                <td>
                  {preview
                    ? `Склад №${d.warehouse}`
                    : data.warehouses.find((w) => w.id === d.warehouse)?.name ||
                      "—"}
                  {d.type === "transfer" &&
                    (preview
                      ? " → Склад №2"
                      : (d.destination_warehouse || d.destination) &&
                        ` → ${d.destination_name || data.warehouses.find((w) => w.id === (d.destination_warehouse || d.destination))?.name || "—"}`)}
                </td>
                <td>
                  {d.created_by_name}
                  <small>{d.author_code || ""}</small>
                </td>
                <td>{d.positions || d.lines?.length || 0}</td>
                <td>{fmt(d.total_quantity)}</td>
                <td>
                  <DocumentStatusBadge document={d} />
                </td>
              </tr>
            );
          })}
        </Table>
        <Pagination
          total={visible.length}
          page={pagination}
          onChange={setPagination}
        />
      </section>
      <small className="footnote">
        Статус проведення підтверджує сервер. Дані автоматично оновлюються кожні 15 секунд;
        офлайн-зміни з’являються після синхронізації пристрою.
      </small>
    </>
  );
}
