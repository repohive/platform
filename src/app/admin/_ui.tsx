"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { OptionsSelect } from "@repohive/ui-components";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { PageResult } from "@/lib/admin-api";

function message(error: unknown) {
  if (!(error instanceof Error)) return "The request failed. Please try again.";
  if (!(error instanceof ApiError) || !error.status) return error.message;
  const detail = error.detail;
  if (
    detail &&
    typeof detail === "object" &&
    "health" in detail &&
    detail.health &&
    typeof detail.health === "object"
  ) {
    const checks = Object.entries(detail.health).map(([service, state]) => `${readable(service)}: ${state}`);
    return `${error.status} — ${checks.join(" · ")}`;
  }
  return `${error.status} — ${error.message}`;
}

function useAuthError() {
  const { refresh } = useAuth();
  return useCallback(
    (error: unknown) => {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        void refresh();
      }
    },
    [refresh],
  );
}

type Load<T> = (signal: AbortSignal) => Promise<T>;

export function useAdminData<T>(load: Load<T>) {
  const checkAuth = useAuthError();
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  const [result, setResult] = useState<{ load: Load<T>; revision: number; data?: T; error?: string }>();
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ load, revision, data });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        checkAuth(error);
        setResult({ load, revision, error: message(error) });
      });
    return () => controller.abort();
  }, [load, revision, checkAuth]);
  const current = result?.load === load && result.revision === revision ? result : undefined;
  return { data: current?.data, error: current?.error, reload };
}

const pageSize = 20;
export function useAdminList<T, F extends object>(
  endpoint: (params: F & { limit: number; offset: number }, signal: AbortSignal) => Promise<PageResult<T>>,
  initialFilters: F,
) {
  const [filters, setFilters] = useState(initialFilters);
  const [offset, setOffset] = useState(0);
  const load = useCallback(
    (signal: AbortSignal) => endpoint({ ...filters, limit: pageSize, offset }, signal),
    [endpoint, filters, offset],
  );
  const query = useAdminData(load);
  const total = query.data?.total;
  useEffect(() => {
    if (total !== undefined && offset > 0 && offset >= total) {
      setOffset(Math.max(0, Math.ceil(total / pageSize) - 1) * pageSize);
    }
  }, [total, offset]);
  function filter(patch: Partial<F>) {
    setOffset(0);
    setFilters((current) => ({ ...current, ...patch }));
  }
  return { ...query, filters, filter, offset, setOffset };
}

export function LoadState({ error, reload }: { error?: string; reload: () => void }) {
  return error ? (
    <div role="alert" className="admin-panel flex flex-wrap items-center gap-4 p-5 text-sm text-accent-deep">
      {error}
      <button type="button" onClick={reload} className="admin-button">
        Retry
      </button>
    </div>
  ) : (
    <p role="status" className="admin-panel admin-empty">
      Loading…
    </p>
  );
}

export function Pagination({
  total,
  offset,
  setOffset,
}: {
  total: number;
  offset: number;
  setOffset: (offset: number) => void;
}) {
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm"
    >
      <span className="text-muted" role="status">
        {total ? `${offset + 1}–${Math.min(total, offset + pageSize)} of ${total}` : "0 results"}
      </span>
      <div className="rh-display-flex-row rh-gap-8">
        <button
          className="admin-button"
          disabled={!offset}
          onClick={() => setOffset(Math.max(0, offset - pageSize))}
        >
          Previous
        </button>
        <button
          className="admin-button"
          disabled={offset + pageSize >= total}
          onClick={() => setOffset(offset + pageSize)}
        >
          Next
        </button>
      </div>
    </nav>
  );
}

export function Table({
  label,
  columns,
  children,
}: {
  label: string;
  columns: string[];
  children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table aria-label={label} className="admin-table">
        <thead>
          <tr>
            {columns.map((col) => (
              <th scope="col" key={col}>
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function readable(value: string) {
  return value
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./, (char) => char.toUpperCase());
}

export function Badge({ value }: { value: string }) {
  const colors: Record<string, string> = {
    active: "bg-ok/10 text-ok",
    ok: "bg-ok/10 text-ok",
    resolved: "bg-ok/10 text-ok",
    done: "bg-ok/10 text-ok",
    new: "bg-accent/10 text-accent-deep",
    failed: "bg-accent/10 text-accent-deep",
    error: "bg-accent/10 text-accent-deep",
    suspended: "bg-warn/10 text-warn-deep",
    in_progress: "bg-warn/10 text-warn-deep",
    unavailable: "bg-warn/10 text-warn-deep",
  };
  return (
    <span
      className={`inline-block whitespace-nowrap rounded px-2 py-1 text-xs font-medium ${colors[value.toLowerCase()] ?? "bg-stone text-muted"}`}
    >
      {readable(value)}
    </span>
  );
}

export function dateTime(value: string | null) {
  if (!value) return "—";
  // SQLite returns naive UTC timestamps, while Postgres includes an offset.
  const utc = /(?:Z|[+-]\d\d:\d\d)$/i.test(value) ? value : `${value}Z`;
  return new Date(utc).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function SearchFilter({
  label,
  placeholder,
  onChange,
}: {
  label: string;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  const timeout = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timeout.current), []);

  return (
    <label className="admin-field w-full sm:w-72">
      {label}
      <input
        type="search"
        className="admin-input"
        placeholder={placeholder}
        onChange={(event) => {
          const value = event.currentTarget.value;
          clearTimeout(timeout.current);
          timeout.current = setTimeout(() => onChange(value), 250);
        }}
      />
    </label>
  );
}

export function FilterSelect<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: V | "";
  options: readonly V[];
  onChange: (value: V | "") => void;
}) {
  return (
    <label className="admin-field">
      {label}
      <OptionsSelect
        optionCount={options.length}
        emptyLabel={`No ${label.toLowerCase()} options available`}
        className="admin-input"
        value={value}
        onChange={(e) => onChange(e.target.value as V | "")}
      >
        <option value="">All</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {readable(option)}
          </option>
        ))}
      </OptionsSelect>
    </label>
  );
}

export function ActionDialog({
  title,
  submitLabel,
  onSubmit,
  onClose,
  disabled,
  children,
}: {
  title: string;
  submitLabel: string;
  onSubmit: () => Promise<void>;
  onClose: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const checkAuth = useAuthError();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending || disabled) return;
    setPending(true);
    setError("");
    try {
      await onSubmit();
      onClose();
    } catch (err) {
      checkAuth(err);
      setError(message(err));
      setPending(false);
    }
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="admin-dialog"
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) onClose();
      }}
    >
      <form onSubmit={submit} className="space-y-5">
        <h2 id={titleId} className="admin-section-title break-words">
          {title}
        </h2>
        <fieldset disabled={pending} className="min-w-0 space-y-4 text-sm">
          {children}
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-accent-deep">
            {error}
          </p>
        )}
        <div className="rh-display-flex-row rh-flex-wrap rh-justify-end rh-gap-8">
          <button type="button" className="admin-button" disabled={pending} onClick={onClose}>
            Close
          </button>
          <button type="submit" className="admin-button admin-primary" disabled={pending || disabled}>
            {pending ? "Saving…" : submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
