import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { apiGet, apiGetPage, apiMessage, apiSend, apiUpload } from "../api/client";
import { useToast } from "../components/toast";
import { Banner, Button, Field, Input, Page, Pager, QueryState, Select, Table } from "../components/ui";
import { queryError, useBranches } from "../hooks";
import { formatPkr, rupeesToMinor } from "../lib/money";
import type { Access } from "../types";

type Customer = { id: string; name: string; receivableMinor: number; walletMinor: number; phone: string | null };
type Payment = { id: string; method: string; status: string; amountMinor: number; customerId: string };
type Refund = { id: string; amountMinor: number; method: string; reason: string };
type Delivery = { id: string; status: string; type: string; orderId: string };
type StaffRow = { id: string; status: string; user: { name: string } | null };
type Expense = { id: string; amountMinor: number; incurredOn: string; paymentAccount: string };
type CashSession = { id: string; status: string; openingFloatMinor: number; varianceMinor?: number | null };
type Account = { code: string; name: string; type: string };
type Journal = { id: string; memo: string; postedAt: string };

export function CustomersPage({ access }: { access: Access }) {
  const client = useQueryClient();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const customers = useQuery({
    queryKey: ["customers", page],
    queryFn: () => apiGetPage<Customer[]>("/customers", { page: String(page), limit: "20" }),
  });
  const [selected, setSelected] = useState<string | null>(null);
  const statement = useQuery({
    queryKey: ["statement", selected],
    enabled: Boolean(selected),
    queryFn: () => apiGet<{ receivableMinor: number; entries: Array<{ id: string; type: string; amountMinor: number }> }>(`/customers/${selected}/statement`),
  });
  const [error, setError] = useState<string | null>(null);

  return (
    <Page title="Customers">
      {error ? <Banner tone="error">{error}</Banner> : null}
      {access.permissions.includes("customers.manage") ? (
        <form
          className="card"
          style={{ width: "100%", marginBottom: 16 }}
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            try {
              await apiSend("post", "/customers", {
                name: String(form.get("name")),
                ...(String(form.get("phone") ?? "") ? { phone: String(form.get("phone")) } : {}),
              });
              await client.invalidateQueries({ queryKey: ["customers"] });
              toast.success("Customer added.");
            } catch (err) {
              setError(apiMessage(err));
            }
          }}
        >
          <Field label="Name">
            <Input name="name" required />
          </Field>
          <Field label="Phone">
            <Input name="phone" />
          </Field>
          <Button type="submit">Add customer</Button>
        </form>
      ) : null}
      <QueryState loading={customers.isLoading} error={queryError(customers.error)} empty={(customers.data?.data ?? []).length === 0}>
        <Table headers={["Name", "Receivable", "Wallet", ""]}>
          {(customers.data?.data ?? []).map((customer) => (
            <tr key={customer.id}>
              <td>{customer.name}</td>
              <td>{formatPkr(customer.receivableMinor)}</td>
              <td>{formatPkr(customer.walletMinor)}</td>
              <td>
                <Button className="secondary" onClick={() => setSelected(customer.id)}>
                  Statement
                </Button>
              </td>
            </tr>
          ))}
        </Table>
        <Pager
          page={customers.data?.meta.page ?? page}
          limit={customers.data?.meta.limit ?? 20}
          total={customers.data?.meta.total ?? 0}
          onPage={setPage}
        />
      </QueryState>
      {selected && statement.data ? (
        <div className="card" style={{ width: "100%", marginTop: 16 }}>
          <h2>Receivable {formatPkr(statement.data.receivableMinor)}</h2>
          {statement.data.entries.map((entry) => (
            <p key={entry.id}>
              {entry.type} {formatPkr(entry.amountMinor)}
            </p>
          ))}
          {access.permissions.includes("payments.record") ? (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                try {
                  await apiSend("post", `/customers/${selected}/payments`, {
                    amountMinor: rupeesToMinor(String(form.get("amount"))),
                    method: "cash",
                  });
                  await client.invalidateQueries({ queryKey: ["customers"] });
                  await client.invalidateQueries({ queryKey: ["statement", selected] });
                  toast.success("Payment recorded.");
                } catch (err) {
                  setError(apiMessage(err));
                }
              }}
            >
              <Field label="Collect PKR">
                <Input name="amount" required />
              </Field>
              <Button type="submit">Record payment</Button>
            </form>
          ) : null}
        </div>
      ) : null}
    </Page>
  );
}

