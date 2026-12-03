import React, { useCallback, useEffect, useState } from "react";
import {
  BlockedCustomer,
  blockCustomer,
  getBlockedCustomers,
  OwnedRestaurant,
  setAcceptingOrders,
  unblockCustomer,
} from "../../api/business";
import { errorMessage } from "../../api/http";
import { formatDateTime } from "../../lib/format";
import { EmptyState, Field, FormMessage, inputClass, SectionCard, secondaryButton, textareaClass } from "./DashboardUi";

/**
 * The Restrictions tab: pausing all new orders (BusinessRestaurantServlet) and
 * blocking single customers from ordering (RestaurantRestrictionServlet).
 */
export default function RestrictionsTab({
  restaurant,
  onRestaurantChanged,
}: {
  restaurant: OwnedRestaurant;
  onRestaurantChanged: () => Promise<void>;
}) {
  return (
    <>
      <p className="mt-1 text-[15px] text-muted">Pause ordering or block specific customers.</p>
      <OrderingSwitch restaurant={restaurant} onChanged={onRestaurantChanged} />
      <BlockedCustomers restaurantId={restaurant.id} />
    </>
  );
}

function OrderingSwitch({ restaurant, onChanged }: { restaurant: OwnedRestaurant; onChanged: () => Promise<void> }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const on = restaurant.isOpen;

  async function toggle() {
    setSaving(true);
    setError("");
    try {
      await setAcceptingOrders(restaurant.id, !on);
      await onChanged(); // the switch shows what the server saved
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionCard title="Ordering">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p id="accept-orders" className="font-semibold text-[15px]">
            Accept new orders
          </p>
          <p className="text-sm text-muted">
            {on
              ? "Customers can order right now. Turn this off to temporarily stop all customer orders."
              : "Ordering is paused. Customers can still see your menu, but can't order until you turn this back on."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="accept-orders"
          onClick={toggle}
          disabled={saving}
          className={`w-11 h-6 rounded-full relative shrink-0 transition-colors disabled:opacity-60 ${
            on ? "bg-sage" : "bg-[#CFC8B8]"
          }`}
        >
          <span
            className={`absolute left-0.5 top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
              on ? "translate-x-5" : ""
            }`}
          />
        </button>
      </div>
      {error && (
        <div className="mt-3">
          <FormMessage error={error} />
        </div>
      )}
    </SectionCard>
  );
}

function BlockedCustomers({ restaurantId }: { restaurantId: number }) {
  const [blocked, setBlocked] = useState<BlockedCustomer[] | null>(null);
  const [error, setError] = useState("");
  const [unblockingId, setUnblockingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setBlocked(await getBlockedCustomers(restaurantId));
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [restaurantId]);

  useEffect(() => {
    load();
  }, [load]);

  async function unblock(customer: BlockedCustomer) {
    setUnblockingId(customer.customerId);
    setError("");
    try {
      await unblockCustomer(restaurantId, customer.customerId);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUnblockingId(null);
    }
  }

  return (
    <>
      <SectionCard title="Blocked customers">
        {error && (
          <div className="mb-3">
            <FormMessage error={error} />
          </div>
        )}
        {!blocked && !error && <p className="text-sm text-muted">Loading blocked customers…</p>}

        {blocked && blocked.length === 0 && (
          <EmptyState
            title="No blocked customers"
            body="Customers you block won't be able to order from your restaurant."
          />
        )}

        {blocked && blocked.length > 0 && (
          <ul className="space-y-3">
            {blocked.map((customer) => (
              <li
                key={customer.customerId}
                className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3 last:border-b-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[15px] break-all">{customer.email}</p>
                  <p className="text-sm text-muted">
                    Customer #{customer.customerId} ·{" "}
                    {customer.endsAt
                      ? `Blocked until ${formatDateTime(customer.endsAt)}`
                      : "Blocked until you unblock them"}
                  </p>
                  <p className="mt-1 text-sm">{customer.reason}</p>
                </div>
                <button
                  type="button"
                  onClick={() => unblock(customer)}
                  disabled={unblockingId !== null}
                  className={secondaryButton}
                >
                  {unblockingId === customer.customerId ? "Unblocking…" : "Unblock"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="Block a customer">
        <BlockForm restaurantId={restaurantId} onBlocked={load} />
      </SectionCard>
    </>
  );
}

// the datetime-local input gives "YYYY-MM-DDTHH:MM"; the server wants the seconds too
function withSeconds(local: string): string {
  return local.length === 16 ? `${local}:00` : local;
}

// now in the datetime-local input's format, so past times can't be picked
function localNow(): string {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
}

function BlockForm({ restaurantId, onBlocked }: { restaurantId: number; onBlocked: () => Promise<void> }) {
  const [customerId, setCustomerId] = useState("");
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccess("");

    const id = Number(customerId);

    if (!Number.isInteger(id) || id <= 0) {
      setError("Enter the customer's ID number.");
      return;
    }
    if (!reason.trim()) {
      setError("Add a reason. The customer sees it on your restaurant page.");
      return;
    }
    if (until && new Date(until).getTime() <= Date.now()) {
      setError("Pick an end time in the future, or leave it empty.");
      return;
    }

    setSaving(true);
    try {
      await blockCustomer(restaurantId, id, reason.trim(), until ? withSeconds(until) : null);
      setCustomerId("");
      setReason("");
      setUntil("");
      setSuccess(`Customer #${id} is blocked.`);
      await onBlocked();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <Field label="Customer ID" htmlFor="block-customer-id" hint="The ID number of the customer's MenuMap account.">
        <input
          id="block-customer-id"
          type="number"
          min={1}
          step={1}
          inputMode="numeric"
          value={customerId}
          onChange={(e) => setCustomerId(e.target.value)}
          className={inputClass}
        />
      </Field>
      <Field label="Blocked until (optional)" htmlFor="block-until" hint="Leave empty to block them until you unblock them.">
        <input
          id="block-until"
          type="datetime-local"
          min={localNow()}
          value={until}
          onChange={(e) => setUntil(e.target.value)}
          className={inputClass}
        />
      </Field>
      <Field label="Reason" htmlFor="block-reason" hint="The customer sees this on your restaurant page." wide>
        <textarea
          id="block-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          placeholder="e.g. Repeated unclaimed pickup orders"
          className={textareaClass}
        />
      </Field>
      <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          className="h-10 px-4 rounded-[10px] bg-red-600 text-white text-sm font-semibold hover:bg-red-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {saving ? "Blocking…" : "Block customer"}
        </button>
        <FormMessage error={error} success={success} />
      </div>
    </form>
  );
}
