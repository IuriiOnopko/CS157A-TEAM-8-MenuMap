import React, { useCallback, useEffect, useState } from "react";
import { getCurrentUser } from "../utils/currentUser";
import { useSession } from "../session/SessionContext";
import { errorMessage } from "../api/http";
import {
  AdminUser,
  NewBusinessOwner,
  NewRestaurant,
  RestaurantOption,
  UserAction,
  changeUserStatus,
  createBusinessOwner,
  createRestaurant,
  getRestaurantOptions,
  getUsers,
} from "../api/admin";

// Admin panel shown after an admin login. Laid out like the business dashboard.
//   Create business   -> BuisnessOwnerCreateServlet (/api/business/register)
//   Manage users      -> StatusChangeServlet        (/api/admin/change)
//   Create restaurant -> CreateRestaurantServlet    (/api/admin/create/rest)

const BASE = process.env.PUBLIC_URL;

type Tab = "business" | "users" | "restaurant";

const TABS: { key: Tab; label: string; blurb: string; icon: React.ReactNode }[] = [
  {
    key: "business",
    label: "Create business",
    blurb: "Add a business owner account and assign it to a restaurant.",
    icon: <path d="M4 10 12 4l8 6v10H4V10Zm6 10v-6h4v6" />,
  },
  {
    key: "users",
    label: "Manage users",
    blurb: "Suspend or delete any MenuMap account.",
    icon: <path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-6 10v-1a6 6 0 0 1 12 0v1M17 11a3 3 0 1 0 0-6M21 21v-1a5 5 0 0 0-3-4.6" />,
  },
  {
    key: "restaurant",
    label: "Create restaurant",
    blurb: "Add a new restaurant to MenuMap.",
    icon: <path d="M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 1-3 3-3 6v4h3v8" />,
  },
];

const US_STATES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA",
  "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD",
  "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ",
  "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC",
  "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY",
];

const PRICE_LEVELS = ["1", "2", "3", "4", "5"];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const inputClass =
  "w-full h-11 rounded-[10px] bg-card px-3.5 text-[15px] text-ink placeholder:text-muted-2/70 border-[1.5px] border-border-strong outline-none transition-colors focus:border-sage focus:ring-4 focus:ring-sage/10";

const primaryButton =
  "h-11 px-5 rounded-[10px] bg-ink text-[#FBF6EC] text-[15px] font-semibold hover:bg-black active:scale-[0.99] transition disabled:opacity-60 disabled:cursor-wait";

