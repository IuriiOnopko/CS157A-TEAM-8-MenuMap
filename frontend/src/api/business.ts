import { apiFetch } from "./http";
import type { DietaryClassification, OpeningHours } from "./restaurants";

/**
 * POST /menumap/api/business/login  (BusinessLoginServlet)
 *
 * Sent as form fields: email, pass
 * Expected reply: 2xx {"ok": true} on success, 401 {"error": "..."} for a wrong
 * email/password or a non-owner account, or 500 {"error": "..."} if something broke.
 * A suspended account isn't turned away yet (the servlet doesn't check account_status).
 */
export type BusinessLoginInput = {
  email: string;
  pass: string;
};

/** Throws an Error with a user-facing message if the login failed. */
export async function loginBusinessOwner(input: BusinessLoginInput): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${process.env.PUBLIC_URL}/api/business/login`, {
      method: "POST",
      body: new URLSearchParams(input),
    });
  } catch {
    throw new Error("Can't reach the server. Make sure Tomcat is running.");
  }

  if (!res.ok) {
    let message =
      res.status === 401
        ? "Incorrect email or password."
        : res.status === 404
        ? "Business login isn't available on the server yet."
        : "Could not log you in. Please try again.";
    try {
      const body: { error?: string } = await res.json();
      if (body.error) message = body.error;
    } catch {
      // reply wasn't JSON; keep the default message
    }
    throw new Error(message);
  }
}

/*
 * The business dashboard. Every call below needs the owner's session cookie, and the
 * server checks that the owner runs the restaurant (403 otherwise).
 */

// ---- The owner's restaurants (BusinessRestaurantServlet) ----

export type OwnedRestaurant = {
  id: number;
  name: string;
  description: string | null;
  phone: string | null;
  streetAddress: string;
  city: string;
  state: string;
  postalCode: string;
  /** false while ordering is paused; customers can still see the menu */
  isOpen: boolean;
  /** only the days that have been set; others show as "Not listed" to customers */
  hours: OpeningHours[];
};

export type RestaurantDetailsChange = {
  name: string;
  description: string;
  phone: string;
  /** the whole week: each day in it is saved, and a day left out is cleared ("Not listed") */
  hours: OpeningHours[];
};

/** GET /api/business/restaurants */
export function getMyRestaurants(): Promise<OwnedRestaurant[]> {
  return apiFetch<OwnedRestaurant[]>("/business/restaurants");
}

/** PUT /api/business/restaurants — the details and hours customers see. */
export function saveRestaurantDetails(restaurantId: number, change: RestaurantDetailsChange): Promise<void> {
  return apiFetch<void>("/business/restaurants", {
    method: "PUT",
    body: JSON.stringify({ restaurantId, ...change }),
  });
}

/** POST /api/business/restaurants — pauses (false) or resumes (true) new orders. */
export function setAcceptingOrders(restaurantId: number, isOpen: boolean): Promise<void> {
  return apiFetch<void>("/business/restaurants", {
    method: "POST",
    body: JSON.stringify({ restaurantId, isOpen }),
  });
}

// ---- Menu (MenuManagementServlet) ----

export type OwnerMenuItem = {
  id: number;
  name: string;
  description: string | null;
  price: number;
  available: boolean;
};

export type OwnerMenuCategory = {
  id: number;
  name: string;
  description: string | null;
  displayOrder: number;
  items: OwnerMenuItem[];
};

export type NewMenuCategory = { name: string; description: string | null; displayOrder: number };

export type NewMenuItem = {
  categoryId: number;
  name: string;
  description: string | null;
  price: number;
  available: boolean;
};

/** GET /api/business/menu — active categories in display order, each with all of its items. */
export function getOwnerMenu(restaurantId: number): Promise<OwnerMenuCategory[]> {
  return apiFetch<OwnerMenuCategory[]>(`/business/menu?restaurantId=${restaurantId}`);
}

export function addMenuCategory(restaurantId: number, category: NewMenuCategory): Promise<void> {
  return apiFetch<void>("/business/menu", {
    method: "POST",
    body: JSON.stringify({ restaurantId, type: "category", ...category }),
  });
}

export function addMenuItem(restaurantId: number, item: NewMenuItem): Promise<void> {
  return apiFetch<void>("/business/menu", {
    method: "POST",
    body: JSON.stringify({ restaurantId, type: "item", ...item }),
  });
}

// ---- Dietary labels on menu items (DietaryManagementServlet) ----

export type DietaryLabel = {
  categoryId: number;
  itemId: number;
  itemName: string;
  classificationId: number;
  classificationName: string;
};

export type DietaryLabels = {
  /** every label there is */
  classifications: DietaryClassification[];
  /** the labels this restaurant's items have */
  assignments: DietaryLabel[];
};

type LabelTarget = { categoryId: number; itemId: number; classificationId: number };

/** GET /api/business/dietary */
export function getDietaryLabels(restaurantId: number): Promise<DietaryLabels> {
  return apiFetch<DietaryLabels>(`/business/dietary?restaurantId=${restaurantId}`);
}

export function addDietaryLabel(restaurantId: number, label: LabelTarget): Promise<void> {
  return apiFetch<void>("/business/dietary", {
    method: "POST",
    body: JSON.stringify({ restaurantId, ...label }),
  });
}

export function removeDietaryLabel(restaurantId: number, label: LabelTarget): Promise<void> {
  const qs = new URLSearchParams({
    restaurantId: String(restaurantId),
    categoryId: String(label.categoryId),
    itemId: String(label.itemId),
    classificationId: String(label.classificationId),
  });
  return apiFetch<void>(`/business/dietary?${qs}`, { method: "DELETE" });
}

// ---- Blocked customers (RestaurantRestrictionServlet) ----

export type BlockedCustomer = {
  customerId: number;
  email: string;
  reason: string;
  /** ISO-8601 instant */
  startsAt: string;
  /** ISO-8601 instant, or null when it lasts until the owner unblocks them */
  endsAt: string | null;
};

/** GET /api/business/restrictions — customers blocked right now. */
export function getBlockedCustomers(restaurantId: number): Promise<BlockedCustomer[]> {
  return apiFetch<BlockedCustomer[]>(`/business/restrictions?restaurantId=${restaurantId}`);
}

/**
 * POST /api/business/restrictions — blocks a customer (or updates their block).
 * endsAt is local time as "YYYY-MM-DDTHH:MM:SS", or null for no end date. 404 if no customer has that ID.
 */
export function blockCustomer(
  restaurantId: number,
  customerId: number,
  reason: string,
  endsAt: string | null
): Promise<void> {
  return apiFetch<void>("/business/restrictions", {
    method: "POST",
    body: JSON.stringify({ restaurantId, customerId, reason, endsAt }),
  });
}

export function unblockCustomer(restaurantId: number, customerId: number): Promise<void> {
  return apiFetch<void>(`/business/restrictions?restaurantId=${restaurantId}&customerId=${customerId}`, {
    method: "DELETE",
  });
}
