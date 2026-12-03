import React, { useState } from "react";
import { OwnedRestaurant, saveRestaurantDetails } from "../../api/business";
import { errorMessage } from "../../api/http";
import type { OpeningHours } from "../../api/restaurants";
import { Field, FormMessage, inputClass, primaryButton, SectionCard, textareaClass } from "./DashboardUi";

const WEEKDAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];

/** One row of the hours form. Times are "HH:MM", or "" when not set. */
type DayForm = { opensAt: string; closesAt: string; isClosed: boolean };

// "MONDAY" -> "Monday"
function dayName(weekday: string): string {
  return weekday.charAt(0) + weekday.slice(1).toLowerCase();
}

function formHours(hours: OpeningHours[]): Record<string, DayForm> {
  const week: Record<string, DayForm> = {};
  for (const day of WEEKDAYS) {
    const saved = hours.find((h) => h.weekday === day);
    week[day] = {
      opensAt: saved?.opensAt ?? "",
      closesAt: saved?.closesAt ?? "",
      isClosed: saved?.isClosed ?? false,
    };
  }
  return week;
}

/**
 * The Restaurant info tab: the name, phone, description and weekly hours customers
 * see on the restaurant's page (BusinessRestaurantServlet). The address is shown but
 * not editable, since it also sets the restaurant's pin on the map.
 */
export default function InfoTab({
  restaurant,
  onSaved,
}: {
  restaurant: OwnedRestaurant;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(restaurant.name);
  const [phone, setPhone] = useState(restaurant.phone ?? "");
  const [description, setDescription] = useState(restaurant.description ?? "");
  const [hours, setHours] = useState(() => formHours(restaurant.hours));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  function changeDay(day: string, change: Partial<DayForm>) {
    setHours((week) => ({ ...week, [day]: { ...week[day], ...change } }));
    setSaved(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaved(false);

    if (!name.trim()) {
      setError("Your restaurant needs a name.");
      return;
    }

    // the server gets the whole week; a day with no times that isn't closed is left out ("Not listed")
    const week: OpeningHours[] = [];
    for (const day of WEEKDAYS) {
      const { opensAt, closesAt, isClosed } = hours[day];

      if (isClosed) {
        week.push({ weekday: day, opensAt: null, closesAt: null, isClosed: true });
      } else if (opensAt && closesAt) {
        week.push({ weekday: day, opensAt, closesAt, isClosed: false });
      } else if (opensAt || closesAt) {
        setError(`Give ${dayName(day)} both an opening and a closing time, or mark it closed.`);
        return;
      }
    }

    setSaving(true);
    try {
      await saveRestaurantDetails(restaurant.id, {
        name: name.trim(),
        phone: phone.trim(),
        description: description.trim(),
        hours: week,
      });
      await onSaved();
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <p className="mt-1 text-[15px] text-muted">What customers see on your restaurant page.</p>

      <SectionCard title="Details">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Restaurant name" htmlFor="info-name">
            <input
              id="info-name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setSaved(false);
              }}
              maxLength={150}
              className={inputClass}
            />
          </Field>
          <Field label="Phone" htmlFor="info-phone">
            <input
              id="info-phone"
              type="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setSaved(false);
              }}
              maxLength={30}
              placeholder="+1-408-555-0100"
              className={inputClass}
            />
          </Field>
          <Field
            label="Address"
            wide
            hint="Your address also places your pin on the map, so the MenuMap team changes it for you."
          >
            <p className="m-0 px-3 py-2.5 rounded-[10px] border-[1.5px] border-border bg-[#F4F0E6] text-sm text-muted">
              {restaurant.streetAddress}, {restaurant.city}, {restaurant.state} {restaurant.postalCode}
            </p>
          </Field>
          <Field label="Description" htmlFor="info-description" wide>
            <textarea
              id="info-description"
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                setSaved(false);
              }}
              maxLength={1000}
              placeholder="What should customers know about your food?"
              className={textareaClass}
            />
          </Field>
        </div>
      </SectionCard>

      <SectionCard title="Hours">
        <p className="-mt-1 mb-3 text-sm text-muted">Days left blank show as “Not listed” to customers.</p>
        <div className="divide-y divide-border">
          {WEEKDAYS.map((day) => {
            const row = hours[day];
            return (
              <div key={day} className="py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="w-28 text-sm font-semibold">{dayName(day)}</span>
                <div className="w-32">
                  <input
                    type="time"
                    aria-label={`${dayName(day)} opening time`}
                    value={row.isClosed ? "" : row.opensAt}
                    onChange={(e) => changeDay(day, { opensAt: e.target.value })}
                    disabled={row.isClosed}
                    className={inputClass}
                  />
                </div>
                <span className="text-muted-2">–</span>
                <div className="w-32">
                  <input
                    type="time"
                    aria-label={`${dayName(day)} closing time`}
                    value={row.isClosed ? "" : row.closesAt}
                    onChange={(e) => changeDay(day, { closesAt: e.target.value })}
                    disabled={row.isClosed}
                    className={inputClass}
                  />
                </div>
                <label className="ml-1 flex items-center gap-2 text-sm text-muted cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={row.isClosed}
                    onChange={(e) => changeDay(day, { isClosed: e.target.checked })}
                    className="w-4 h-4 accent-sage"
                  />
                  Closed
                </label>
              </div>
            );
          })}
        </div>
      </SectionCard>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving ? "Saving…" : "Save changes"}
        </button>
        <FormMessage error={error} success={saved ? "Saved. Customers see the new details now." : undefined} />
      </div>
    </form>
  );
}