export function WalletsPage({ access }: { access: Access }) {
  const client = useQueryClient();
  const toast = useToast();
  const customers = useQuery({ queryKey: ["customers"], queryFn: () => apiGet<Customer[]>("/customers", { limit: "100" }) });
  const [selected, setSelected] = useState<string | null>(null);
  const wallet = useQuery({
    queryKey: ["wallet", selected],
    enabled: Boolean(selected),
    queryFn: () => apiGet<{ walletMinor: number; entries: Array<{ id: string; type: string; amountMinor: number }> }>(`/customers/${selected}/wallet`),
  });
  const [error, setError] = useState<string | null>(null);

  return (
    <Page title="Wallets">
      {error ? <Banner tone="error">{error}</Banner> : null}
      <p className="muted">Wallet balances stay separate from receivables.</p>
      <QueryState loading={customers.isLoading} error={queryError(customers.error)} empty={(customers.data ?? []).length === 0}>
        <Table headers={["Customer", "Wallet", ""]}>
          {(customers.data ?? []).map((customer) => (
            <tr key={customer.id}>
              <td>{customer.name}</td>
              <td>{formatPkr(customer.walletMinor)}</td>
              <td>
                <Button className="secondary" onClick={() => setSelected(customer.id)}>
                  Ledger
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      </QueryState>
      {selected ? (
        <div className="card" style={{ width: "100%", marginTop: 16 }}>
          <h2>Wallet {formatPkr(wallet.data?.walletMinor)}</h2>
          {(wallet.data?.entries ?? []).map((entry) => (
            <p key={entry.id}>
              {entry.type} {formatPkr(entry.amountMinor)}
            </p>
          ))}
          {access.permissions.includes("wallet.topup") ? (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                try {
                  await apiSend("post", "/wallets/topups", {
                    customerId: selected,
                    amountMinor: rupeesToMinor(String(form.get("amount"))),
                    method: "cash",
                  });
                  await client.invalidateQueries({ queryKey: ["wallet", selected] });
                  await client.invalidateQueries({ queryKey: ["customers"] });
                  toast.success("Wallet topped up.");
                } catch (err) {
                  setError(apiMessage(err));
                }
              }}
            >
              <Field label="Top-up PKR">
                <Input name="amount" required />
              </Field>
              <Button type="submit">Top up</Button>
            </form>
          ) : null}
          {access.permissions.includes("wallet.adjust") ? (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                try {
                  await apiSend("post", "/wallets/adjustments", {
                    customerId: selected,
                    direction: String(form.get("direction")),
                    amountMinor: rupeesToMinor(String(form.get("amount"))),
                    reason: String(form.get("reason")),
                  });
                  await client.invalidateQueries({ queryKey: ["wallet", selected] });
                  toast.success("Wallet adjusted.");
                } catch (err) {
                  setError(apiMessage(err));
                }
              }}
            >
              <Field label="Adjustment PKR">
                <Input name="amount" required />
              </Field>
              <Field label="Direction">
                <Select name="direction">
                  <option value="increase">Increase</option>
                  <option value="decrease">Decrease</option>
                </Select>
              </Field>
              <Field label="Reason">
                <Input name="reason" required />
              </Field>
              <Button type="submit">Adjust wallet</Button>
            </form>
          ) : null}
        </div>
      ) : null}
    </Page>
  );
}

