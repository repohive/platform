"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  GitPullRequest,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Button } from "@repohive/ui-components";
import { FeatureGate } from "@/components/FeatureGate";
import { Shell, StatusBadge } from "@/components/Shell";
import { useToastState } from "@/components/ToastScope";
import {
  ApiError,
  approveAllPlanTasks,
  createBoardTask,
  deleteBoardTask,
  fetchPlanBoard,
  fetchPlanBoards,
  fetchPlans,
  runBoardTaskBuild,
  updateBoardTask,
  updatePlanBoard,
  type PlanBoardDetailDTO,
  type PlanBoardSummaryDTO,
  type PlanTaskDetailDTO,
} from "@/lib/api";

const STATUS_COLUMNS: { key: PlanTaskDetailDTO["status"]; label: string }[] = [
  { key: "proposed", label: "Proposed" },
  { key: "approved", label: "Approved" },
  { key: "in_progress", label: "In Progress" },
  { key: "done", label: "Done" },
];

export default function PlansPage() {
  const [boards, setBoards] = useState<PlanBoardSummaryDTO[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [boardDetail, setBoardDetail] = useState<PlanBoardDetailDTO | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [legacyFallback, setLegacyFallback] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Add task form inside board detail
  const [showAddTask, setShowAddTask] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newScope, setNewScope] = useState("");
  const [newDeps, setNewDeps] = useState("");

  // Inline edit state for proposed tasks
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editScope, setEditScope] = useState("");

  const [, setNotice] = useToastState("success");
  const [, setError] = useToastState("danger");

  const loadBoards = useCallback(async () => {
    setLoadingList(true);
    try {
      const list = await fetchPlanBoards();
      setBoards(list);
      setLegacyFallback(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        // Graceful fallback if core backend hasn't deployed /api/v1/plan-boards yet
        try {
          const legacy = await fetchPlans();
          const byKey = new Map<string, PlanBoardSummaryDTO>();
          for (const item of legacy.data) {
            const k = item.board_id;
            const cur = byKey.get(k) ?? {
              id: k,
              repo_id: item.board_id,
              repo_full_name: "Workspace Plan",
              issue_number: 0,
              issue_title: `Plan ${item.board_id.slice(0, 8)}`,
              issue_url: "",
              plan_run_id: null,
              status: "pending_approval",
              auto_run_next: false,
              total_tasks: 0,
              approved_tasks: 0,
              done_tasks: 0,
              in_progress_tasks: 0,
              created_at: new Date().toISOString(),
            };
            cur.total_tasks += 1;
            if (item.status === "approved") cur.approved_tasks += 1;
            if (item.status === "done") cur.done_tasks += 1;
            if (item.status === "in_progress") cur.in_progress_tasks += 1;
            byKey.set(k, cur);
          }
          setBoards(Array.from(byKey.values()));
          setLegacyFallback(true);
        } catch {
          setBoards([]);
        }
      } else if (!(err instanceof ApiError && err.status === 402)) {
        setError(err instanceof Error ? err.message : "Failed to load plans.");
      }
    } finally {
      setLoadingList(false);
    }
  }, [setError]);

  const loadBoardDetail = useCallback(async (boardId: string) => {
    setLoadingDetail(true);
    try {
      const detail = await fetchPlanBoard(boardId);
      setBoardDetail(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load plan board.");
      setSelectedId(null);
    } finally {
      setLoadingDetail(false);
    }
  }, [setError]);

  useEffect(() => {
    void loadBoards();
  }, [loadBoards]);

  useEffect(() => {
    if (selectedId && !legacyFallback) {
      void loadBoardDetail(selectedId);
    } else {
      setBoardDetail(null);
    }
  }, [selectedId, legacyFallback, loadBoardDetail]);

  async function handleApproveAll() {
    if (!boardDetail) return;
    setBusyKey("approve-all");
    try {
      const updated = await approveAllPlanTasks(boardDetail.id);
      setBoardDetail(updated);
      setNotice("Approved all proposed tasks.");
      void loadBoards();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not approve all tasks.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggleAutoRun() {
    if (!boardDetail) return;
    setBusyKey("auto-run");
    try {
      const updated = await updatePlanBoard(boardDetail.id, {
        auto_run_next: !boardDetail.auto_run_next,
      });
      setBoardDetail(updated);
      setNotice(
        updated.auto_run_next
          ? "Auto-run enabled: the next ready task will start when a Build PR merges."
          : "Auto-run disabled."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update board setting.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    if (!boardDetail || !newTitle.trim()) return;
    setBusyKey("add-task");
    try {
      await createBoardTask(boardDetail.id, {
        title: newTitle.trim(),
        description: newDesc.trim() || undefined,
        file_scope: newScope
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        depends_on: newDeps
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setNewTitle("");
      setNewDesc("");
      setNewScope("");
      setNewDeps("");
      setShowAddTask(false);
      await loadBoardDetail(boardDetail.id);
      setNotice("Task added to plan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add task.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleApproveTask(task: PlanTaskDetailDTO) {
    if (!boardDetail) return;
    setBusyKey(`approve-${task.id}`);
    try {
      await updateBoardTask(boardDetail.id, task.id, { status: "approved" });
      await loadBoardDetail(boardDetail.id);
      setNotice(`Approved ${task.key}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not approve task.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRunBuild(task: PlanTaskDetailDTO) {
    if (!boardDetail) return;
    setBusyKey(`build-${task.id}`);
    try {
      const run = await runBoardTaskBuild(boardDetail.id, task.id);
      await loadBoardDetail(boardDetail.id);
      setNotice(`Started Build run ${run.id.slice(0, 8)} for ${task.key}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start Build run.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleMarkDone(task: PlanTaskDetailDTO) {
    if (!boardDetail) return;
    setBusyKey(`done-${task.id}`);
    try {
      await updateBoardTask(boardDetail.id, task.id, { status: "done" });
      await loadBoardDetail(boardDetail.id);
      setNotice(`Marked ${task.key} as done.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not mark task done.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteTask(task: PlanTaskDetailDTO) {
    if (!boardDetail) return;
    setBusyKey(`del-${task.id}`);
    try {
      await deleteBoardTask(boardDetail.id, task.id);
      await loadBoardDetail(boardDetail.id);
      setNotice(`Deleted ${task.key}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete task.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSaveEdit(task: PlanTaskDetailDTO) {
    if (!boardDetail || !editTitle.trim()) return;
    setBusyKey(`edit-${task.id}`);
    try {
      await updateBoardTask(boardDetail.id, task.id, {
        title: editTitle.trim(),
        description: editDesc.trim(),
        file_scope: editScope
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setEditingTaskId(null);
      await loadBoardDetail(boardDetail.id);
      setNotice(`Updated ${task.key}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update task.");
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <Shell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-wider text-muted">
            Issue Planning &amp; Execution
          </p>
          <h1 className="font-display text-2xl sm:text-3xl text-ink mt-1">
            Plan &amp; Build Board
          </h1>
          <p className="text-sm text-muted mt-1 max-w-2xl">
            Comment <code className="font-mono">/plan</code> on a GitHub issue to break it into ordered tasks, approve the ones you want, and run Build PRs step by step.
          </p>
        </div>
        {!selectedId && (
          <Button
            variant="secondary"
            className="min-h-[44px]"
            type="button"
            onClick={() => void loadBoards()}
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        )}
      </div>

      <FeatureGate
        feature="plan_and_build"
        title="Plan & Build Board"
        description="Break GitHub issues into scoped, dependency-ordered tasks with /plan, review them here, and launch sandboxed Build PRs."
      >
        {selectedId && !legacyFallback ? (
          /* BOARD DETAIL VIEW */
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                variant="ghost"
                className="min-h-[44px]"
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setShowAddTask(false);
                  setEditingTaskId(null);
                }}
              >
                <ArrowLeft className="h-4 w-4" />
                All plans
              </Button>
              {boardDetail && (
                <div className="flex flex-wrap items-center gap-2">
                  {boardDetail.tasks.some((t) => t.status === "proposed") && (
                    <Button
                      variant="primary"
                      className="min-h-[44px]"
                      type="button"
                      disabled={busyKey === "approve-all"}
                      onClick={() => void handleApproveAll()}
                    >
                      <CheckCheck className="h-4 w-4" />
                      {busyKey === "approve-all" ? "Approving..." : "Approve all proposed"}
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    className="min-h-[44px]"
                    type="button"
                    onClick={() => setShowAddTask((v) => !v)}
                  >
                    <Plus className="h-4 w-4" />
                    Add task to this plan
                  </Button>
                </div>
              )}
            </div>

            {loadingDetail || !boardDetail ? (
              <div className="rounded-xl border border-line bg-surface p-6 text-sm text-muted">
                Loading plan board...
              </div>
            ) : (
              <>
                <div className="rounded-xl border border-line bg-surface p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-muted">
                        <span className="break-all">{boardDetail.repo_full_name}</span>
                        <span>·</span>
                        <span>Issue #{boardDetail.issue_number}</span>
                        <StatusBadge status={boardDetail.status.toUpperCase()} />
                      </div>
                      <h2 className="font-display text-xl sm:text-2xl text-ink">
                        {boardDetail.issue_title}
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {boardDetail.issue_url && (
                        <a
                          href={boardDetail.issue_url}
                          target="_blank"
                          rel="noreferrer"
                          className="rh-button rh-button-secondary rh-button-sm min-h-[44px]"
                        >
                          GitHub Issue
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                      {boardDetail.plan_run_id && (
                        <Link
                          href={`/dashboard/runs/${boardDetail.plan_run_id}`}
                          className="rh-button rh-button-secondary rh-button-sm min-h-[44px]"
                        >
                          Plan Run
                        </Link>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-line text-xs">
                    <span className="font-mono text-muted">
                      {boardDetail.done_tasks}/{boardDetail.total_tasks} tasks done · {boardDetail.approved_tasks} approved
                    </span>
                    <label className="inline-flex items-center gap-2 cursor-pointer text-ink min-h-[44px]">
                      <input
                        type="checkbox"
                        checked={boardDetail.auto_run_next}
                        disabled={busyKey === "auto-run"}
                        onChange={() => void handleToggleAutoRun()}
                        className="h-4 w-4 accent-accent"
                      />
                      <span>Auto-start next ready task after PR merges</span>
                    </label>
                  </div>
                </div>

                {showAddTask && (
                  <form
                    noValidate
                    onSubmit={handleAddTask}
                    className="rounded-xl border border-line bg-surface p-4 sm:p-5 space-y-4"
                  >
                    <h3 className="text-sm font-semibold text-ink">
                      Add task to Issue #{boardDetail.issue_number}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="add-task-title" className="block text-xs font-medium text-ink mb-1">
                          Task title
                        </label>
                        <input
                          id="add-task-title"
                          type="text"
                          value={newTitle}
                          onChange={(e) => setNewTitle(e.target.value)}
                          placeholder="e.g. Extract loader script in build.mjs"
                          className="rh-input rh-width-full"
                        />
                      </div>
                      <div>
                        <label htmlFor="add-task-scope" className="block text-xs font-medium text-ink mb-1">
                          File scope <span className="text-muted font-normal">(comma-separated paths)</span>
                        </label>
                        <input
                          id="add-task-scope"
                          type="text"
                          value={newScope}
                          onChange={(e) => setNewScope(e.target.value)}
                          placeholder="e.g. build.mjs, tests/build.test.js"
                          className="rh-input rh-width-full"
                        />
                      </div>
                      <div>
                        <label htmlFor="add-task-desc" className="block text-xs font-medium text-ink mb-1">
                          Description <span className="text-muted font-normal">(optional)</span>
                        </label>
                        <input
                          id="add-task-desc"
                          type="text"
                          value={newDesc}
                          onChange={(e) => setNewDesc(e.target.value)}
                          placeholder="Implementation notes or acceptance criteria"
                          className="rh-input rh-width-full"
                        />
                      </div>
                      <div>
                        <label htmlFor="add-task-deps" className="block text-xs font-medium text-ink mb-1">
                          Depends on <span className="text-muted font-normal">(optional task keys)</span>
                        </label>
                        <input
                          id="add-task-deps"
                          type="text"
                          value={newDeps}
                          onChange={(e) => setNewDeps(e.target.value)}
                          placeholder="e.g. TTB-1"
                          className="rh-input rh-width-full"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="primary"
                        className="min-h-[44px]"
                        type="submit"
                        disabled={!newTitle.trim() || busyKey === "add-task"}
                      >
                        {busyKey === "add-task" ? "Adding..." : "Add Task"}
                      </Button>
                      <Button
                        variant="ghost"
                        className="min-h-[44px]"
                        type="button"
                        onClick={() => setShowAddTask(false)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                )}

                {/* Task Columns */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {STATUS_COLUMNS.map((col) => {
                    const colTasks = boardDetail.tasks.filter((t) =>
                      col.key === "in_progress"
                        ? t.status === "in_progress" || t.status === "failed"
                        : t.status === col.key
                    );
                    return (
                      <section
                        key={col.key}
                        aria-label={col.label}
                        className="rounded-xl border border-line bg-stone/40 p-4 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-mono text-xs uppercase tracking-wider text-muted font-semibold">
                            {col.label}
                          </h3>
                          <span className="font-mono text-xs px-2 py-0.5 rounded bg-surface border border-line text-ink">
                            {colTasks.length}
                          </span>
                        </div>

                        {colTasks.length === 0 ? (
                          <p className="text-xs text-muted py-4 text-center">No tasks in {col.label.toLowerCase()}.</p>
                        ) : (
                          <div className="space-y-3">
                            {colTasks.map((task) => {
                              const isEditing = editingTaskId === task.id;
                              return (
                                <article
                                  key={task.id}
                                  className="rounded-lg border border-line bg-surface p-4 space-y-3"
                                >
                                  {isEditing ? (
                                    <div className="space-y-3">
                                      <input
                                        type="text"
                                        aria-label="Edit task title"
                                        value={editTitle}
                                        onChange={(e) => setEditTitle(e.target.value)}
                                        className="rh-input rh-width-full"
                                      />
                                      <input
                                        type="text"
                                        aria-label="Edit task description"
                                        value={editDesc}
                                        onChange={(e) => setEditDesc(e.target.value)}
                                        placeholder="Description"
                                        className="rh-input rh-width-full"
                                      />
                                      <input
                                        type="text"
                                        aria-label="Edit file scope"
                                        value={editScope}
                                        onChange={(e) => setEditScope(e.target.value)}
                                        placeholder="Comma-separated file paths"
                                        className="rh-input rh-width-full"
                                      />
                                      <div className="flex flex-wrap gap-2">
                                        <Button
                                          variant="primary"
                                          size="sm"
                                          className="min-h-[44px]"
                                          type="button"
                                          disabled={busyKey === `edit-${task.id}`}
                                          onClick={() => void handleSaveEdit(task)}
                                        >
                                          Save
                                        </Button>
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          className="min-h-[44px]"
                                          type="button"
                                          onClick={() => setEditingTaskId(null)}
                                        >
                                          Cancel
                                        </Button>
                                      </div>
                                    </div>
                                  ) : (
                                    <>
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0 space-y-1">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-stone border border-line text-ink">
                                              {task.key}
                                            </span>
                                            {task.status === "failed" && <StatusBadge status="FAILED" />}
                                          </div>
                                          <h4 className="text-sm font-semibold text-ink break-words">
                                            {task.title}
                                          </h4>
                                        </div>
                                      </div>

                                      {task.description && (
                                        <p className="text-xs text-muted leading-relaxed break-words">
                                          {task.description}
                                        </p>
                                      )}

                                      {/* File scope chips (wrap cleanly on narrow screens) */}
                                      {task.file_scope.length > 0 && (
                                        <div className="flex flex-wrap gap-1.5">
                                          {task.file_scope.map((scope) => (
                                            <span
                                              key={scope}
                                              className="px-2 py-0.5 rounded bg-stone border border-line font-mono text-[11px] text-muted break-all"
                                            >
                                              {scope}
                                            </span>
                                          ))}
                                        </div>
                                      )}

                                      {/* Dependency chips */}
                                      {task.depends_on.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                          <span className="font-mono text-muted">Depends on:</span>
                                          {task.depends_on.map((dep) => {
                                            const blocked = task.blocked_by.includes(dep);
                                            return (
                                              <span
                                                key={dep}
                                                className={`px-2 py-0.5 rounded font-mono border ${
                                                  blocked
                                                    ? "bg-warn/10 border-warn/40 text-ink"
                                                    : "bg-ok/10 border-ok/30 text-ok"
                                                }`}
                                              >
                                                {dep}{blocked ? " (waiting)" : " ✓"}
                                              </span>
                                            );
                                          })}
                                        </div>
                                      )}

                                      {/* Run & PR links */}
                                      {(task.latest_run_id || task.pr_url) && (
                                        <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                                          {task.latest_run_id && (
                                            <Link
                                              href={`/dashboard/runs/${task.latest_run_id}`}
                                              className="font-mono text-accent hover:underline"
                                            >
                                              Build run {task.latest_run_id.slice(0, 8)}
                                              {task.latest_run_status ? ` (${task.latest_run_status})` : ""}
                                            </Link>
                                          )}
                                          {task.pr_url && (
                                            <a
                                              href={task.pr_url}
                                              target="_blank"
                                              rel="noreferrer"
                                              className="inline-flex items-center gap-1 font-mono text-ok hover:underline"
                                            >
                                              <GitPullRequest className="h-3.5 w-3.5" />
                                              PR #{task.pr_number}
                                              {task.pr_merged ? " (Merged)" : ""}
                                            </a>
                                          )}
                                        </div>
                                      )}

                                      {/* Actions */}
                                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line">
                                        {task.status === "proposed" && (
                                          <>
                                            <Button
                                              variant="primary"
                                              size="sm"
                                              className="min-h-[44px]"
                                              type="button"
                                              disabled={busyKey === `approve-${task.id}`}
                                              onClick={() => void handleApproveTask(task)}
                                            >
                                              <CheckCircle2 className="h-4 w-4" />
                                              Approve
                                            </Button>
                                            <Button
                                              variant="secondary"
                                              size="sm"
                                              className="min-h-[44px]"
                                              type="button"
                                              onClick={() => {
                                                setEditingTaskId(task.id);
                                                setEditTitle(task.title);
                                                setEditDesc(task.description);
                                                setEditScope(task.file_scope.join(", "));
                                              }}
                                            >
                                              <Pencil className="h-3.5 w-3.5" />
                                              Edit
                                            </Button>
                                            <Button
                                              variant="ghost"
                                              size="sm"
                                              className="min-h-[44px]"
                                              type="button"
                                              disabled={busyKey === `del-${task.id}`}
                                              onClick={() => void handleDeleteTask(task)}
                                              aria-label={`Delete ${task.key}`}
                                            >
                                              <Trash2 className="h-4 w-4 text-accent" />
                                            </Button>
                                          </>
                                        )}

                                        {task.status === "approved" && (
                                          <div className="flex flex-wrap items-center gap-2">
                                            <Button
                                              variant="primary"
                                              size="sm"
                                              className="min-h-[44px]"
                                              type="button"
                                              disabled={!task.ready_to_build || busyKey === `build-${task.id}`}
                                              title={
                                                task.ready_to_build
                                                  ? `Launch Build run for ${task.key}`
                                                  : `Waiting on: ${task.blocked_by.join(", ")}`
                                              }
                                              onClick={() => void handleRunBuild(task)}
                                            >
                                              <Play className="h-4 w-4" />
                                              {busyKey === `build-${task.id}` ? "Starting..." : "Run Build"}
                                            </Button>
                                            {!task.ready_to_build && task.blocked_by.length > 0 && (
                                              <span className="text-xs text-muted">
                                                Waiting on {task.blocked_by.join(", ")}
                                              </span>
                                            )}
                                          </div>
                                        )}

                                        {task.can_mark_done && task.status !== "done" && (
                                          <Button
                                            variant="secondary"
                                            size="sm"
                                            className="min-h-[44px]"
                                            type="button"
                                            disabled={busyKey === `done-${task.id}`}
                                            onClick={() => void handleMarkDone(task)}
                                          >
                                            <CheckCircle2 className="h-4 w-4" />
                                            Mark Done
                                          </Button>
                                        )}
                                      </div>
                                    </>
                                  )}
                                </article>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        ) : loadingList ? (
          <div className="rounded-xl border border-line bg-surface p-6 text-sm text-muted">
            Loading plans...
          </div>
        ) : boards.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface p-8 text-center space-y-2">
            <h2 className="font-display text-xl text-ink">No issue plans yet</h2>
            <p className="text-sm text-muted max-w-md mx-auto">
              Comment <code className="font-mono">/plan</code> on any GitHub issue in an activated repository. RepoHive will break the issue into scoped tasks and create a plan card here.
            </p>
          </div>
        ) : (
          /* LIST OF PLANS (one card per issue board) */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {boards.map((board) => {
              const pct = board.total_tasks > 0 ? Math.round((board.done_tasks / board.total_tasks) * 100) : 0;
              return (
                <article
                  key={board.id}
                  className="rounded-xl border border-line bg-surface p-5 flex flex-col justify-between gap-4 hover:border-line-strong transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs text-muted break-all">
                        {board.repo_full_name} · #{board.issue_number}
                      </span>
                      <StatusBadge status={board.status.toUpperCase()} />
                    </div>
                    <h2 className="font-display text-xl text-ink break-words">
                      {board.issue_title}
                    </h2>
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-xs font-mono text-muted">
                        <span>{board.done_tasks}/{board.total_tasks} tasks done</span>
                        <span>{pct}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-stone overflow-hidden">
                        <div
                          className="h-full bg-ok transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-line">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      {board.issue_url && (
                        <a
                          href={board.issue_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-muted hover:text-ink py-1"
                        >
                          Issue <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      {board.plan_run_id && (
                        <Link
                          href={`/dashboard/runs/${board.plan_run_id}`}
                          className="text-muted hover:text-ink py-1"
                        >
                          Plan run
                        </Link>
                      )}
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      className="min-h-[44px]"
                      type="button"
                      disabled={legacyFallback}
                      title={legacyFallback ? "Waiting for updated Core API" : "Open plan tasks"}
                      onClick={() => setSelectedId(board.id)}
                    >
                      Open Plan
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </FeatureGate>
    </Shell>
  );
}
