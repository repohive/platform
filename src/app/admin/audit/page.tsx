"use client";

import { adminApi } from "@/lib/admin-api";
import { dateTime, LoadState, Pagination, SearchFilter, Table, useAdminList } from "../_ui";

export default function AuditPage() {
  const list = useAdminList(adminApi.audit, { action: "", actor: "" });
  return (
    <>
      <h1 className="admin-title">Audit log</h1>
      <div className="admin-filters">
        <SearchFilter
          label="Action"
          placeholder="e.g. tenant.suspend"
          onChange={(action) => list.filter({ action })}
        />
        <SearchFilter label="Actor" onChange={(actor) => list.filter({ actor })} />
      </div>
      {!list.data ? (
        <LoadState {...list} />
      ) : (
        <div className="admin-panel">
          {list.data.items.length ? (
            <Table label="Admin audit log" columns={["Time", "Action", "Actor", "Target", "Details"]}>
              {list.data.items.map((entry) => (
                <tr key={entry.id}>
                  <td>{dateTime(entry.created_at)}</td>
                  <td className="font-mono text-xs">{entry.action}</td>
                  <td>{entry.actor_login}</td>
                  <td>
                    {entry.target_type}
                    <div className="font-mono text-xs text-muted">{entry.target_id}</div>
                  </td>
                  <td>
                    {Object.keys(entry.details_json).length ? (
                      <details>
                        <summary className="cursor-pointer text-accent-deep">View details</summary>
                        <pre className="mt-2 max-w-80 whitespace-pre-wrap break-all rounded bg-stone p-2 text-xs">
                          {JSON.stringify(entry.details_json, null, 2)}
                        </pre>
                      </details>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <p className="admin-empty">No audit entries match these filters.</p>
          )}
          <Pagination total={list.data.total} {...list} />
        </div>
      )}
    </>
  );
}
