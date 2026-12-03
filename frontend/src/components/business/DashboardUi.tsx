import React from "react";

// Pieces shared by the business dashboard's tabs (pages/BusinessDashboard.tsx).

export const inputClass =
  "w-full h-10 px-3 rounded-[10px] border-[1.5px] border-border bg-cream/60 text-sm focus:outline-none focus:border-ink disabled:opacity-60";

export const textareaClass =
  "w-full min-h-[84px] px-3 py-2 rounded-[10px] border-[1.5px] border-border bg-cream/60 text-sm resize-y focus:outline-none focus:border-ink";

export const primaryButton =
  "h-10 px-4 rounded-[10px] bg-sage text-[#FBF6EC] text-sm font-semibold hover:bg-sage-dark transition disabled:opacity-50 disabled:cursor-not-allowed";

export const secondaryButton =
  "h-10 px-4 rounded-[10px] border border-border-strong text-sm font-semibold hover:bg-cream transition disabled:opacity-50 disabled:cursor-not-allowed";

/** A white card with a title bar; `action` sits at the right end of the title bar. */
export function SectionCard({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-6 bg-card border border-border rounded-2xl">
      <div className="px-5 pt-4 pb-3 border-b border-border flex items-center justify-between gap-3">
        <h2 className="text-[14px] font-semibold">{title}</h2>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="text-center py-8">
      <p className="font-semibold text-[15px]">{title}</p>
      <p className="mt-1 text-sm text-muted max-w-sm mx-auto">{body}</p>
    </div>
  );
}

/** A labelled form control. `wide` spans both columns of a two-column grid. */
export function Field({
  label,
  htmlFor,
  hint,
  wide = false,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <label htmlFor={htmlFor} className="block text-[13px] font-semibold mb-1.5">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-[12.5px] text-muted-2">{hint}</p>}
    </div>
  );
}

/** The result of the last save: an error, a success note, or nothing. */
export function FormMessage({ error, success }: { error?: string; success?: string }) {
  if (error) {
    return (
      <p role="alert" className="text-sm text-red-600">
        {error}
      </p>
    );
  }
  if (success) {
    return (
      <p role="status" className="text-sm font-semibold text-sage">
        {success}
      </p>
    );
  }
  return null;
}
