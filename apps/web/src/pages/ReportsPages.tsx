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
  const rows = Array.isArray(data.rows) ? (data.rows as Array<Record<string, unknown>>) : [];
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
        {rows.length > 0 ? (
          <Table headers={Object.keys(rows[0] ?? {})}>
            {rows.map((row, index) => (
              <tr key={index}>
                {Object.values(row).map((value, cell) => (
                  <td key={cell}>{typeof value === "number" && String(Object.keys(row)[cell]).toLowerCase().includes("minor") ? formatPkr(value) : String(value ?? "—")}</td>
                ))}
              </tr>
            ))}
          </Table>
        ) : (
          <pre>{JSON.stringify(data, null, 2)}</pre>
        )}
      </QueryState>
    </Page>
  );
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
