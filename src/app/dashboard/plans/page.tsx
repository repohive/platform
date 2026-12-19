"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Shell, StatusBadge } from "@/components/Shell";
import { createPlanItem, fetchPlans, fetchRepos, updatePlanItem } from "@/lib/api";
import type { PlanItem, Repository } from "@/lib/demo-data";

const COLUMNS: Array<{ key: "pending" | "approved" | "done" | "canceled"; label: string }> = [
  { key: "pending", label: "Proposed" },
  { key: "approved", label: "Approved for Build" },
  { key: "done", label: "Done" },
];

export default function PlansPage() {
  const [items, setItems] = useState<PlanItem[]>([]);
  const [repos, setRepos] = useState<Repository[]>([]);
  const [demo, setDemo] = useState(false);
  const [keyInput, setKeyInput] = useState("RS-04");
  const [titleInput, setTitleInput] = useState("");
  const [scopeInput, setScopeInput] = useState("packages/**");
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([fetchPlans(), fetchRepos()]).then(([p, r]) => {
      setItems(p.data);
      setRepos(r.data);
      setDemo(p.demo || r.demo);
    });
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
    } catch {
      setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, status } : x)));
    }
  }

  return (
    <Shell demo={demo}>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Plan &amp; Build Board</h1>
        <p className="text-sm text-[#52514c] mt-1">
          Dependency-ordered tasks proposed by the Plan agent and executed by the Build agent.
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="mb-6 p-4 rounded-xl border border-[#ddd8cc] bg-white grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
      >
        <div>
          <label className="block text-xs text-[#52514c] mb-1">Key</label>
          <input
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#f7f5f0] border border-[#ddd8cc] text-sm font-mono"
          />
        </div>
        <div className="md:col-span-2">
          <label className="block text-xs text-[#52514c] mb-1">Task Title</label>
          <input
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            placeholder="Add retry backoff metric to Temporal activities"
            className="w-full px-3 py-2 rounded-lg bg-[#f7f5f0] border border-[#ddd8cc] text-sm"
          />
        </div>
        <div>
          <label className="block text-xs text-[#52514c] mb-1">File Scope</label>
          <input
            value={scopeInput}
            onChange={(e) => setScopeInput(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#f7f5f0] border border-[#ddd8cc] text-sm font-mono"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-[#c23e1b] text-white hover:bg-[#a63315]"
        >
          <Plus className="h-4 w-4" />
          Add Task
        </button>
      </form>

      {msg && (
        <div className="mb-4 px-4 py-2 rounded-lg border border-[#0f766e]/30 bg-[#0f766e]/10 text-xs text-[#0d635c]">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {COLUMNS.map((col) => {
          const colItems = items.filter((i) => i.status === col.key);
          return (
            <div
              key={col.key}
              className="p-4 rounded-xl border border-[#ddd8cc] bg-white space-y-3"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#ddd8cc]">
                <h2 className="text-sm font-semibold">{col.label}</h2>
                <span className="text-xs px-2 py-0.5 rounded-full bg-[#efece4] text-[#52514c]">
                  {colItems.length}
                </span>
              </div>
              {colItems.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-lg border border-[#ddd8cc] bg-[#f7f5f0] space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-[#c23e1b]">{item.key}</span>
                    <StatusBadge status={item.status} />
                  </div>
                  <div className="text-sm font-medium">{item.title}</div>
                  <div className="text-xs text-[#52514c] font-mono">
                    {item.file_scope.join(", ")}
                  </div>
                  <div className="flex gap-2 pt-1">
                    {col.key === "pending" && (
                      <button
                        onClick={() => void moveStatus(item, "approved")}
                        className="text-xs px-2.5 py-1 rounded bg-[#c23e1b]/10 text-[#8a260c] border border-[#c23e1b]/30 hover:bg-[#c23e1b]/15"
                      >
                        Approve
                      </button>
                    )}
                    {col.key === "approved" && (
                      <button
                        onClick={() => void moveStatus(item, "done")}
                        className="text-xs px-2.5 py-1 rounded bg-[#0f766e]/10 text-[#0f766e] border border-[#0f766e]/30 hover:bg-[#0f766e]/15"
                      >
                        Mark Done
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {colItems.length === 0 && (
                <div className="text-xs text-[#52514c] py-4 text-center">No tasks</div>
              )}
            </div>
          );
        })}
      </div>
    </Shell>
  );
}
