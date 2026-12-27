"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Shell, StatusBadge } from "@/components/Shell";
import { createPlanItem, fetchPlans, fetchRepos, updatePlanItem } from "@/lib/api";
import type { PlanItem, Repository } from "@/lib/demo-data";
import { Button } from "@repohive/ui-components";

const COLUMNS: Array<{ key: "pending" | "approved" | "done" | "canceled"; label: string }> = [
  { key: "pending", label: "Proposed" },
  { key: "approved", label: "Approved for Build" },
  { key: "done", label: "Done" },
];

export default function PlansPage() {
  const [items, setItems] = useState<PlanItem[]>([]);
  const [repos, setRepos] = useState<Repository[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [keyInput, setKeyInput] = useState("RS-04");
  const [titleInput, setTitleInput] = useState("");
  const [scopeInput, setScopeInput] = useState("packages/**");
  const [msg, setMsg] = useState<string | null>(null);

  async function loadBoard() {
    setLoadError(null);
    try {
      const [p, r] = await Promise.all([fetchPlans(), fetchRepos()]);
      setItems(p.data);
      setRepos(r.data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load plan board.");
    }
  }

  useEffect(() => {
    void loadBoard();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!titleInput.trim() || !repos[0]) return;
    setMsg(null);
    try {
      const created = await createPlanItem({
        repo_id: repos[0].id,
        issue_number: 1,
        key: keyInput.trim() || `RS-${items.length + 1}`,
        title: titleInput.trim(),
        position: items.length + 1,
        depends_on: [],
        file_scope: scopeInput
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setItems((prev) => [...prev, created]);
      setTitleInput("");
      setMsg(`Created plan item ${created.key}`);
    } catch (err) {
      setMsg(`Could not create item on live API: ${String(err)}`);
    }
  }

  async function moveStatus(item: PlanItem, status: "pending" | "approved" | "done") {
    try {
      const updated = await updatePlanItem(item.id, { status });
      setItems((prev) => prev.map((x) => (x.id === item.id ? updated : x)));
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Could not update plan item status.");
    }
  }

  return (
    <Shell>
      {loadError && (
        <div role="alert" className="mb-4 px-4 py-3 rounded-lg border border-accent/40 bg-accent/10 text-sm flex flex-wrap items-center justify-between gap-3">
          <span><strong>API error:</strong> {loadError}</span>
          <Button size="sm" variant="secondary" type="button" onClick={() => void loadBoard()}>
            Retry
          </Button>
        </div>
      )}
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Plan &amp; Build Board</h1>
        <p className="text-sm text-muted mt-1">
          Dependency-ordered tasks proposed by the Plan agent and executed by the Build agent.
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="mb-6 p-4 rounded-xl border border-line bg-surface grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
      >
        <div>
          <label className="block text-xs text-muted mb-1">Key</label>
          <input
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            className="rh-input rh-width-full rh-font-mono"
          />
        </div>
        <div className="md:col-span-2">
          <label className="block text-xs text-muted mb-1">Task Title</label>
          <input
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            placeholder="Add retry backoff metric to Temporal activities"
            className="rh-input rh-width-full"
          />
        </div>
        <div>
          <label className="block text-xs text-muted mb-1">File Scope</label>
          <input
            value={scopeInput}
            onChange={(e) => setScopeInput(e.target.value)}
            className="rh-input rh-width-full rh-font-mono"
          />
        </div>
        <Button
          variant="primary"
          type="submit"
        >
          <Plus className="h-4 w-4" />
          Add Task
        </Button>
      </form>

      {msg && (
        <div className="mb-4 px-4 py-2 rounded-lg border border-ok/30 bg-ok/10 text-xs text-ok-hover">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {COLUMNS.map((col) => {
          const colItems = items.filter((i) => i.status === col.key);
          return (
            <div
              key={col.key}
              className="p-4 rounded-xl border border-line bg-surface space-y-3"
            >
              <div className="flex items-center justify-between pb-2 border-b border-line">
                <h2 className="text-sm font-semibold">{col.label}</h2>
                <span className="text-xs px-2 py-0.5 rounded-full bg-stone text-muted">
                  {colItems.length}
                </span>
              </div>
              {colItems.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-lg border border-line bg-paper space-y-2"
                >
                  <div className="rh-display-flex-row rh-items-center rh-justify-between">
                    <span className="font-mono text-xs text-accent">{item.key}</span>
                    <StatusBadge status={item.status} />
                  </div>
                  <div className="text-sm font-medium">{item.title}</div>
                  <div className="text-xs text-muted font-mono">
                    {item.file_scope.join(", ")}
                  </div>
                  <div className="flex gap-2 pt-1">
                    {col.key === "pending" && (
                      <Button type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => void moveStatus(item, "approved")}
                      >
                        Approve
                      </Button>
                    )}
                    {col.key === "approved" && (
                      <Button type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => void moveStatus(item, "done")}
                      >
                        Mark Done
                      </Button>
                    )}
                  </div>
                </div>
              ))}
              {colItems.length === 0 && (
                <div className="text-xs text-muted py-4 text-center">No tasks</div>
              )}
            </div>
          );
        })}
      </div>
    </Shell>
  );
}
