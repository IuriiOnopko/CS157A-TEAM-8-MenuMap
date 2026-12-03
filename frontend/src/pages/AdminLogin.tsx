import React, { useState } from "react";
import AuthLayout from "../components/auth/AuthLayout";
import FormField from "../components/auth/FormField";
import LoginTypeSwitch from "../components/auth/LoginTypeSwitch";
import { loginAdmin } from "../api/admin";
import { saveCurrentUser } from "../utils/currentUser";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Login for MenuMap administrators (AdminLoginServlet, /api/admin/login).
export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError("");
    const next: typeof errors = {};
    if (!EMAIL_RE.test(email.trim())) next.email = "Enter a valid email address.";
    if (!password) next.password = "Enter your password.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      await loginAdmin({ email: email.trim(), pass: password });
      saveCurrentUser({ email: email.trim(), role: "ADMINISTRATOR" }, false);
      window.location.href = `${process.env.PUBLIC_URL}/admin/dashboard`;
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Something went wrong.");
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Admin login"
      subtitle="For MenuMap administrators managing accounts and restaurants."
      footer={<>Admin accounts are set up by the MenuMap team.</>}
    >
      <LoginTypeSwitch active="admin" />

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
        <FormField
          label="Admin email"
          name="email"
          type="email"
          value={email}
          onChange={setEmail}
          placeholder="admin@menumap.com"
          autoComplete="email"
          error={errors.email}
        />
        <FormField
          label="Password"
          name="password"
          type="password"
          value={password}
          onChange={setPassword}
          placeholder="Your password"
          autoComplete="current-password"
          error={errors.password}
        />

        {serverError && (
          <p role="alert" className="text-[13px] text-center text-red-700 bg-red-50 border border-red-200 rounded-[10px] px-3 py-2.5">
            {serverError}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="h-11 rounded-[10px] bg-ink text-[#FBF6EC] text-[15px] font-semibold hover:bg-black active:scale-[0.99] transition disabled:opacity-60 disabled:cursor-wait"
        >
          {submitting ? "Logging in..." : "Log in to admin panel"}
        </button>
      </form>
    </AuthLayout>
  );
}
