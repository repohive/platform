import { fetchJson, getStoredToken } from "./api";
import type { components } from "./api-types";
import type { AgentName, Plan, RunStatus } from "./demo-data";

export const plans: Plan[] = ["FREE", "PRO", "TEAM", "ENTERPRISE"];
export const contactStatuses = ["new", "in_progress", "resolved", "spam"] as const;
export type ContactStatus = (typeof contactStatuses)[number];
export const activeStatuses: RunStatus[] = ["QUEUED", "RUNNING", "VERIFYING", "WRITING"];
export const runStatuses: RunStatus[] = [...activeStatuses, "DONE", "FAILED", "CANCELED"];

type Schema = components["schemas"];
type AdminOverview = Schema["Overview"];
export type AdminTenant = Schema["TenantSummary"];
type TenantDetail = Schema["TenantDetail"];
export type AdminRepo = Schema["Repo"];
export type AdminRun = Schema["Run"];
export type AdminContact = Schema["Contact"];
type AuditEntry = Schema["AuditEntry"];
export type TenantPatch = Schema["TenantPatch"];
export type ContactPatch = Schema["ContactPatch"];

export interface PageResult<T> {
  items: T[];
  total: number;
}
interface Pagination {
  limit: number;
  offset: number;
}
interface TenantFilters {
  q?: string;
  plan?: Plan | "";
  status?: "active" | "suspended" | "";
}
interface ContactFilters {
  q?: string;
  status?: ContactStatus | "";
}
interface RunFilters {
  agent?: AgentName | "";
  status?: RunStatus | "";
  tenant_id?: string;
}
interface AuditFilters {
  action?: string;
  actor?: string;
}

function request<T>(path: string, init?: RequestInit) {
  return fetchJson<T>(`/api/v1/admin/${path}`, init, getStoredToken());
}

function list<T>(path: string, filters: Pagination, signal?: AbortSignal) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  return request<PageResult<T>>(`${path}?${query}`, { signal });
}

function patch<T>(path: string, data: object) {
  return request<T>(path, { method: "PATCH", body: JSON.stringify(data) });
}

export const adminApi = {
  overview: (signal?: AbortSignal) => request<AdminOverview>("overview", { signal }),
  tenants: (filters: Pagination & TenantFilters, signal?: AbortSignal) =>
    list<AdminTenant>("tenants", filters, signal),
  tenant: (id: string, signal?: AbortSignal) =>
    request<TenantDetail>(`tenants/${encodeURIComponent(id)}`, { signal }),
  updateTenant: (id: string, data: TenantPatch) =>
    patch<TenantDetail>(`tenants/${encodeURIComponent(id)}`, data),
  updateRepo: (id: string, enabled: boolean) =>
    patch<AdminRepo>(`repos/${encodeURIComponent(id)}`, { enabled }),
  contacts: (filters: Pagination & ContactFilters, signal?: AbortSignal) =>
    list<AdminContact>("contacts", filters, signal),
  updateContact: (id: string, data: ContactPatch) =>
    patch<AdminContact>(`contacts/${encodeURIComponent(id)}`, data),
  runs: (filters: Pagination & RunFilters, signal?: AbortSignal) => list<AdminRun>("runs", filters, signal),
  cancelRun: (id: string) => request<AdminRun>(`runs/${encodeURIComponent(id)}/cancel`, { method: "POST" }),
  audit: (filters: Pagination & AuditFilters, signal?: AbortSignal) =>
    list<AuditEntry>("audit-logs", filters, signal),
};
