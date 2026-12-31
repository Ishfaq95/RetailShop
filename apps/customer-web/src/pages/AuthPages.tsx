import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { apiMessage, apiSend, clearTokens, saveTokens } from "../api/client";
import { useToast } from "../toast";
import { Banner, Button, Field, Input } from "../ui";

function returnPath(from: unknown) {
  return typeof from === "string" && from.startsWith("/") && !from.startsWith("/login") ? from : "/";
}

async function startSession(
  client: ReturnType<typeof useQueryClient>,
  navigate: ReturnType<typeof useNavigate>,
  tokens: { accessToken: string; refreshToken: string },
  from: unknown,
) {
  saveTokens(tokens.accessToken, tokens.refreshToken);
  client.removeQueries({ queryKey: ["me"] });
  navigate(returnPath(from));
}

function normalizePhone(phone?: string) {
  const trimmed = phone?.trim() ?? "";
  if (!trimmed) return "";
  return `${trimmed.startsWith("+") ? "+" : ""}${trimmed.replace(/[^\d]/g, "")}`;
}

const contactSchema = {
  email: z.string().trim().email("Enter a valid email").optional().or(z.literal("")),
  phone: z
    .string()
    .trim()
    .optional()
    .refine((value) => !value || /^\+?[0-9]{10,15}$/.test(normalizePhone(value)), {
      message: "Phone must contain 10 to 15 digits",
    }),
  password: z.string().min(8, "Password must be at least 8 characters").max(128, "Password must be at most 128 characters"),
};

const loginSchema = z
  .object(contactSchema)
  .refine((value) => Boolean(value.email || value.phone), { message: "Email or phone is required", path: ["email"] });

const registerSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(120, "Name must be at most 120 characters"),
    ...contactSchema,
  })
  .refine((value) => Boolean(value.email || value.phone), { message: "Email or phone is required", path: ["email"] });

type LoginForm = z.infer<typeof loginSchema>;
type RegisterForm = z.infer<typeof registerSchema>;

function firstFormError(errors: { name?: { message?: string }; email?: { message?: string }; phone?: { message?: string }; password?: { message?: string } }) {
  return errors.name?.message ?? errors.email?.message ?? errors.phone?.message ?? errors.password?.message ?? "Please check the form and try again.";
}

function FieldError({ message }: { message?: string | undefined }) {
  return message ? <span className="field-error">{message}</span> : null;
}

export function LoginPage({ sessionExpired }: { sessionExpired: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(sessionExpired ? "Your session expired. Sign in again." : null);
  const form = useForm<LoginForm>({ resolver: zodResolver(loginSchema), defaultValues: { email: "", phone: "", password: "" } });

  return (
    <div className="auth-shell">
      <form
        className="card"
        noValidate
        onSubmit={form.handleSubmit(
          async (values) => {
            setError(null);
            try {
              const phone = normalizePhone(values.phone);
              const result = await apiSend<{ tokens: { accessToken: string; refreshToken: string } }>("post", "/auth/login", {
                ...(values.email ? { email: values.email } : {}),
                ...(phone ? { phone } : {}),
                password: values.password,
              });
              await startSession(client, navigate, result.tokens, (location.state as { from?: string } | null)?.from);
            } catch (err) {
              setError(apiMessage(err));
            }
          },
          (errors) => setError(firstFormError(errors)),
        )}
      >
        <h1>Customer sign in</h1>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Field label="Email">
          <Input type="email" {...form.register("email")} />
          <FieldError message={form.formState.errors.email?.message} />
        </Field>
        <Field label="Phone">
          <Input {...form.register("phone")} />
          <FieldError message={form.formState.errors.phone?.message} />
        </Field>
        <Field label="Password">
          <Input type="password" {...form.register("password")} />
          <FieldError message={form.formState.errors.password?.message} />
        </Field>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          Sign in
        </Button>
        <p className="muted">
          <Link to="/register" state={location.state}>Create an account</Link> · <Link to="/forgot">Forgot password</Link>
        </p>
        <p className="muted">
          <Link
            to="/"
            onClick={() => {
              clearTokens();
            }}
          >
            Browse shops
          </Link>
        </p>
      </form>
    </div>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: "", email: "", phone: "", password: "" },
  });

  return (
    <div className="auth-shell">
      <form
        className="card"
        noValidate
        onSubmit={form.handleSubmit(
          async (values) => {
            setError(null);
            try {
              const phone = normalizePhone(values.phone);
              const result = await apiSend<{ tokens: { accessToken: string; refreshToken: string } }>("post", "/auth/register", {
                name: values.name,
                ...(values.email ? { email: values.email } : {}),
                ...(phone ? { phone } : {}),
                password: values.password,
              });
              await startSession(client, navigate, result.tokens, (location.state as { from?: string } | null)?.from);
            } catch (err) {
              setError(apiMessage(err));
            }
          },
          (errors) => setError(firstFormError(errors)),
        )}
      >
        <h1>Create customer account</h1>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <p className="muted">Use an email or phone, and a password of at least 8 characters.</p>
        <Field label="Name">
          <Input {...form.register("name")} />
          <FieldError message={form.formState.errors.name?.message} />
        </Field>
        <Field label="Email">
          <Input type="email" {...form.register("email")} />
          <FieldError message={form.formState.errors.email?.message} />
        </Field>
        <Field label="Phone">
          <Input {...form.register("phone")} />
          <FieldError message={form.formState.errors.phone?.message} />
        </Field>
        <Field label="Password">
          <Input type="password" {...form.register("password")} />
          <FieldError message={form.formState.errors.password?.message} />
        </Field>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? "Creating account..." : "Register"}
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
        <p className="muted">
          <Link to="/login">Back to sign in</Link>
        </p>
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
        <Button type="submit">Update password</Button>
      </form>
    </div>
  );
}
