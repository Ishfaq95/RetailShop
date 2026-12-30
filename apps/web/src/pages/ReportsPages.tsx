import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { apiGet } from "../api/client";
import { Banner, Button, Field, Input, Page, QueryState, Select, Table } from "../components/ui";
import { queryError } from "../hooks";
import { formatPkr } from "../lib/money";
import type { Access } from "../types";

const operationalKeys = [
  "sales-summary",
  "sales-detail",
  "sales-channel",
  "sales-by-product",
  "sales-by-category",
  "sales-by-branch",
  "sales-by-staff",
  "purchases",
  "supplier-balances",
  "stock",
  "low-stock",
  "stock-movements",
  "inventory-valuation",
  "orders",
  "payments",
  "refunds",
  "outstanding",
  "expenses",
  "cash-summary",
];

const financialKeys = [
  "trial-balance",
  "profit-loss",
  "balance-sheet",
  "cash-flow",
  "receivables",
  "payables",
  "wallet-liability",
  "inventory",
];

export function ReportsPage({ access }: { access: Access }) {
  const keys = [
    ...(access.permissions.includes("reports.operational") ? operationalKeys : []),
    ...(access.permissions.includes("reports.financial") ? financialKeys : []),
  ];
  const [reportKey, setReportKey] = useState(keys[0] ?? "sales-summary");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const query = useQuery({
    queryKey: ["report", reportKey, from, to],
    enabled: keys.includes(reportKey),
    queryFn: () =>
      apiGet<Record<string, unknown>>(`/reports/${reportKey}`, {
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
      }),
  });

  const data = query.data ?? {};
  const rows = reportRows(data);
  const totals = reportTotals(data);
  const inclusion = typeof data.inclusion === "string" ? data.inclusion : "Posted financial report.";

  return (
    <Page title="Reports">
      <div className="card" style={{ width: "100%", marginBottom: 16 }}>
        <Field label="Report">
          <Select value={reportKey} onChange={(event) => setReportKey(event.target.value)}>
            {keys.map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="From">
          <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </Field>
        <Field label="To">
          <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </Field>
        <Button className="secondary" onClick={() => query.refetch()}>
          Refresh
        </Button>
      </div>
      <QueryState loading={query.isLoading} error={queryError(query.error)}>
        <Banner tone="info">{inclusion}</Banner>
        {totals.length > 0 ? (
          <Table headers={["Figure", "Value"]}>
            {totals.map((row) => (
              <tr key={row.label}>
                <td>{row.label}</td>
                <td>{row.value}</td>
              </tr>
            ))}
          </Table>
        ) : null}
        {rows.length > 0 ? (
          <Table headers={Object.keys(rows[0] ?? {})}>
            {rows.map((row, index) => (
              <tr key={index}>
                {Object.values(row).map((value, cell) => (
                  <td key={cell}>{formatReportCell(Object.keys(row)[cell] ?? "", value)}</td>
                ))}
              </tr>
            ))}
          </Table>
        ) : totals.length === 0 ? (
          <p className="muted">No rows for this report.</p>
        ) : null}
      </QueryState>
    </Page>
  );
}

function formatReportCell(key: string, value: unknown) {
  if (typeof value === "number" && key.toLowerCase().includes("minor")) return formatPkr(value);
  if (value == null) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function reportRows(data: Record<string, unknown>) {
  if (Array.isArray(data.rows)) return data.rows as Array<Record<string, unknown>>;
  if (Array.isArray(data.income) || Array.isArray(data.expenses)) {
    return [
      ...((data.income as Array<Record<string, unknown>> | undefined) ?? []).map((row) => ({ section: "Income", ...row })),
      ...((data.expenses as Array<Record<string, unknown>> | undefined) ?? []).map((row) => ({ section: "Expense", ...row })),
    ];
  }
  if (Array.isArray(data.assets) || Array.isArray(data.liabilities) || Array.isArray(data.equity)) {
    return [
      ...((data.assets as Array<Record<string, unknown>> | undefined) ?? []).map((row) => ({ section: "Asset", ...row })),
      ...((data.liabilities as Array<Record<string, unknown>> | undefined) ?? []).map((row) => ({ section: "Liability", ...row })),
      ...((data.equity as Array<Record<string, unknown>> | undefined) ?? []).map((row) => ({ section: "Equity", ...row })),
    ];
  }
  if (Array.isArray(data.customers)) return data.customers as Array<Record<string, unknown>>;
  if (Array.isArray(data.suppliers)) return data.suppliers as Array<Record<string, unknown>>;
  return [];
}

function reportTotals(data: Record<string, unknown>) {
  const source =
    data.totals && typeof data.totals === "object"
      ? (data.totals as Record<string, unknown>)
      : data;
  return Object.entries(source)
    .filter(([key, value]) => key !== "rows" && key !== "income" && key !== "expenses" && key !== "assets" && key !== "liabilities" && key !== "equity" && key !== "customers" && key !== "suppliers" && key !== "filters" && (typeof value === "number" || typeof value === "string" || typeof value === "boolean"))
    .map(([key, value]) => ({
      label: key,
      value: typeof value === "number" && key.toLowerCase().includes("minor") ? formatPkr(value) : String(value),
    }));
}

export function AuditPage() {
  const query = useQuery({
    queryKey: ["audit"],
    queryFn: () => apiGet<Array<{ id: string; action: string; summary: string; createdAt: string }>>("/audit"),
  });

  return (
    <Page title="Audit">
      <QueryState loading={query.isLoading} error={queryError(query.error)} empty={(query.data ?? []).length === 0}>
        <Table headers={["When", "Action", "Summary"]}>
          {(query.data ?? []).map((row) => (
            <tr key={row.id}>
              <td>{row.createdAt}</td>
              <td>{row.action}</td>
              <td>{row.summary}</td>
            </tr>
          ))}
        </Table>
      </QueryState>
    </Page>
  );
}
