import React, { useCallback, useEffect, useState } from "react";
import {
  addDietaryLabel,
  addMenuCategory,
  addMenuItem,
  DietaryLabels,
  getDietaryLabels,
  getOwnerMenu,
  OwnerMenuCategory,
  OwnerMenuItem,
  removeDietaryLabel,
} from "../../api/business";
import { errorMessage } from "../../api/http";
import { formatMoney } from "../../lib/format";
import {
  EmptyState,
  Field,
  FormMessage,
  inputClass,
  primaryButton,
  secondaryButton,
  SectionCard,
  textareaClass,
} from "./DashboardUi";

// decimal(10,2) in menu_item.price
const MAX_PRICE = 99999999.99;

/**
 * The Menu tab: categories and their items (MenuManagementServlet) and each item's
 * dietary labels (DietaryManagementServlet). Owners can add categories and items, and
 * add or remove labels. The server can't edit or delete an item yet.
 */
export default function MenuTab({ restaurantId }: { restaurantId: number }) {
  const [menu, setMenu] = useState<OwnerMenuCategory[] | null>(null);
  const [labels, setLabels] = useState<DietaryLabels | null>(null);
  const [error, setError] = useState("");
  const [addingCategory, setAddingCategory] = useState(false);
  const [addingItemTo, setAddingItemTo] = useState<number | null>(null); // category id with the open item form

  // the menu and its labels are loaded together, and again after every change
  const load = useCallback(async () => {
    try {
      const [freshMenu, freshLabels] = await Promise.all([
        getOwnerMenu(restaurantId),
        getDietaryLabels(restaurantId),
      ]);
      setMenu(freshMenu);
      setLabels(freshLabels);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [restaurantId]);

  useEffect(() => {
    load();
  }, [load]);

  // a new category goes to the end of the menu unless the owner picks another spot
  const nextPosition = menu && menu.length > 0 ? Math.max(...menu.map((c) => c.displayOrder)) + 1 : 1;

  return (
    <>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[15px] text-muted">Manage your categories, items, prices and dietary labels.</p>
        <button
          type="button"
          onClick={() => setAddingCategory(true)}
          disabled={!menu || addingCategory}
          className={primaryButton}
        >
          + Add category
        </button>
      </div>

      {addingCategory && (
        <SectionCard title="New category">
          <CategoryForm
            restaurantId={restaurantId}
            defaultPosition={nextPosition}
            onCancel={() => setAddingCategory(false)}
            onSaved={async () => {
              await load();
              setAddingCategory(false);
            }}
          />
        </SectionCard>
      )}

      {error && (
        <p role="alert" className="mt-6 text-sm text-red-600">
          {error}
        </p>
      )}
      {!menu && !error && <p className="mt-6 text-sm text-muted">Loading your menu…</p>}

      {menu && menu.length === 0 && !addingCategory && (
        <SectionCard title="Categories">
          <EmptyState title="Your menu is empty" body="Add a category like “Starters” or “Drinks”, then add items to it." />
        </SectionCard>
      )}

      {menu?.map((category) => (
        <SectionCard
          key={category.id}
          title={category.name}
          action={
            addingItemTo !== category.id && (
              <button
                type="button"
                onClick={() => setAddingItemTo(category.id)}
                className="text-[13px] font-semibold text-sage hover:text-sage-dark"
              >
                + Add item
              </button>
            )
          }
        >
          {category.description && <p className="-mt-1 mb-4 text-sm text-muted">{category.description}</p>}

          {addingItemTo === category.id && (
            <div className="mb-5 pb-5 border-b border-border">
              <ItemForm
                restaurantId={restaurantId}
                categoryId={category.id}
                onCancel={() => setAddingItemTo(null)}
                onSaved={async () => {
                  await load();
                  setAddingItemTo(null);
                }}
              />
            </div>
          )}

          {category.items.length === 0 ? (
            <p className="text-sm text-muted">No items in this category yet.</p>
          ) : (
            <ul className="space-y-4">
              {category.items.map((item) => (
                <ItemRow
                  key={item.id}
                  restaurantId={restaurantId}
                  categoryId={category.id}
                  item={item}
                  labels={labels}
                  onLabelsChanged={load}
                />
              ))}
            </ul>
          )}
        </SectionCard>
      ))}
    </>
  );
}

/** One dish: name, price, availability, and its dietary labels with add/remove controls. */
function ItemRow({
  restaurantId,
  categoryId,
  item,
  labels,
  onLabelsChanged,
}: {
  restaurantId: number;
  categoryId: number;
  item: OwnerMenuItem;
  labels: DietaryLabels | null;
  onLabelsChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const itemLabels = labels?.assignments.filter((a) => a.categoryId === categoryId && a.itemId === item.id) ?? [];
  const unusedLabels =
    labels?.classifications.filter((c) => !itemLabels.some((a) => a.classificationId === c.id)) ?? [];

  async function change(save: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await save();
      await onLabelsChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function addLabel(classificationId: number) {
    change(() => addDietaryLabel(restaurantId, { categoryId, itemId: item.id, classificationId }));
  }

  function removeLabel(classificationId: number) {
    change(() => removeDietaryLabel(restaurantId, { categoryId, itemId: item.id, classificationId }));
  }

  return (
    <li className="border-b border-border pb-4 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-[15px]">
            {item.name}
            {!item.available && (
              <span className="ml-2 align-middle text-[11px] font-bold uppercase tracking-wide text-clay bg-[#FBEFE2] rounded-full px-2 py-0.5">
                Unavailable
              </span>
            )}
          </p>
          {item.description && <p className="mt-0.5 text-sm text-muted">{item.description}</p>}
        </div>
        <p className="font-semibold tabular-nums">{formatMoney(item.price)}</p>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {itemLabels.map((label) => (
          <span
            key={label.classificationId}
            className="inline-flex items-center gap-0.5 rounded-full bg-[#EFF3EA] text-sage text-[12.5px] font-semibold pl-2.5 pr-1 py-0.5"
          >
            {label.classificationName}
            <button
              type="button"
              onClick={() => removeLabel(label.classificationId)}
              disabled={busy}
              aria-label={`Remove ${label.classificationName} from ${item.name}`}
              title="Remove label"
              className="w-5 h-5 rounded-full leading-none hover:bg-sage/15 disabled:opacity-50"
            >
              ×
            </button>
          </span>
        ))}

        {unusedLabels.length > 0 && (
          <select
            value=""
            onChange={(e) => e.target.value && addLabel(Number(e.target.value))}
            disabled={busy}
            aria-label={`Add a dietary label to ${item.name}`}
            className="h-7 rounded-full border border-dashed border-border-strong bg-transparent pl-2.5 pr-1 text-[12.5px] font-semibold text-muted hover:text-ink cursor-pointer disabled:opacity-50"
          >
            <option value="">+ Dietary label</option>
            {unusedLabels.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}

        {error && (
          <span role="alert" className="text-[12.5px] text-red-600">
            {error}
          </span>
        )}
      </div>
    </li>
  );
}

function CategoryForm({
  restaurantId,
  defaultPosition,
  onCancel,
  onSaved,
}: {
  restaurantId: number;
  defaultPosition: number;
  onCancel: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [position, setPosition] = useState(String(defaultPosition));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const displayOrder = Number(position);

    if (!name.trim()) {
      setError("Give the category a name.");
      return;
    }
    if (position.trim() === "" || !Number.isInteger(displayOrder) || displayOrder < 0 || displayOrder > 9999) {
      setError("Position must be a whole number from 0 to 9999.");
      return;
    }

    setSaving(true);
    try {
      await addMenuCategory(restaurantId, {
        name: name.trim(),
        description: description.trim() || null,
        displayOrder,
      });
      await onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <Field label="Name" htmlFor="category-name">
        <input
          id="category-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
          autoFocus
          placeholder="e.g. Starters"
          className={inputClass}
        />
      </Field>
      <Field label="Position on the menu" htmlFor="category-position" hint="Lower numbers come first.">
        <input
          id="category-position"
          type="number"
          min={0}
          max={9999}
          step={1}
          value={position}
          onChange={(e) => setPosition(e.target.value)}
          className={inputClass}
        />
      </Field>
      <Field label="Description (optional)" htmlFor="category-description" wide>
        <textarea
          id="category-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={500}
          className={textareaClass}
        />
      </Field>
      <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving ? "Adding…" : "Add category"}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className={secondaryButton}>
          Cancel
        </button>
        <FormMessage error={error} />
      </div>
    </form>
  );
}

function ItemForm({
  restaurantId,
  categoryId,
  onCancel,
  onSaved,
}: {
  restaurantId: number;
  categoryId: number;
  onCancel: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [available, setAvailable] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const amount = Number(price);

    if (!name.trim()) {
      setError("Give the item a name.");
      return;
    }
    if (price.trim() === "" || !Number.isFinite(amount) || amount < 0 || amount > MAX_PRICE) {
      setError("Enter a price of 0 or more, like 12.50.");
      return;
    }

    setSaving(true);
    try {
      await addMenuItem(restaurantId, {
        categoryId,
        name: name.trim(),
        description: description.trim() || null,
        price: Math.round(amount * 100) / 100,
        available,
      });
      await onSaved();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <Field label="Item name" htmlFor={`item-name-${categoryId}`}>
        <input
          id={`item-name-${categoryId}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={150}
          autoFocus
          placeholder="e.g. Garlic fries"
          className={inputClass}
        />
      </Field>
      <Field label="Price ($)" htmlFor={`item-price-${categoryId}`}>
        <input
          id={`item-price-${categoryId}`}
          type="number"
          min={0}
          step={0.01}
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="0.00"
          className={inputClass}
        />
      </Field>
      <Field label="Description (optional)" htmlFor={`item-description-${categoryId}`} wide>
        <textarea
          id={`item-description-${categoryId}`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={textareaClass}
        />
      </Field>
      <label className="sm:col-span-2 flex items-center gap-2.5 text-sm text-muted cursor-pointer select-none w-fit">
        <input
          type="checkbox"
          checked={available}
          onChange={(e) => setAvailable(e.target.checked)}
          className="w-4 h-4 accent-sage"
        />
        Customers can order it now
      </label>
      <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving ? "Adding…" : "Add item"}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className={secondaryButton}>
          Cancel
        </button>
        <FormMessage error={error} />
      </div>
    </form>
  );
}