export default function AdminDashboard() {
  const stored = getCurrentUser();
  const user = stored && stored.role === "ADMINISTRATOR" ? stored : null;
  const [tab, setTab] = useState<Tab>("business");
  const { signOut } = useSession();

  async function logOut() {
    await signOut().catch(() => {}); // still go to the login page if the server can't be reached
    window.location.href = `${BASE}/admin/login`;
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-cream font-body text-ink flex items-center justify-center px-6">
        <div className="max-w-md w-full text-center bg-card border border-border rounded-2xl px-6 py-10">
          <h1 className="font-display text-[28px] font-semibold tracking-tight">Admin login required</h1>
          <p className="mt-2 text-[15px] text-muted">Log in with your admin account to open the admin panel.</p>
          <a
            href={`${BASE}/admin/login`}
            className="mt-6 inline-flex h-11 px-6 items-center justify-center rounded-[10px] bg-ink text-[#FBF6EC] text-[15px] font-semibold hover:bg-black transition"
          >
            Go to admin login
          </a>
        </div>
      </div>
    );
  }

  const current = TABS.find((t) => t.key === tab)!;

  return (
    <div className="min-h-screen flex flex-col bg-cream font-body text-ink">
      {/* Top bar */}
      <header className="bg-ink text-[#FBF6EC]">
        <div className="px-5 md:px-8 py-3.5 flex items-center gap-3">
          <div className="flex items-baseline gap-3">
            <a href={`${BASE}/`} className="flex items-baseline gap-2.5">
              <span className="self-center w-8 h-8 rounded-[9px] bg-[#FBF6EC] flex items-center justify-center">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <path d="M12 2C7.6 2 4 5.6 4 10c0 6 8 12 8 12s8-6 8-12c0-4.4-3.6-8-8-8Z" stroke="#1B211A" strokeWidth="1.8" strokeLinejoin="round" />
                  <circle cx="12" cy="10" r="2.6" fill="#1B211A" />
                </svg>
              </span>
              <span className="font-display text-xl leading-8 font-semibold tracking-tight">MenuMap</span>
            </a>
            <span className="-translate-y-0.5 text-[11px] font-bold uppercase tracking-wider bg-[#FBF6EC]/15 rounded-full px-2.5 py-1">
              Admin
            </span>
          </div>
          <div className="ml-auto flex items-center gap-3 min-w-0">
            <span className="hidden sm:inline text-sm text-[#FBF6EC]/70 truncate max-w-[240px]">{user.email}</span>
            <button
              onClick={logOut}
              className="px-3.5 py-1.5 rounded-[9px] text-sm font-semibold border border-[#FBF6EC]/25 hover:bg-[#FBF6EC]/10 transition-colors"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 flex flex-col md:flex-row">
        {/* Sidebar (top tabs on mobile) */}
        <nav className="md:w-60 md:shrink-0 md:border-r border-b md:border-b-0 border-border bg-[#F4F0E6] px-3 py-3 md:py-6 flex md:flex-col gap-1 overflow-x-auto">
          {TABS.map((t) => {
            const on = t.key === tab;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                aria-current={on ? "page" : undefined}
                className={`flex items-center gap-2.5 shrink-0 rounded-[10px] px-3 py-2 text-[14px] font-semibold text-left transition-colors ${
                  on ? "bg-card text-ink shadow-sm" : "text-muted hover:text-ink hover:bg-card/60"
                }`}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  {t.icon}
                </svg>
                {t.label}
              </button>
            );
          })}
        </nav>

        {/* Main content */}
        <main className="flex-1 min-w-0 px-5 md:px-10 py-8 md:py-10 max-w-5xl">
          <h1 className="font-display text-[30px] font-semibold tracking-tight">{current.label}</h1>
          <p className="mt-1 text-[15px] text-muted">{current.blurb}</p>

          {tab === "business" && <CreateBusinessTab />}
          {tab === "users" && <ManageUsersTab />}
          {tab === "restaurant" && <CreateRestaurantTab />}
        </main>
      </div>
    </div>
  );
}

/* ---------------- Create business ---------------- */

const EMPTY_OWNER: NewBusinessOwner = { name: "", email: "", pass: "", phoneNum: "", restaurant_id: "" };

