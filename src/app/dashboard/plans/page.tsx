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
        <p className="text-sm text-[#93a4be] mt-1">
          Dependency-ordered tasks proposed by the Plan agent and executed by the Build agent.
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="mb-6 p-4 rounded-xl border border-[#243047] bg-[#111827] grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
      >
        <div>
          <label className="block text-xs text-[#93a4be] mb-1">Key</label>
          <input
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#0b0f17] border border-[#243047] text-sm font-mono"
          />
        </div>
        <div className="md:col-span-2">
          <label className="block text-xs text-[#93a4be] mb-1">Task Title</label>
          <input
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            placeholder="Add retry backoff metric to Temporal activities"
            className="w-full px-3 py-2 rounded-lg bg-[#0b0f17] border border-[#243047] text-sm"
          />
        </div>
        <div>
          <label className="block text-xs text-[#93a4be] mb-1">File Scope</label>
          <input
            value={scopeInput}
            onChange={(e) => setScopeInput(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-[#0b0f17] border border-[#243047] text-sm font-mono"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-sky-500 text-slate-950 hover:bg-sky-400"
        >
          <Plus className="h-4 w-4" />
          Add Task
        </button>
      </form>

      {msg && (
        <div className="mb-4 px-4 py-2 rounded-lg border border-sky-500/30 bg-sky-500/10 text-xs text-sky-200">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {COLUMNS.map((col) => {
          const colItems = items.filter((i) => i.status === col.key);
          return (
            <div
              key={col.key}
              className="p-4 rounded-xl border border-[#243047] bg-[#111827] space-y-3"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#243047]">
                <h2 className="text-sm font-semibold">{col.label}</h2>
                <span className="text-xs px-2 py-0.5 rounded-full bg-[#182234] text-[#93a4be]">
                  {colItems.length}
                </span>
              </div>
              {colItems.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-lg border border-[#243047] bg-[#0b0f17] space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-sky-400">{item.key}</span>
                    <StatusBadge status={item.status} />
                  </div>
                  <div className="text-sm font-medium">{item.title}</div>
                  <div className="text-xs text-[#93a4be] font-mono">
                    {item.file_scope.join(", ")}
                  </div>
                  <div className="flex gap-2 pt-1">
                    {col.key === "pending" && (
                      <button
                        onClick={() => void moveStatus(item, "approved")}
                        className="text-xs px-2.5 py-1 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 hover:bg-sky-500/25"
                      >
                        Approve
                      </button>
                    )}
                    {col.key === "approved" && (
                      <button
                        onClick={() => void moveStatus(item, "done")}
                        className="text-xs px-2.5 py-1 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25"
                      >
                        Mark Done
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {colItems.length === 0 && (
                <div className="text-xs text-slate-500 py-4 text-center">No tasks</div>
              )}
            </div>
          );
        })}
      </div>
    </Shell>
  );
}
