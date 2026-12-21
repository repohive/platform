"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { adminApi, runStatuses } from "@/lib/admin-api";
import { Badge, LoadState, readable, Table, useAdminData } from "./_ui";

export default function OverviewPage() {
  const query = useAdminData(adminApi.overview);
  const data = query.data;
  const metrics = data
    ? ([
        [
          "Tenants",
          data.total_tenants,
          `${data.active_tenants} active · ${data.suspended_tenants} suspended`,
        ],
        ["Users", data.total_users, "Across all tenants"],
        ["Repositories", data.total_repos, `${data.enabled_repos} enabled`],
        ["Active runs", data.active_runs, "Queued or in flight"],
        ["Sandbox minutes", data.sandbox_minutes_month, "This month"],
        [
          "Open contacts",
          data.contacts.open,
          `${data.contacts.new} new · ${data.contacts.in_progress} in progress`,
        ],
      ] as const)
    : [];

  return (
    <>
      <h1 className="admin-title">Overview</h1>
      {!data ? (
        <LoadState {...query} />
      ) : (
        <>
          <dl className="admin-panel grid grid-cols-2 gap-px bg-line md:grid-cols-3">
            {metrics.map(([label, value, detail]) => (
              <div key={label} className="bg-surface p-4 sm:p-6">
                <dt className="text-sm font-medium text-muted">{label}</dt>
                <dd className="mt-3 font-display text-4xl tabular-nums sm:text-5xl">
                  {value.toLocaleString()}
                </dd>
                <dd className="mt-2 text-xs text-muted">{detail}</dd>
              </div>
            ))}
          </dl>
          <div className="grid items-start gap-5 xl:grid-cols-[3fr_2fr]">
            <section className="admin-panel">
              <h2 className="admin-section-title px-5 py-4">Run activity</h2>
              <Table label="Run activity by status" columns={["Status", "Last 24 hours", "Last 30 days"]}>
                {runStatuses.map((status) => (
                  <tr key={status}>
                    <td>{readable(status)}</td>
                    <td>{data.runs_24h?.[status] ?? 0}</td>
                    <td>{data.runs_30d?.[status] ?? 0}</td>
                  </tr>
                ))}
              </Table>
            </section>
            <div className="space-y-5">
              <section className="admin-panel p-5">
                <h2 className="admin-section-title">System health</h2>
                <dl className="mt-3 divide-y divide-line text-sm">
                  <div className="flex items-center justify-between py-3">
                    <dt>Database</dt>
                    <dd>
                      <Badge value={data.health.database} />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-3">
                    <dt>Temporal</dt>
                    <dd>
                      <Badge value={data.health.temporal} />
                    </dd>
                  </div>
                  <div className="flex items-center justify-between pt-3">
                    <dt>Deployment</dt>
                    <dd>{data.self_hosted ? "Self-hosted" : "Cloud"}</dd>
                  </div>
                </dl>
              </section>
              <section className="admin-panel p-5">
                <h2 className="admin-section-title">Quick links</h2>
                <div className="mt-2 divide-y divide-line">
                  {[
                    ["tenants", "Manage tenants"],
                    ["contacts", "Open support inbox"],
                    ["runs", "Review runs"],
                    ["audit", "View audit log"],
                  ].map(([path, label]) => (
                    <Link
                      key={path}
                      href={`/admin/${path}`}
                      className="flex items-center justify-between py-2.5 text-sm font-medium hover:text-accent-deep"
                    >
                      {label}
                      <ArrowUpRight size={15} aria-hidden="true" />
                    </Link>
                  ))}
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </>
  );
}