export function PaymentsPage({ access }: { access: Access }) {
  const client = useQueryClient();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const payments = useQuery({
    queryKey: ["payments", page],
    queryFn: () => apiGetPage<Payment[]>("/payments", { page: String(page), limit: "20" }),
  });
  const refunds = useQuery({ queryKey: ["refunds"], queryFn: () => apiGet<Refund[]>("/refunds") });
  const [error, setError] = useState<string | null>(null);

  return (
    <Page title="Payments">
      {error ? <Banner tone="error">{error}</Banner> : null}
      <QueryState loading={payments.isLoading} error={queryError(payments.error)} empty={(payments.data?.data ?? []).length === 0}>
        <Table headers={["Payment", "Method", "Status", "Amount", ""]}>
          {(payments.data?.data ?? []).map((payment) => (
            <tr key={payment.id}>
              <td>{payment.id}</td>
              <td>{payment.method}</td>
              <td>{payment.status}</td>
              <td>{formatPkr(payment.amountMinor)}</td>
              <td className="row-actions">
                {payment.status === "pending" && access.permissions.includes("payments.record") ? (
                  <Button
                    className="secondary"
                    onClick={async () => {
                      try {
                        await apiSend("post", `/payments/${payment.id}/confirm`, {});
                        await client.invalidateQueries({ queryKey: ["payments"] });
                        toast.success("Payment confirmed.");
                      } catch (err) {
                        setError(apiMessage(err));
                      }
                    }}
                  >
                    Confirm
                  </Button>
                ) : null}
                {access.permissions.includes("payments.refund") ? (
                  <Button
                    className="secondary"
                    onClick={async () => {
                      try {
                        await apiSend("post", "/refunds", {
                          paymentId: payment.id,
                          amountMinor: payment.amountMinor,
                          method: payment.method === "wallet" ? "wallet" : "cash",
                          reason: "Refund from website",
                        });
                        await client.invalidateQueries({ queryKey: ["refunds"] });
                        toast.success("Refund posted.");
                      } catch (err) {
                        setError(apiMessage(err));
                      }
                    }}
                  >
                    Refund
                  </Button>
                ) : null}
              </td>
            </tr>
          ))}
        </Table>
        <Pager
          page={payments.data?.meta.page ?? page}
          limit={payments.data?.meta.limit ?? 20}
          total={payments.data?.meta.total ?? 0}
          onPage={setPage}
        />
      </QueryState>
      <h2>Refunds</h2>
      <QueryState loading={refunds.isLoading} error={queryError(refunds.error)} empty={(refunds.data ?? []).length === 0}>
        <Table headers={["Refund", "Method", "Amount", "Reason"]}>
          {(refunds.data ?? []).map((refund) => (
            <tr key={refund.id}>
              <td>{refund.id}</td>
              <td>{refund.method}</td>
              <td>{formatPkr(refund.amountMinor)}</td>
              <td>{refund.reason}</td>
            </tr>
          ))}
        </Table>
      </QueryState>
    </Page>
  );
}

