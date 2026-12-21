"use client";

import Link from "next/link";
import { adminApi, plans } from "@/lib/admin-api";
import type { Plan } from "@/lib/demo-data";
import { Badge, FilterSelect, LoadState, Pagination, SearchFilter, Table, useAdminList } from "../_ui";
import { TenantActions } from "./_actions";

export default function TenantsPage() {
  const list = useAdminList(adminApi.tenants, {
    q: "",
    plan: "" as Plan | "",
    status: "" as "active" | "suspended" | "",
  });
  return (
    <>
      <h1 className="admin-title">Tenants</h1>
      <div className="admin-filters">
        <SearchFilter label="Search tenants" onChange={(q) => list.filter({ q })} />
        <FilterSelect
          label="Plan"
          options={plans}
          value={list.filters.plan}
          onChange={(plan) => list.filter({ plan })}
        />
        <FilterSelect
          label="Status"
          options={["active", "suspended"] as const}
          value={list.filters.status}
          onChange={(status) => list.filter({ status })}
        />
      </div>
      {!list.data ? (
        <LoadState {...list} />
      ) : (
        <div className="admin-panel">
          {list.data.items.length ? (
            <Table
              label="Tenants"
              columns={["Workspace", "Plan", "Status", "Users", "Repos", "Runs · 30 days", "Actions"]}
            >
              {list.data.items.map((tenant) => (
                <tr key={tenant.id}>
                  <td>
                    <Link href={`/admin/tenants/${tenant.id}`} className="admin-link">
                      {tenant.slug}
                    </Link>
                  </td>
                  <td className="font-mono text-xs">{tenant.plan}</td>
                  <td>
                    <Badge value={tenant.suspended ? "suspended" : "active"} />
                  </td>
                  <td>{tenant.users.length}</td>
                  <td>{tenant.repo_count}</td>
                  <td>{tenant.runs_30d}</td>
                  <td>
                    <TenantActions tenant={tenant} onSaved={list.reload} />
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <p className="admin-empty">No tenants match these filters.</p>
          )}
          <Pagination total={list.data.total} {...list} />
        </div>
      )}
    </>
  );
}
