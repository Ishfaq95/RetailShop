import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiGet } from "../api/client";
import { Banner, Page, QueryState } from "../components/ui";
import { queryError } from "../hooks";
import { formatPkr } from "../lib/money";

type Dashboard = {
  inclusion: string;
  cards: Array<{ key: string; label: string; value: number; unit: "count" | "minor" }>;
};

export function DashboardPage() {
  const query = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiGet<Dashboard>("/dashboard"),
  });
  const cards = query.data?.cards ?? [];
  const chartRows = cards
    .filter((card) => card.unit === "minor")
    .map((card) => ({ name: card.label, amount: card.value / 100 }));

  return (
    <Page
      title="Dashboard"
      actions={
        <Link className="btn" to="/pos">
          Open sales
        </Link>
      }
    >
      <QueryState loading={query.isLoading} error={queryError(query.error)} empty={!query.isLoading && cards.length === 0}>
        <Banner tone="info">{query.data?.inclusion}</Banner>
        <div className="grid grid-2">
          {cards.map((card, index) => (
            <article className={`stat-card tone-${index % 3}`} key={card.key}>
              <span>{card.label}</span>
              <strong>{card.unit === "minor" ? formatPkr(card.value) : card.value}</strong>
            </article>
          ))}
        </div>
        {chartRows.length > 0 ? (
          <div className="stat" style={{ height: 280, marginTop: 16 }}>
            <ResponsiveContainer>
              <BarChart data={chartRows}>
                <XAxis dataKey="name" hide />
                <YAxis />
                <Tooltip />
                <Bar dataKey="amount" fill="#1d4ed8" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : null}
      </QueryState>
    </Page>
  );
}
