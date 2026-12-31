import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { apiMessage, apiSend, saveTokens } from "../api/client";
import { useToast } from "../components/toast";
import { Banner, Button, Field, Input } from "../components/ui";

async function startSession(
  client: ReturnType<typeof useQueryClient>,
  navigate: ReturnType<typeof useNavigate>,
  tokens: { accessToken: string; refreshToken: string },
) {
  saveTokens(tokens.accessToken, tokens.refreshToken);
  client.removeQueries({ queryKey: ["me"] });
  navigate("/");
}

const identitySchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    email: z.string().trim().email().optional().or(z.literal("")),
    phone: z.string().trim().optional(),
    password: z.string().min(8).max(128),
  })
  .refine((value) => Boolean(value.email || value.phone), { message: "Email or phone is required", path: ["email"] });

type IdentityForm = z.infer<typeof identitySchema>;

export function LoginPage({ sessionExpired }: { sessionExpired: boolean }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(sessionExpired ? "Your session expired. Sign in again." : null);
  const form = useForm<IdentityForm>({ resolver: zodResolver(identitySchema), defaultValues: { email: "", phone: "", password: "" } });

  return (
    <div className="auth-shell">
      <form
        className="card"
        onSubmit={form.handleSubmit(async (values) => {
          setError(null);
          try {
            const result = await apiSend<{ tokens: { accessToken: string; refreshToken: string } }>("post", "/auth/login", {
              ...(values.email ? { email: values.email } : {}),
              ...(values.phone ? { phone: values.phone } : {}),
              password: values.password,
            });
            await startSession(client, navigate, result.tokens);
          } catch (err) {
            setError(apiMessage(err));
          }
        })}
      >
        <h1>Sign in</h1>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Field label="Email">
          <Input type="email" {...form.register("email")} />
        </Field>
        <Field label="Phone">
          <Input {...form.register("phone")} />
        </Field>
        <Field label="Password">
          <Input type="password" {...form.register("password")} />
        </Field>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          Sign in
        </Button>
        <p className="muted">
          <Link to="/register">Create an account</Link> · <Link to="/forgot">Forgot password</Link> ·{" "}
          <Link to="/invite">Accept invite</Link>
        </p>
      </form>
    </div>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<IdentityForm>({
    resolver: zodResolver(identitySchema),
    defaultValues: { name: "", email: "", phone: "", password: "" },
  });

  return (
    <div className="auth-shell">
      <form
        className="card"
        onSubmit={form.handleSubmit(async (values) => {
          setError(null);
          try {
            const result = await apiSend<{ tokens: { accessToken: string; refreshToken: string } }>("post", "/auth/register", {
              name: values.name,
              ...(values.email ? { email: values.email } : {}),
              ...(values.phone ? { phone: values.phone } : {}),
              password: values.password,
            });
            await startSession(client, navigate, result.tokens);
          } catch (err) {
            setError(apiMessage(err));
          }
        })}
      >
        <h1>Create account</h1>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Field label="Name">
          <Input {...form.register("name")} />
        </Field>
        <Field label="Email">
          <Input type="email" {...form.register("email")} />
        </Field>
        <Field label="Phone">
          <Input {...form.register("phone")} />
        </Field>
        <Field label="Password">
          <Input type="password" {...form.register("password")} />
        </Field>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          Register
        </Button>
        <p className="muted">
          <Link to="/login">Already have an account</Link>
        </p>
      </form>
    </div>
  );
}

export function ForgotPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<{ email: string; phone: string }>({ defaultValues: { email: "", phone: "" } });

  return (
    <div className="auth-shell">
      <form
        className="card"
        onSubmit={form.handleSubmit(async (values) => {
          setError(null);
          try {
            await apiSend("post", "/auth/password/forgot", {
              ...(values.email ? { email: values.email } : {}),
              ...(values.phone ? { phone: values.phone } : {}),
            });
            const email = values.email.trim();
            navigate(email ? `/reset?email=${encodeURIComponent(email)}&sent=1` : "/reset?sent=1");
          } catch (err) {
            setError(apiMessage(err));
          }
        })}
      >
        <h1>Forgot password</h1>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Field label="Email">
          <Input type="email" {...form.register("email")} />
        </Field>
        <Field label="Phone">
          <Input {...form.register("phone")} />
        </Field>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? "Sending OTP..." : "Send OTP"}
        </Button>
      </form>
    </div>
  );
}

export function ResetPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<{ email: string; otp: string; password: string }>({
    defaultValues: { email: params.get("email") ?? "", otp: "", password: "" },
  });

  return (
    <div className="auth-shell">
      <form
        className="card"
        onSubmit={form.handleSubmit(async (values) => {
          setError(null);
          try {
            await apiSend("post", "/auth/password/reset", values);
            toast.success("Password updated.");
            navigate("/login");
          } catch (err) {
            setError(apiMessage(err));
          }
        })}
      >
        <h1>Enter OTP</h1>
        {params.get("sent") === "1" ? <Banner tone="info">If the account exists, an OTP was sent to Gmail.</Banner> : null}
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Field label="Email">
          <Input type="email" {...form.register("email")} />
        </Field>
        <Field label="OTP from Gmail">
          <Input inputMode="numeric" autoComplete="one-time-code" {...form.register("otp")} />
        </Field>
        <Field label="New password">
          <Input type="password" {...form.register("password")} />
        </Field>
        <Button type="submit">Reset password</Button>
      </form>
    </div>
  );
}

export function InvitePage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<{ token: string; password: string }>({ defaultValues: { token: "", password: "" } });

  return (
    <div className="auth-shell">
      <form
        className="card"
        onSubmit={form.handleSubmit(async (values) => {
          setError(null);
          try {
            await apiSend("post", "/staff/accept", {
              token: values.token,
              ...(values.password ? { password: values.password } : {}),
            });
            toast.success("Invite accepted.");
            navigate("/login");
          } catch (err) {
            setError(apiMessage(err));
          }
        })}
      >
        <h1>Accept staff invite</h1>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Field label="Invite token">
          <Input {...form.register("token")} />
        </Field>
        <Field label="Password if this is a new account">
          <Input type="password" {...form.register("password")} />
        </Field>
        <Button type="submit">Accept invite</Button>
      </form>
    </div>
  );
}

export function OnboardPage({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<{ name: string; slug: string; branchName: string }>({
    defaultValues: { name: "", slug: "", branchName: "Main" },
  });

  return (
    <div className="onboard-shell">
      <form
        className="card"
        onSubmit={form.handleSubmit(async (values) => {
          setError(null);
          try {
            await apiSend("post", "/businesses", {
              name: values.name,
              ...(values.slug ? { slug: values.slug } : {}),
              ...(values.branchName ? { branchName: values.branchName } : {}),
            });
            toast.success("Business created.");
            onDone();
          } catch (err) {
            setError(apiMessage(err));
          }
        })}
      >
        <h1>Create your shop</h1>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Field label="Shop name">
          <Input {...form.register("name", { required: true })} />
        </Field>
        <Field label="Slug (optional)">
          <Input {...form.register("slug")} />
        </Field>
        <Field label="First branch">
          <Input {...form.register("branchName")} />
        </Field>
        <Button type="submit">Create shop</Button>
      </form>
    </div>
  );
}