export function DeliveryPage({ access }: { access: Access }) {
  const client = useQueryClient();
  const toast = useToast();
  const jobs = useQuery({ queryKey: ["deliveries"], queryFn: () => apiGet<Delivery[]>("/deliveries") });
  const staff = useQuery({
    queryKey: ["delivery-assignees"],
    enabled: access.permissions.includes("delivery.manage"),
    queryFn: () => apiGet<StaffRow[]>("/deliveries/assignees"),
  });
  const [error, setError] = useState<string | null>(null);
  const [assignee, setAssignee] = useState<Record<string, string>>({});

  return (
    <Page title="Delivery">
      {error ? <Banner tone="error">{error}</Banner> : null}
      <QueryState loading={jobs.isLoading} error={queryError(jobs.error)} empty={(jobs.data ?? []).length === 0}>
        <Table headers={["Job", "Type", "Status", ""]}>
          {(jobs.data ?? []).map((job) => (
            <tr key={job.id}>
              <td>{job.id}</td>
              <td>{job.type}</td>
              <td>{job.status}</td>
              <td className="row-actions">
                {access.permissions.includes("delivery.manage") && job.status !== "completed" && job.status !== "cancelled" ? (
                  <>
                    <Select
                      value={assignee[job.id] ?? ""}
                      onChange={(event) => setAssignee((current) => ({ ...current, [job.id]: event.target.value }))}
                    >
                      <option value="">Assign staff</option>
                      {(staff.data ?? [])
                        .filter((row) => row.status === "active")
                        .map((row) => (
                          <option key={row.id} value={row.id}>
                            {row.user?.name ?? row.id}
                          </option>
                        ))}
                    </Select>
                    <Button
                      className="secondary"
                      onClick={async () => {
                        const membershipId = assignee[job.id];
                        if (!membershipId) {
                          setError("Choose a staff member to assign.");
                          return;
                        }
                        try {
                          await apiSend("post", `/deliveries/${job.id}/assign`, { membershipId });
                          await client.invalidateQueries({ queryKey: ["deliveries"] });
                          toast.success("Delivery assigned.");
                        } catch (err) {
                          setError(apiMessage(err));
                        }
                      }}
                    >
                      Assign
                    </Button>
                  </>
                ) : null}
                {job.status !== "completed" && job.status !== "cancelled" ? (
                  <Button
                    className="secondary"
                    onClick={async () => {
                      try {
                        await apiSend("post", `/deliveries/${job.id}/complete`, {});
                        await client.invalidateQueries({ queryKey: ["deliveries"] });
                        toast.success("Delivery completed.");
                      } catch (err) {
                        setError(apiMessage(err));
                      }
                    }}
                  >
                    Complete
                  </Button>
                ) : null}
                {job.type === "delivery" && job.status !== "completed" && job.status !== "cancelled" ? (
                  <Button
                    className="secondary"
                    onClick={async () => {
                      try {
                        await apiSend("post", `/deliveries/${job.id}/fail`, { reason: "Failed from website" });
                        await client.invalidateQueries({ queryKey: ["deliveries"] });
                        toast.success("Delivery marked failed.");
                      } catch (err) {
                        setError(apiMessage(err));
                      }
                    }}
                  >
                    Fail
                  </Button>
                ) : null}
                <Input
                  type="file"
                  accept="image/*"
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    try {
                      await apiUpload(`/deliveries/${job.id}/proof`, file, "file");
                      toast.success("Delivery proof uploaded.");
                    } catch (err) {
                      setError(apiMessage(err));
                    }
                  }}
                />
              </td>
            </tr>
          ))}
        </Table>
      </QueryState>
    </Page>
  );
}

export function ExpensesPage() {
  const client = useQueryClient();
  const toast = useToast();
  const branches = useBranches(true);
  const categories = useQuery({ queryKey: ["expense-categories"], queryFn: () => apiGet<Array<{ id: string; name: string }>>("/expense-categories") });
  const expenses = useQuery({ queryKey: ["expenses"], queryFn: () => apiGet<Expense[]>("/expenses") });
  const [error, setError] = useState<string | null>(null);

  return (
    <Page title="Expenses">
      {error ? <Banner tone="error">{error}</Banner> : null}
      {(categories.data ?? []).length === 0 ? <Banner tone="info">Add a category before recording an expense.</Banner> : null}
      <form
        className="card"
        style={{ width: "100%", marginBottom: 16 }}
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          try {
            await apiSend("post", "/expense-categories", { name: String(form.get("name")) });
            await client.invalidateQueries({ queryKey: ["expense-categories"] });
            toast.success("Expense category added.");
          } catch (err) {
            setError(apiMessage(err));
          }
        }}
      >
        <Field label="Category">
          <Input name="name" required />
        </Field>
        <Button type="submit">Add category</Button>
      </form>
      <form
        className="card"
        style={{ width: "100%", marginBottom: 16 }}
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          try {
            const created = await apiSend<{ id: string }>("post", "/expenses", {
              categoryId: String(form.get("categoryId")),
              branchId: String(form.get("branchId")),
              amountMinor: rupeesToMinor(String(form.get("amount"))),
              paymentAccount: String(form.get("paymentAccount")),
              incurredOn: String(form.get("incurredOn")),
              note: String(form.get("note") || "") || undefined,
            });
            const file = (event.currentTarget.elements.namedItem("file") as HTMLInputElement | null)?.files?.[0];
            if (file) await apiUpload(`/expenses/${created.id}/attachments`, file);
            await client.invalidateQueries({ queryKey: ["expenses"] });
            toast.success("Expense recorded.");
          } catch (err) {
            setError(apiMessage(err));
          }
        }}
      >
        <Field label="Category">
          <Select name="categoryId" required>
            {(categories.data ?? []).map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Branch">
          <Select name="branchId" required>
            {(branches.data ?? []).map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Amount PKR">
          <Input name="amount" required />
        </Field>
        <Field label="Paid from">
          <Select name="paymentAccount">
            <option value="cash">Cash</option>
            <option value="bank">Bank</option>
          </Select>
        </Field>
        <Field label="Date">
          <Input name="incurredOn" type="date" required />
        </Field>
        <Field label="Note">
          <Input name="note" />
        </Field>
        <Field label="Attachment">
          <Input name="file" type="file" />
        </Field>
        <Button type="submit" disabled={(categories.data ?? []).length === 0}>
          Record expense
        </Button>
      </form>
      <QueryState loading={expenses.isLoading} error={queryError(expenses.error)} empty={(expenses.data ?? []).length === 0}>
        <Table headers={["Date", "Amount", "Account"]}>
          {(expenses.data ?? []).map((expense) => (
            <tr key={expense.id}>
              <td>{expense.incurredOn}</td>
              <td>{formatPkr(expense.amountMinor)}</td>
              <td>{expense.paymentAccount}</td>
            </tr>
          ))}
        </Table>
      </QueryState>
    </Page>
  );
}

