"use client";

import { useState } from "react";
import { activeStatuses, adminApi, runStatuses, type AdminRun } from "@/lib/admin-api";
import { ALL_AGENTS, type AgentName, type RunStatus } from "@/lib/demo-data";
import {
  ActionDialog,
  Badge,
  dateTime,
  FilterSelect,
  LoadState,
  Pagination,
  Table,
  useAdminList,
} from "../_ui";
import { Button } from "@repohive/ui-components";

export default function RunsPage() {
  const list = useAdminList(adminApi.runs, { status: "" as RunStatus | "", agent: "" as AgentName | "" });
  const [selected, setSelected] = useState<AdminRun | null>(null);
  return (
    <>
      <h1 className="admin-title">Runs</h1>
      <div className="admin-filters">
        <FilterSelect
          label="Status"
          options={runStatuses}
          value={list.filters.status}
          onChange={(status) => list.filter({ status })}
        />
        <FilterSelect
          label="Agent"
          options={ALL_AGENTS}
          value={list.filters.agent}
          onChange={(agent) => list.filter({ agent })}
        />
      </div>
      {!list.data ? (
        <LoadState {...list} />
      ) : (
        <div className="admin-panel">
          {list.data.items.length ? (
            <Table
              label="Global runs"
              columns={[
                "Repository / run",
                "Tenant",
                "Agent / trigger",
                "Status",
                "Queued",
                "Started",
                "Duration",
                "Action",
              ]}
            >
              {list.data.items.map((run) => (
                <tr key={run.id}>
                  <td>
                    <span className="font-medium">{run.repo_full_name ?? "—"}</span>
                    <div className="font-mono text-xs text-muted">{run.id}</div>
                    {run.summary && (
                      <p className="mt-1 max-w-prose break-words text-xs text-muted">{run.summary}</p>
                    )}
                  </td>
                  <td>{run.tenant_slug}</td>
                  <td>
                    {run.agent}
                    <div className="text-xs text-muted">{run.trigger}</div>
                  </td>
                  <td>
                    <Badge value={run.status} />
                  </td>
                  <td>{dateTime(run.queued_at)}</td>
                  <td>{dateTime(run.started_at)}</td>
                  <td>{run.duration_seconds == null ? "—" : `${Math.round(run.duration_seconds)} s`}</td>
                  <td>
                    {activeStatuses.includes(run.status) ? (
                      <Button type="button" onClick={() => setSelected(run)}>
                        Cancel
                      </Button>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <p className="admin-empty">No runs match these filters.</p>
          )}
          <Pagination total={list.data.total} {...list} />
        </div>
      )}
      {selected && (
        <ActionDialog
          title="Cancel this run?"
          submitLabel="Cancel run"
          onClose={() => setSelected(null)}
          onSubmit={async () => {
            try {
              await adminApi.cancelRun(selected.id);
            } finally {
              list.reload();
            }
          }}
        >
          <p>
            This stops the {selected.agent} run for {selected.repo_full_name ?? selected.tenant_slug}.
          </p>
          <p className="break-all font-mono text-xs text-muted">{selected.id}</p>
        </ActionDialog>
      )}
    </>
  );
}
