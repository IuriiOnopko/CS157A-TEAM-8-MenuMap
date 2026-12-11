import { apiFetch } from "./http";

/**
 * Calls for the admin panel.
 *
 * POST /api/admin/login         AdminLoginServlet          form: email, pass
 * GET  /api/business/register   BuisnessOwnerCreateServlet  list of restaurants (id + name)
 * POST /api/business/register   BuisnessOwnerCreateServlet  form: email, pass, phoneNum, name, restaurant_id
 * GET  /api/admin/change        StatusChangeServlet         list of every user
 * POST /api/admin/change        StatusChangeServlet         form: action ("suspend" | "delete" | "activate"), user_id
 * POST /api/admin/create/rest   CreateRestaurantServlet     form: name, description, phone, street_address,
 *                                                           city, state, postal_code, price_level
 */

export type RestaurantOption = { restaurant_id: number; name: string };

export type AdminUser = {
  user_id: number;
  name: string;
  account_status: string;
  account_type: string;
  email: string;
  phone_number: string;
};

export type UserAction = "suspend" | "delete" | "activate";

export type NewBusinessOwner = {
  name: string;
  email: string;
  pass: string;
  phoneNum: string;
  restaurant_id: string;
};

export type NewRestaurant = {
  name: string;
  description: string;
  phone: string;
  street_address: string;
  city: string;
  state: string;
  postal_code: string;
  price_level: string;
};

/** Throws an Error with a user-facing message if the login failed. */
export async function loginAdmin(input: { email: string; pass: string }): Promise<void> {
  try {
    await apiFetch<unknown>("/admin/login", { method: "POST", body: new URLSearchParams(input) });
  } catch (err) {
    const status = (err as { status?: number }).status;
    if (status === 401) throw new Error("Incorrect email or password.");
    throw err;
  }
}

// The list servlets answer with an empty body if their query fails, so treat "nothing" as an empty list.
export async function getRestaurantOptions(): Promise<RestaurantOption[]> {
  return (await apiFetch<RestaurantOption[] | null>("/business/register")) ?? [];
}

export async function getUsers(): Promise<AdminUser[]> {
  return (await apiFetch<AdminUser[] | null>("/admin/change")) ?? [];
}

export async function createBusinessOwner(input: NewBusinessOwner): Promise<void> {
  await apiFetch<unknown>("/business/register", { method: "POST", body: new URLSearchParams(input) });
}

export async function changeUserStatus(userId: number, action: UserAction): Promise<void> {
  await apiFetch<unknown>("/admin/change", {
    method: "POST",
    body: new URLSearchParams({ action, user_id: String(userId) }),
  });
}

export async function createRestaurant(input: NewRestaurant): Promise<void> {
  await apiFetch<unknown>("/admin/create/rest", { method: "POST", body: new URLSearchParams(input) });
}