export function CashPage() {
  const client = useQueryClient();
  const toast = useToast();
  const branches = useBranches(true);
  const sessions = useQuery({ queryKey: ["cash-sessions"], queryFn: () => apiGet<CashSession[]>("/cash-sessions") });
  const [error, setError] = useState<string | null>(null);

  return (
    <Page title="Cash">
      {error ? <Banner tone="error">{error}</Banner> : null}
      <form
        className="card"
        style={{ width: "100%", marginBottom: 16 }}
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          try {
            await apiSend("post", "/cash-sessions/open", {
              branchId: String(form.get("branchId")),
              openingFloatMinor: rupeesToMinor(String(form.get("float"))),
            });
            await client.invalidateQueries({ queryKey: ["cash-sessions"] });
            toast.success("Cash session opened.");
          } catch (err) {
            setError(apiMessage(err));
          }
        }}
      >
        <Field label="Branch">
          <Select name="branchId" required>
            {(branches.data ?? []).map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Opening float PKR">
          <Input name="float" required />
        </Field>
        <Button type="submit">Open session</Button>
      </form>
      <QueryState loading={sessions.isLoading} error={queryError(sessions.error)} empty={(sessions.data ?? []).length === 0}>
        <Table headers={["Session", "Status", "Float", "Variance", ""]}>
          {(sessions.data ?? []).map((session) => (
            <tr key={session.id}>
              <td>{session.id}</td>
              <td>{session.status}</td>
              <td>{formatPkr(session.openingFloatMinor)}</td>
              <td>{session.varianceMinor == null ? "—" : formatPkr(session.varianceMinor)}</td>
              <td className="row-actions">
                {session.status === "open" ? (
                  <>
                    <Button
                      className="secondary"
                      onClick={async () => {
                        try {
                          await apiSend("post", `/cash-sessions/${session.id}/movements`, {
                            direction: "in",
                            amountMinor: 100,
                            reason: "Cash in from website",
                          });
                          await client.invalidateQueries({ queryKey: ["cash-sessions"] });
                          toast.success("Cash in recorded.");
                        } catch (err) {
                          setError(apiMessage(err));
                        }
                      }}
                    >
                      Cash in 1.00
                    </Button>
                    <Button
                      className="secondary"
                      onClick={async () => {
                        const counted = window.prompt("Counted cash PKR");
                        if (!counted) return;
                        try {
                          await apiSend("post", `/cash-sessions/${session.id}/close`, {
                            countedCashMinor: rupeesToMinor(counted),
                          });
                          await client.invalidateQueries({ queryKey: ["cash-sessions"] });
                          toast.success("Cash session closed.");
                        } catch (err) {
                          setError(apiMessage(err));
                        }
                      }}
                    >
                      Close
                    </Button>
                  </>
                ) : null}
              </td>
            </tr>
          ))}
        </Table>
      </QueryState>
    </Page>
  );
}