function CreateBusinessTab() {
  const [form, setForm] = useState<NewBusinessOwner>(EMPTY_OWNER);
  const [errors, setErrors] = useState<Partial<Record<keyof NewBusinessOwner, string>>>({});
  const [restaurants, setRestaurants] = useState<RestaurantOption[]>([]);
  const [restaurantsLoading, setRestaurantsLoading] = useState(true);
  const [restaurantsError, setRestaurantsError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    getRestaurantOptions()
      .then((list) => setRestaurants([...list].sort((a, b) => a.name.localeCompare(b.name))))
      .catch((err) => setRestaurantsError(errorMessage(err)))
      .finally(() => setRestaurantsLoading(false));
  }, []);

  const set = (key: keyof NewBusinessOwner) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
    setResult(null);
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!form.name.trim()) next.name = "Enter the owner's name.";
    if (!EMAIL_RE.test(form.email.trim())) next.email = "Enter a valid email address.";
    if (!form.pass) next.pass = "Enter a password.";
    if (!form.phoneNum.trim()) next.phoneNum = "Enter a phone number.";
    if (!form.restaurant_id) next.restaurant_id = "Pick a restaurant.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    setResult(null);
    const email = form.email.trim();
    try {
      await createBusinessOwner({
        ...form,
        name: form.name.trim(),
        email,
        phoneNum: form.phoneNum.trim(),
      });
      // the servlet can answer OK without saving anything, so check the user list for the new account
      const users = await getUsers().catch(() => null);
      if (users && !users.some((u) => u.email?.toLowerCase() === email.toLowerCase())) {
        setResult({ ok: false, message: "The server didn't save the account. Check the backend logs." });
      } else {
        const restName = restaurants.find((r) => String(r.restaurant_id) === form.restaurant_id)?.name;
        setResult({ ok: true, message: `Business account created for ${email}${restName ? ` at ${restName}` : ""}.` });
        setForm(EMPTY_OWNER);
      }
    } catch (err) {
      setResult({ ok: false, message: errorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SectionCard title="New business owner">
      <form onSubmit={handleSubmit} noValidate className="grid gap-5 sm:grid-cols-2">
        <TextInput label="Owner name" name="name" value={form.name} onChange={set("name")} placeholder="Jordan Lee" error={errors.name} />
        <TextInput label="Email" name="email" type="email" value={form.email} onChange={set("email")} placeholder="owner@restaurant.com" error={errors.email} />
        <TextInput label="Password" name="pass" type="password" value={form.pass} onChange={set("pass")} placeholder="Temporary password" error={errors.pass} autoComplete="new-password" />
        <TextInput label="Phone number" name="phoneNum" type="tel" value={form.phoneNum} onChange={set("phoneNum")} placeholder="408-555-0123" error={errors.phoneNum} />

        <div className="sm:col-span-2">
          <SelectInput
            label="Restaurant"
            name="restaurant_id"
            value={form.restaurant_id}
            onChange={set("restaurant_id")}
            error={errors.restaurant_id || restaurantsError}
            placeholder={restaurantsLoading ? "Loading restaurants..." : restaurants.length ? "Select a restaurant" : "No restaurants found"}
            options={restaurants.map((r) => ({ value: String(r.restaurant_id), label: r.name }))}
          />
        </div>

        <FormFooter result={result}>
          <button type="submit" disabled={submitting} className={primaryButton}>
            {submitting ? "Creating..." : "Create business account"}
          </button>
        </FormFooter>
      </form>
    </SectionCard>
  );
}

/* ---------------- Manage users ---------------- */

function ManageUsersTab() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState<{ id: number; action: UserAction } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});

  const load = useCallback(async (): Promise<AdminUser[] | null> => {
    try {
      const list = await getUsers();
      setUsers([...list].sort((a, b) => a.user_id - b.user_id));
      setLoadError("");
      return list;
    } catch (err) {
      setLoadError(errorMessage(err));
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function act(u: AdminUser, action: UserAction) {
    setBusy({ id: u.user_id, action });
    setRowErrors(({ [u.user_id]: _, ...rest }) => rest);
    try {
      await changeUserStatus(u.user_id, action);
      // the servlet answers OK even when nothing changed, so confirm against a fresh list
      const fresh = await load();
      const after = fresh?.find((x) => x.user_id === u.user_id);
      const worked =
        action === "delete" ? !after : action === "activate" ? !!after && after.account_status !== "SUSPENDED" : after?.account_status === "SUSPENDED";
      if (fresh && !worked) {
        setRowErrors((e) => ({ ...e, [u.user_id]: `The user wasn't ${action === "delete" ? "deleted" : action === "activate" ? "reactivated" : "suspended"}. Check the backend logs.` }));
      }
      setConfirmDeleteId(null);
    } catch (err) {
      setRowErrors((e) => ({ ...e, [u.user_id]: errorMessage(err) }));
    } finally {
      setBusy(null);
    }
  }

  return (
    <SectionCard title={loading ? "Users" : `Users (${users.length})`}>
      {loading ? (
        <p className="text-sm text-muted">Loading users...</p>
      ) : loadError ? (
        <p className="text-sm text-red-600">{loadError}</p>
      ) : users.length === 0 ? (
        <EmptyState title="No users found" body="Accounts will show up here once customers and owners sign up." />
      ) : (
        <div className="divide-y divide-border">
          {users.map((u) => {
            const suspended = u.account_status === "SUSPENDED";
            const rowBusy = busy?.id === u.user_id;
            const confirming = confirmDeleteId === u.user_id;
            return (
              <div key={u.user_id} className="py-3.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-semibold text-[15px] truncate">{u.name || "(no name)"}</p>
                    <p className="text-sm text-muted truncate">
                      {u.email}
                      {u.phone_number ? ` · ${u.phone_number}` : ""}
                    </p>
                  </div>
                  <span className="text-sm text-muted w-32">{formatType(u.account_type)}</span>
                  <span
                    className={`text-[12px] font-semibold rounded-full px-2.5 py-0.5 ${
                      suspended ? "bg-amber-50 text-amber-800 border border-amber-200" : "bg-[#E6F0E9] text-sage-dark border border-[#CFE1D5]"
                    }`}
                  >
                    {suspended ? "Suspended" : formatStatus(u.account_status)}
                  </span>
                  <div className="ml-auto flex gap-2">
                    {confirming ? (
                      <>
                        <button
                          onClick={() => act(u, "delete")}
                          disabled={rowBusy}
                          className="px-3 py-1.5 rounded-[9px] text-[13px] font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-60"
                        >
                          {rowBusy ? "Deleting..." : "Confirm delete"}
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          disabled={rowBusy}
                          className="px-3 py-1.5 rounded-[9px] text-[13px] font-semibold border border-border-strong hover:bg-cream"
                        >
                          Keep
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => act(u, "suspend")}
                          disabled={rowBusy || suspended}
                          className="px-3 py-1.5 rounded-[9px] text-[13px] font-semibold border border-amber-300 text-amber-800 hover:bg-amber-50 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {rowBusy && busy?.action === "suspend" ? "Suspending..." : suspended ? "Suspended" : "Suspend"}
                        </button>
                        <button
                          onClick={() => act(u, "activate")}
                          disabled={rowBusy || !suspended}
                          className="px-3 py-1.5 rounded-[9px] text-[13px] font-semibold border border-[#CFE1D5] text-sage-dark hover:bg-[#E6F0E9] disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {rowBusy && busy?.action === "activate" ? "Reactivating..." : "Reactivate"}
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(u.user_id)}
                          disabled={rowBusy}
                          className="px-3 py-1.5 rounded-[9px] text-[13px] font-semibold border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {rowErrors[u.user_id] && <p className="mt-2 text-[13px] text-red-600">{rowErrors[u.user_id]}</p>}
              </div>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}

function formatType(type: string) {
  if (type === "BUSINESS_OWNER") return "Business owner";
  if (type === "ADMINISTRATOR") return "Administrator";
  if (type === "CUSTOMER") return "Customer";
  return type;
}

function formatStatus(status: string) {
  return status ? status.charAt(0) + status.slice(1).toLowerCase() : "Unknown";
}

/* ---------------- Create restaurant ---------------- */

const EMPTY_RESTAURANT: NewRestaurant = {
  name: "",
  description: "",
  phone: "",
  street_address: "",
  city: "",
  state: "",
  postal_code: "",
  price_level: "",
};

function CreateRestaurantTab() {
  const [form, setForm] = useState<NewRestaurant>(EMPTY_RESTAURANT);
  const [errors, setErrors] = useState<Partial<Record<keyof NewRestaurant, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const set = (key: keyof NewRestaurant) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
    setResult(null);
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!form.name.trim()) next.name = "Enter the restaurant name.";
    if (!form.phone.trim()) next.phone = "Enter a phone number.";
    if (!form.street_address.trim()) next.street_address = "Enter the street address.";
    if (!form.city.trim()) next.city = "Enter the city.";
    if (!form.state) next.state = "Pick a state.";
    if (!form.postal_code.trim()) next.postal_code = "Enter the postal code.";
    if (!form.price_level) next.price_level = "Pick a price level.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    const trimmed: NewRestaurant = {
      ...form,
      name: form.name.trim(),
      description: form.description.trim(),
      phone: form.phone.trim(),
      street_address: form.street_address.trim(),
      city: form.city.trim(),
      postal_code: form.postal_code.trim(),
    };

    setSubmitting(true);
    setResult(null);
    try {
      const before = await getRestaurantOptions().catch(() => null);
      await createRestaurant(trimmed);
      // the servlet answers OK even when the insert fails, so check the restaurant list for the new one
      const after = await getRestaurantOptions().catch(() => null);
      const added = before && after ? after.length > before.length : true;
      if (!added) {
        setResult({ ok: false, message: "The server didn't save the restaurant. Check the backend logs." });
      } else {
        setResult({ ok: true, message: `${trimmed.name} was added.` });
        setForm(EMPTY_RESTAURANT);
      }
    } catch (err) {
      setResult({ ok: false, message: errorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SectionCard title="New restaurant">
      <form onSubmit={handleSubmit} noValidate className="grid gap-5 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <TextInput label="Name" name="name" value={form.name} onChange={set("name")} placeholder="Pho Saigon Noodle House" error={errors.name} />
        </div>
        <TextInput label="Phone" name="phone" type="tel" value={form.phone} onChange={set("phone")} placeholder="408-555-0123" error={errors.phone} />
        <div className="sm:col-span-3">
          <TextInput
            label="Description"
            name="description"
            value={form.description}
            onChange={set("description")}
            placeholder="Vietnamese noodle soups and banh mi"
            optional
          />
        </div>
        <div className="sm:col-span-3">
          <TextInput label="Street address" name="street_address" value={form.street_address} onChange={set("street_address")} placeholder="123 E Santa Clara St" error={errors.street_address} />
        </div>
        <TextInput label="City" name="city" value={form.city} onChange={set("city")} placeholder="San Jose" error={errors.city} />
        <SelectInput
          label="State"
          name="state"
          value={form.state}
          onChange={set("state")}
          error={errors.state}
          placeholder="Select a state"
          options={US_STATES.map((s) => ({ value: s, label: s }))}
        />
        <TextInput label="Postal code" name="postal_code" value={form.postal_code} onChange={set("postal_code")} placeholder="95112" error={errors.postal_code} />
        <SelectInput
          label="Price level"
          name="price_level"
          value={form.price_level}
          onChange={set("price_level")}
          error={errors.price_level}
          placeholder="Select 1 to 5"
          options={PRICE_LEVELS.map((p) => ({ value: p, label: p }))}
        />

        <FormFooter result={result} wide>
          <button type="submit" disabled={submitting} className={primaryButton}>
            {submitting ? "Creating..." : "Create restaurant"}
          </button>
        </FormFooter>
      </form>
    </SectionCard>
  );
}

/* ---------------- Shared pieces ---------------- */

function TextInput({
  label,
  name,
  value,
  onChange,
  type = "text",
  placeholder,
  error,
  optional = false,
  autoComplete = "off",
}: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  error?: string;
  optional?: boolean;
  autoComplete?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="text-[13.5px] font-semibold">
        {label}
        {optional && <span className="ml-1 font-normal text-muted-2">(optional)</span>}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        value={value}
        placeholder={placeholder}
        autoComplete={autoComplete}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={!!error}
        className={`${inputClass} ${error ? "!border-red-400" : ""}`}
      />
      {error && <p className="text-[12.5px] text-red-600">{error}</p>}
    </div>
  );
}

function SelectInput({
  label,
  name,
  value,
  onChange,
  options,
  placeholder,
  error,
}: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder: string;
  error?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="text-[13.5px] font-semibold">
        {label}
      </label>
      <select
        id={name}
        name={name}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={!!error}
        className={`${inputClass} ${value ? "" : "text-muted-2"} ${error ? "!border-red-400" : ""}`}
      >
        <option value="" disabled>
          {placeholder}
        </option>
        {options.map((o) => (
          <option key={o.value} value={o.value} className="text-ink">
            {o.label}
          </option>
        ))}
      </select>
      {error && <p className="text-[12.5px] text-red-600">{error}</p>}
    </div>
  );
}

function FormFooter({
  result,
  wide = false,
  children,
}: {
  result: { ok: boolean; message: string } | null;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`${wide ? "sm:col-span-3" : "sm:col-span-2"} flex flex-wrap items-center justify-end gap-3`}>
      {result && (
        <p
          role={result.ok ? "status" : "alert"}
          className={`mr-auto text-[13px] rounded-[10px] px-3 py-2 border ${
            result.ok ? "text-sage-dark bg-[#E6F0E9] border-[#CFE1D5]" : "text-red-700 bg-red-50 border-red-200"
          }`}
        >
          {result.message}
        </p>
      )}
      {children}
    </div>
  );
}

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 bg-card border border-border rounded-2xl">
      <h2 className="px-5 pt-4 pb-3 border-b border-border text-[14px] font-semibold">{title}</h2>
      <div className="p-5">{children}</div>
    </section>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="text-center py-8">
      <p className="font-semibold text-[15px]">{title}</p>
      <p className="mt-1 text-sm text-muted max-w-sm mx-auto">{body}</p>
    </div>
  );
}
