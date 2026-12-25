"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useState } from "react";
import { adminApi, type AdminRepo } from "@/lib/admin-api";
import { ActionDialog, Badge, dateTime, LoadState, Table, useAdminData } from "../../_ui";
import { TenantActions } from "../_actions";
import { Button } from "@repohive/ui-components";

export default function TenantPage() {
  const { id } = useParams<{ id: string }>();
  const load = useCallback((signal: AbortSignal) => adminApi.tenant(id, signal), [id]);
  const query = useAdminData(load);
  const tenant = query.data;
  const [repo, setRepo] = useState<AdminRepo | null>(null);

  return (
    <>
      <Link className="admin-link text-sm" href="/admin/tenants">
        ← Tenants
      </Link>
      <h1 className="admin-title break-words">{tenant?.slug ?? "Tenant details"}</h1>
      {!tenant ? (
        <LoadState {...query} />
      ) : (
        <>
          <section className="admin-panel space-y-4 p-5">
            <div className="rh-display-flex-row rh-flex-wrap rh-items-center rh-justify-between rh-gap-12">
              <div className="rh-display-flex-row rh-items-center rh-gap-12">
                <strong>{tenant.plan}</strong>
                <Badge value={tenant.suspended ? "suspended" : "active"} />
              </div>
              <TenantActions tenant={tenant} onSaved={query.reload} />
            </div>
            <p className="break-all text-sm text-muted">
              {tenant.id} · Created {dateTime(tenant.created_at)}
            </p>
            {tenant.suspended_reason && (
              <p className="text-sm text-warn-deep">Suspension reason: {tenant.suspended_reason}</p>
            )}
          </section>
          <section className="admin-panel p-5">
            <h2 className="admin-section-title">Usage</h2>
            <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
              {[
                ["Sandbox minutes this month", tenant.usage.sandbox_minutes_month],
                ["Runs this month", tenant.usage.runs],
                ["Lifetime runs", tenant.runs_count],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-sm text-muted">{label}</dt>
                  <dd className="mt-1 font-display text-3xl">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section className="admin-panel">
            <h2 className="admin-section-title px-5 py-4">Users</h2>
            {tenant.users.length ? (
              <Table label="Workspace users" columns={["Name", "Email", "GitHub login", "Role"]}>
                {tenant.users.map((user) => (
                  <tr key={user.id}>
                    <td>{user.name}</td>
                    <td>{user.email}</td>
                    <td>{user.github_login ?? "—"}</td>
                    <td>{user.role}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <p className="admin-empty">No users in this workspace.</p>
            )}
          </section>
          <section className="admin-panel">
            <h2 className="admin-section-title px-5 py-4">Repositories</h2>
            {tenant.repos.length ? (
              <Table
                label="Workspace repositories"
                columns={["Repository", "Visibility", "Status", "Action"]}
              >
                {tenant.repos.map((item) => (
                  <tr key={item.id}>
                    <td>{item.full_name}</td>
                    <td>{item.is_private ? "Private" : "Public"}</td>
                    <td>
                      {item.enabled ? "Enabled" : "Disabled"}
                      {item.paused && " · Paused"}
                    </td>
                    <td>
                      <Button type="button" onClick={() => setRepo(item)}>
                        {item.enabled ? "Disable" : "Enable"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </Table>
            ) : (
              <p className="admin-empty">No repositories in this workspace.</p>
            )}
          </section>
          <section className="admin-panel">
            <h2 className="admin-section-title px-5 py-4">Recent runs</h2>
            {tenant.recent_runs.length ? (
              <Table
                label="Recent workspace runs"
                columns={["Repository", "Agent", "Status", "Started", "Finished"]}
              >
                {tenant.recent_runs.map((run) => (
                  <tr key={run.id}>
                    <td>{run.repo_full_name ?? "—"}</td>
                    <td>{run.agent}</td>
                    <td>
                      <Badge value={run.status} />
                    </td>
                    <td>{dateTime(run.started_at)}</td>
                    <td>{dateTime(run.finished_at)}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <p className="admin-empty">No runs in this workspace.</p>
            )}
          </section>
        </>
      )}
      {repo && (
        <ActionDialog
          title={`${repo.enabled ? "Disable" : "Enable"} ${repo.full_name}?`}
          submitLabel={repo.enabled ? "Disable repository" : "Enable repository"}
          onClose={() => setRepo(null)}
          onSubmit={async () => {
            await adminApi.updateRepo(repo.id, !repo.enabled);
            query.reload();
          }}
        >
          <p>Change repository access for this workspace.</p>
        </ActionDialog>
      )}
    </>
  );
}
