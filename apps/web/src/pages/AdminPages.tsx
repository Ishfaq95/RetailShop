import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { apiGet, apiMessage, apiSend } from "../api/client";
import { useToast } from "../components/toast";
import { Banner, Button, Field, Input, Page, QueryState, Select, Table } from "../components/ui";
import { queryError, useBranches, useBusiness } from "../hooks";
import { rupeesToMinor } from "../lib/money";
import type { Access, Branch } from "../types";

export function SettingsPage({ access }: { access: Access }) {
  const business = useBusiness(access.permissions.includes("business.settings.read"));
  const client = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const settings = business.data?.settings;

  return (
    <Page title="Settings">
      <QueryState loading={business.isLoading} error={queryError(business.error)}>
        {business.data ? (
          <form
            className="card"
            style={{ width: "100%" }}
            onSubmit={async (event) => {
              event.preventDefault();
              if (!access.permissions.includes("business.settings.update") || !settings) return;
              const form = new FormData(event.currentTarget);
              setError(null);
              try {
                await apiSend("patch", "/businesses/current/settings", {
                  currency: String(form.get("currency") ?? "PKR"),
                  timezone: String(form.get("timezone") ?? "Asia/Karachi"),
                  reservationMinutes: Number(form.get("reservationMinutes")),
                  stockVisibility: String(form.get("stockVisibility")),
                  taxRateBps: Number(form.get("taxRateBps")),
                  delivery: {
                    pickupEnabled: form.get("pickupEnabled") === "on",
                    deliveryEnabled: form.get("deliveryEnabled") === "on",
                    feeMinor: rupeesToMinor(String(form.get("fee") ?? "0")),
                    freeAboveMinor: String(form.get("freeAbove") ?? "")
                      ? rupeesToMinor(String(form.get("freeAbove")))
                      : null,
                  },
                });
                await client.invalidateQueries({ queryKey: ["business"] });
                toast.success("Settings saved.");
              } catch (err) {
                setError(apiMessage(err));
              }
            }}
          >
            {error ? <Banner tone="error">{error}</Banner> : null}
            <p className="muted">Invoice numbering and payment-method catalogues are not in the current settings API.</p>
            <Field label="Currency">
              <Input name="currency" defaultValue={settings?.currency} disabled={!access.permissions.includes("business.settings.update")} />
            </Field>
            <Field label="Timezone">
              <Input name="timezone" defaultValue={settings?.timezone} disabled={!access.permissions.includes("business.settings.update")} />
            </Field>
            <Field label="Reservation minutes">
              <Input name="reservationMinutes" type="number" defaultValue={settings?.reservationMinutes} disabled={!access.permissions.includes("business.settings.update")} />
            </Field>
            <Field label="Stock visibility">
              <Select name="stockVisibility" defaultValue={settings?.stockVisibility} disabled={!access.permissions.includes("business.settings.update")}>
                <option value="exact">Exact quantity</option>
                <option value="in_stock_out">In stock / out of stock</option>
                <option value="availability">Availability status</option>
              </Select>
            </Field>
            <Field label="Tax rate (basis points)">
              <Input name="taxRateBps" type="number" defaultValue={settings?.taxRateBps} disabled={!access.permissions.includes("business.settings.update")} />
            </Field>
            <label>
              <input name="pickupEnabled" type="checkbox" defaultChecked={settings?.delivery.pickupEnabled} /> Pickup enabled
            </label>
            <label>
              <input name="deliveryEnabled" type="checkbox" defaultChecked={settings?.delivery.deliveryEnabled} /> Delivery enabled
            </label>
            <Field label="Delivery fee (PKR)">
              <Input name="fee" defaultValue={((settings?.delivery.feeMinor ?? 0) / 100).toFixed(2)} />
            </Field>
            <Field label="Free delivery above (PKR)">
              <Input
                name="freeAbove"
                defaultValue={settings?.delivery.freeAboveMinor != null ? (settings.delivery.freeAboveMinor / 100).toFixed(2) : ""}
              />
            </Field>
            {access.permissions.includes("business.settings.update") ? <Button type="submit">Save settings</Button> : null}
          </form>
        ) : null}
      </QueryState>
    </Page>
  );
}