export function AccountingPage({ access }: { access: Access }) {
  const client = useQueryClient();
  const toast = useToast();
  const accounts = useQuery({ queryKey: ["accounts"], queryFn: () => apiGet<Account[]>("/accounts") });
  const journals = useQuery({ queryKey: ["journals"], queryFn: () => apiGet<Journal[]>("/journals") });
  const trial = useQuery({
    queryKey: ["report", "trial-balance"],
    enabled: access.permissions.includes("reports.financial"),
    queryFn: () => apiGet<{ debitMinor: number; creditMinor: number }>("/reports/trial-balance"),
  });
  const profit = useQuery({
    queryKey: ["report", "profit-loss"],
    enabled: access.permissions.includes("reports.financial"),
    queryFn: () => apiGet<{ revenueMinor: number; expenseMinor: number; profitMinor: number }>("/reports/profit-loss"),
  });
  const [error, setError] = useState<string | null>(null);

  return (
    <Page title="Accounting">
      {error ? <Banner tone="error">{error}</Banner> : null}
      <p className="muted">These figures come from posted journals. This is not a legal tax-compliance claim.</p>
      {trial.data ? (
        <Banner tone="info">
          Trial balance debit {formatPkr(trial.data.debitMinor)} · credit {formatPkr(trial.data.creditMinor)}
        </Banner>
      ) : null}
      {profit.data ? (
        <Banner tone="info">
          Revenue {formatPkr(profit.data.revenueMinor)} · profit {formatPkr(profit.data.profitMinor)}
        </Banner>
      ) : null}
      {access.permissions.includes("accounting.post") ? (
        <form
          className="card"
          style={{ width: "100%", marginBottom: 16 }}
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            try {
              await apiSend("post", "/journals", {
                memo: String(form.get("memo")),
                lines: [
                  { accountCode: String(form.get("debitCode")), debitMinor: rupeesToMinor(String(form.get("amount"))), creditMinor: 0 },
                  { accountCode: String(form.get("creditCode")), debitMinor: 0, creditMinor: rupeesToMinor(String(form.get("amount"))) },
                ],
              });
              await client.invalidateQueries({ queryKey: ["journals"] });
              toast.success("Journal posted.");
            } catch (err) {
              setError(apiMessage(err));
            }
          }}
        >
          <Field label="Memo">
            <Input name="memo" required />
          </Field>
          <Field label="Debit account">
            <Input name="debitCode" required />
          </Field>
          <Field label="Credit account">
            <Input name="creditCode" required />
          </Field>
          <Field label="Amount PKR">
            <Input name="amount" required />
          </Field>
          <Button type="submit">Post journal</Button>
        </form>
      ) : null}
      <QueryState loading={accounts.isLoading} error={queryError(accounts.error)} empty={(accounts.data ?? []).length === 0}>
        <Table headers={["Code", "Name", "Type"]}>
          {(accounts.data ?? []).map((account) => (
            <tr key={account.code}>
              <td>{account.code}</td>
              <td>{account.name}</td>
              <td>{account.type}</td>
            </tr>
          ))}
        </Table>
      </QueryState>
      <h2>Journals</h2>
      <QueryState loading={journals.isLoading} error={queryError(journals.error)} empty={(journals.data ?? []).length === 0}>
        <Table headers={["Memo", "Posted", ""]}>
          {(journals.data ?? []).map((journal) => (
            <tr key={journal.id}>
              <td>{journal.memo}</td>
              <td>{journal.postedAt}</td>
              <td>
                {access.permissions.includes("accounting.post") ? (
                  <Button
                    className="secondary"
                    onClick={async () => {
                      try {
                        await apiSend("post", `/journals/${journal.id}/reverse`, { reason: "Reversed from website" });
                        await client.invalidateQueries({ queryKey: ["journals"] });
                        toast.success("Journal reversed.");
                      } catch (err) {
                        setError(apiMessage(err));
                      }
                    }}
                  >
                    Reverse
                  </Button>
                ) : null}
              </td>
            </tr>
          ))}
        </Table>
      </QueryState>
    </Page>
  );
}