export function BranchesPage({ access }: { access: Access }) {
  const branches = useBranches(true);
  const client = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const canManage = access.permissions.includes("business.branches.manage");

  return (
    <Page title="Branches">
      {error ? <Banner tone="error">{error}</Banner> : null}
      {canManage ? (
        <form
          className="card"
          style={{ width: "100%", marginBottom: 16 }}
          onSubmit={async (event) => {
            event.preventDefault();
            const formElement = event.currentTarget;
            const form = new FormData(formElement);
            setError(null);
            try {
              await apiSend("post", "/branches", {
                name: String(form.get("name")),
                code: String(form.get("code")),
                ...(String(form.get("address") ?? "") ? { address: String(form.get("address")) } : {}),
              });
              formElement.reset();
              await client.invalidateQueries({ queryKey: ["branches"] });
              toast.success("Branch created.");
            } catch (err) {
              setError(apiMessage(err));
            }
          }}
        >
          <Field label="Name">
            <Input name="name" required />
          </Field>
          <Field label="Code">
            <Input name="code" required />
          </Field>
          <Field label="Address">
            <Input name="address" />
          </Field>
          <Button type="submit">Create branch</Button>
        </form>
      ) : null}
      <QueryState loading={branches.isLoading} error={queryError(branches.error)} empty={(branches.data ?? []).length === 0}>
        <Table headers={["Name", "Code", "Status", "Address", ""]}>
          {(branches.data ?? []).map((branch: Branch) => (
            <tr key={branch.id}>
              <td>{branch.name}</td>
              <td>{branch.code}</td>
              <td>{branch.status}</td>
              <td>{branch.address ?? "—"}</td>
              <td>
                {canManage && branch.status === "active" ? (
                  <Button
                    className="secondary"
                    onClick={async () => {
                      try {
                        await apiSend("patch", `/branches/${branch.id}`, { status: "inactive" });
                        await client.invalidateQueries({ queryKey: ["branches"] });
                        toast.success("Branch deactivated.");
                      } catch (err) {
                        setError(apiMessage(err));
                      }
                    }}
                  >
                    Deactivate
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

type StaffRow = {
  id: string;
  status: string;
  branchIds: string[];
  roles: Array<{ id: string; name: string }>;
  user: { id: string; name: string; email: string | null; phone: string | null } | null;
};

type RoleRow = { id: string; name: string; permissionKeys: string[] };

export function StaffPage({ access }: { access: Access }) {
  const staff = useQuery({ queryKey: ["staff"], queryFn: () => apiGet<StaffRow[]>("/staff") });
  const roles = useQuery({ queryKey: ["roles"], queryFn: () => apiGet<RoleRow[]>("/roles") });
  const branches = useBranches(true);
  const client = useQueryClient();
  const toast = useToast();
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [passwordFor, setPasswordFor] = useState<string | null>(null);
  const invite = useMutation({
    mutationFn: (body: unknown) => apiSend<{ inviteToken?: string; status?: string }>("post", "/staff", body),
    onSuccess: async (result) => {
      setInviteToken(result.inviteToken ?? null);
      toast.success(
        result.status === "active"
          ? "Staff created. They can sign in with the email or phone and password you entered."
          : "Staff invited.",
      );
      await client.invalidateQueries({ queryKey: ["staff"] });
    },
  });

  return (
    <Page title="Staff">
      {error ? <Banner tone="error">{error}</Banner> : null}
      {inviteToken ? <Banner tone="info">Invite token for development: {inviteToken}</Banner> : null}
      {access.permissions.includes("staff.manage") ? (
        <form
          className="card"
          style={{ width: "100%", marginBottom: 16 }}
          onSubmit={async (event) => {
            event.preventDefault();
            const formElement = event.currentTarget;
            const form = new FormData(formElement);
            setError(null);
            try {
              await invite.mutateAsync({
                name: String(form.get("name")),
                ...(String(form.get("email") ?? "") ? { email: String(form.get("email")) } : {}),
                ...(String(form.get("phone") ?? "") ? { phone: String(form.get("phone")) } : {}),
                roleIds: [String(form.get("roleId"))],
                ...(String(form.get("branchId") ?? "") ? { branchIds: [String(form.get("branchId"))] } : {}),
                password: String(form.get("password")),
              });
              formElement.reset();
            } catch (err) {
              setError(apiMessage(err));
            }
          }}
        >
          <Field label="Name">
            <Input name="name" required />
          </Field>
          <Field label="Email">
            <Input name="email" type="email" />
          </Field>
          <Field label="Phone">
            <Input name="phone" />
          </Field>
          <Field label="Password">
            <Input name="password" type="password" required minLength={8} />
          </Field>
          <Field label="Role">
            <Select name="roleId" required>
              {(roles.data ?? []).map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Branch (optional)">
            <Select name="branchId">
              <option value="">All allowed branches</option>
              {(branches.data ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit">Create staff</Button>
        </form>
      ) : null}
      {access.permissions.includes("roles.manage") ? (
        <form
          className="card"
          style={{ width: "100%", marginBottom: 16 }}
          onSubmit={async (event) => {
            event.preventDefault();
            const formElement = event.currentTarget;
            const form = new FormData(formElement);
            try {
              await apiSend("post", "/roles", {
                name: String(form.get("roleName")),
                permissionKeys: String(form.get("permissionKeys"))
                  .split(",")
                  .map((item) => item.trim())
                  .filter(Boolean),
              });
              formElement.reset();
              await client.invalidateQueries({ queryKey: ["roles"] });
              toast.success("Role created.");
            } catch (err) {
              setError(apiMessage(err));
            }
          }}
        >
          <Field label="Custom role name">
            <Input name="roleName" required />
          </Field>
          <Field label="Permission keys, comma separated">
            <Input name="permissionKeys" required placeholder="sales.read, pos.sell" />
          </Field>
          <Button type="submit">Create role</Button>
        </form>
      ) : null}
      <QueryState loading={staff.isLoading} error={queryError(staff.error)} empty={(staff.data ?? []).length === 0}>
        <Table headers={["Name", "Contact", "Roles", "Status", ""]}>
          {(staff.data ?? []).map((row) => (
            <tr key={row.id}>
              <td>{row.user?.name ?? "Invited user"}</td>
              <td>{row.user?.email ?? row.user?.phone ?? "—"}</td>
              <td>{row.roles.map((role) => role.name).join(", ")}</td>
              <td>{row.status}</td>
              <td>
                {access.permissions.includes("staff.manage") && row.status === "invited" ? (
                  passwordFor === row.id ? (
                    <form
                      onSubmit={async (event) => {
                        event.preventDefault();
                        const form = new FormData(event.currentTarget);
                        setError(null);
                        try {
                          await apiSend("patch", `/staff/${row.id}`, { password: String(form.get("password")) });
                          setPasswordFor(null);
                          toast.success("Staff password saved. They can sign in now.");
                          await client.invalidateQueries({ queryKey: ["staff"] });
                        } catch (err) {
                          setError(apiMessage(err));
                        }
                      }}
                    >
                      <Input name="password" type="password" required minLength={8} placeholder="New password" />
                      <Button type="submit">Save password</Button>
                    </form>
                  ) : (
                    <Button className="secondary" type="button" onClick={() => setPasswordFor(row.id)}>
                      Set password
                    </Button>
                  )
                ) : null}
                {access.permissions.includes("staff.manage") && row.status === "active" ? (
                  <Button
                    className="secondary"
                    onClick={async () => {
                      try {
                        await apiSend("patch", `/staff/${row.id}`, { status: "disabled" });
                        toast.success("Staff disabled.");
                        await client.invalidateQueries({ queryKey: ["staff"] });
                      } catch (err) {
                        setError(apiMessage(err));
                      }
                    }}
                  >
                    Disable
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
