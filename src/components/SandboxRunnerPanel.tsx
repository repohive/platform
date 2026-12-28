"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Cpu } from "lucide-react";
import { Button, Select } from "@repohive/ui-components";
import { FeatureGate } from "@/components/FeatureGate";
import { useToastState } from "@/components/ToastScope";
import {
  fetchSandboxRunnerConfig,
  testSandboxRunnerConfig,
  updateSandboxRunnerConfig,
  type CustomSandboxDriver,
  type SandboxRunnerConfigDTO,
} from "@/lib/api";

const DRIVER_OPTIONS: Array<{ value: CustomSandboxDriver; label: string }> = [
  { value: "docker", label: "Docker (Dedicated / Self-Hosted)" },
  { value: "ecs", label: "AWS ECS Fargate" },
  { value: "e2b", label: "E2B Firecracker MicroVMs" },
];

function SandboxRunnerInner() {
  const [cfg, setCfg] = useState<SandboxRunnerConfigDTO | null>(null);
  const [driver, setDriver] = useState<CustomSandboxDriver>("docker");
  const [enabled, setEnabled] = useState(false);
  const [dockerImage, setDockerImage] = useState("repohive/sandbox:latest");
  const [dockerMem, setDockerMem] = useState("2048");
  const [ecsCluster, setEcsCluster] = useState("");
  const [ecsSubnets, setEcsSubnets] = useState("");
  const [ecsTaskDef, setEcsTaskDef] = useState("");
  const [ecsSg, setEcsSg] = useState("");
  const [e2bTemplate, setE2bTemplate] = useState("");
  const [e2bTimeout, setE2bTimeout] = useState("600");
  const [e2bApiKey, setE2bApiKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [, setNotice] = useToastState("success");
  const [, setError] = useToastState("danger");

  const load = useCallback(async () => {
    try {
      const data = await fetchSandboxRunnerConfig();
      setCfg(data);
      setDriver(data.driver);
      setEnabled(data.enabled);
      const cj = data.config_json || {};
      if (cj.default_image) setDockerImage(String(cj.default_image));
      if (cj.memory_mb) setDockerMem(String(cj.memory_mb));
      if (cj.cluster) setEcsCluster(String(cj.cluster));
      if (Array.isArray(cj.subnets)) setEcsSubnets(cj.subnets.join(", "));
      if (cj.task_definition) setEcsTaskDef(String(cj.task_definition));
      if (cj.security_group) setEcsSg(String(cj.security_group));
      if (cj.template) setE2bTemplate(String(cj.template));
      if (cj.timeout_seconds) setE2bTimeout(String(cj.timeout_seconds));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load sandbox runner config.");
    }
  }, [setError]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      let config_json: Record<string, unknown> = {};
      let secrets: Record<string, string> | undefined;
      if (driver === "docker") {
        config_json = {
          default_image: dockerImage.trim() || "repohive/sandbox:latest",
          memory_mb: Number(dockerMem) || 2048,
        };
      } else if (driver === "ecs") {
        config_json = {
          cluster: ecsCluster.trim(),
          subnets: ecsSubnets
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          task_definition: ecsTaskDef.trim(),
          security_group: ecsSg.trim(),
        };
      } else if (driver === "e2b") {
        config_json = {
          template: e2bTemplate.trim(),
          timeout_seconds: Number(e2bTimeout) || 600,
        };
        if (e2bApiKey.trim()) {
          secrets = { api_key: e2bApiKey.trim() };
        }
      }
      const updated = await updateSandboxRunnerConfig({
        driver,
        config_json,
        secrets,
        enabled,
      });
      setCfg(updated);
      setE2bApiKey("");
      setNotice("Custom sandbox runner configuration saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save runner configuration.");
    } finally {
      setSaving(false);
    }
  }

  async function handleValidate() {
    setTesting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await testSandboxRunnerConfig();
      await load();
      if (res.ok) {
        setNotice(res.message);
      } else {
        setError(res.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Runner validation failed.");
    } finally {
      setTesting(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="rounded-xl border border-line bg-surface p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-base flex items-center gap-2">
            <Cpu className="h-4 w-4 text-accent" />
            Per-Tenant Custom Sandbox Runner
          </h2>
          <p className="text-xs text-muted mt-1">
            Override the default RepoHive sandbox runtime with your own Docker, AWS ECS Fargate, or E2B MicroVM runner.
          </p>
        </div>
        {cfg?.last_validation_status && (
          <span
            className={`px-2.5 py-1 rounded-md text-xs font-mono border ${
              cfg.last_validation_status === "ok"
                ? "border-ok/40 bg-ok/10 text-ok"
                : "border-warn/40 bg-warn/10 text-warn"
            }`}
          >
            validation: {cfg.last_validation_status}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label htmlFor="cr-driver" className="block text-sm font-medium">
            Runner Driver
          </label>
          <Select
            id="cr-driver"
            aria-label="Runner Driver"
            emptyMessage="No drivers"
            fullWidth
            value={driver}
            onValueChange={(v) => {
              if (v) setDriver(v as CustomSandboxDriver);
            }}
            options={DRIVER_OPTIONS}
          />
        </div>
        <div className="flex items-end">
          <label className="flex items-center gap-2.5 text-sm cursor-pointer pb-2">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            <span>Enable custom runner override for this workspace</span>
          </label>
        </div>
      </div>

      {driver === "docker" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="cr-docker-img" className="block text-sm font-medium">
              Default Sandbox Image
            </label>
            <input
              id="cr-docker-img"
              type="text"
              value={dockerImage}
              onChange={(e) => setDockerImage(e.target.value)}
              className="rh-input rh-width-full rh-font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="cr-docker-mem" className="block text-sm font-medium">
              Memory Limit (MB)
            </label>
            <input
              id="cr-docker-mem"
              type="number"
              min={256}
              max={65536}
              value={dockerMem}
              onChange={(e) => setDockerMem(e.target.value)}
              className="rh-input rh-width-full rh-font-mono"
            />
          </div>
        </div>
      )}

      {driver === "ecs" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="cr-ecs-cluster" className="block text-sm font-medium">
              ECS Cluster Name / ARN
            </label>
            <input
              id="cr-ecs-cluster"
              type="text"
              value={ecsCluster}
              onChange={(e) => setEcsCluster(e.target.value)}
              placeholder="repohive-sandboxes"
              className="rh-input rh-width-full rh-font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="cr-ecs-taskdef" className="block text-sm font-medium">
              Task Definition
            </label>
            <input
              id="cr-ecs-taskdef"
              type="text"
              value={ecsTaskDef}
              onChange={(e) => setEcsTaskDef(e.target.value)}
              placeholder="repohive-sandbox:1"
              className="rh-input rh-width-full rh-font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="cr-ecs-subnets" className="block text-sm font-medium">
              Private Subnets (comma-separated)
            </label>
            <input
              id="cr-ecs-subnets"
              type="text"
              value={ecsSubnets}
              onChange={(e) => setEcsSubnets(e.target.value)}
              placeholder="subnet-0123abcd, subnet-4567efgh"
              className="rh-input rh-width-full rh-font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="cr-ecs-sg" className="block text-sm font-medium">
              Egress Security Group
            </label>
            <input
              id="cr-ecs-sg"
              type="text"
              value={ecsSg}
              onChange={(e) => setEcsSg(e.target.value)}
              placeholder="sg-0123456789abcdef0"
              className="rh-input rh-width-full rh-font-mono"
            />
          </div>
        </div>
      )}

      {driver === "e2b" && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="cr-e2b-tpl" className="block text-sm font-medium">
              E2B Template ID
            </label>
            <input
              id="cr-e2b-tpl"
              type="text"
              value={e2bTemplate}
              onChange={(e) => setE2bTemplate(e.target.value)}
              placeholder="repohive-sandbox-v1"
              className="rh-input rh-width-full rh-font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="cr-e2b-timeout" className="block text-sm font-medium">
              Timeout (seconds)
            </label>
            <input
              id="cr-e2b-timeout"
              type="number"
              min={30}
              max={3600}
              value={e2bTimeout}
              onChange={(e) => setE2bTimeout(e.target.value)}
              className="rh-input rh-width-full rh-font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="cr-e2b-key" className="block text-sm font-medium">
              E2B API Key{" "}
              {cfg?.secret_keys.includes("api_key") && (
                <span className="font-mono text-ok">(stored)</span>
              )}
            </label>
            <input
              id="cr-e2b-key"
              type="password"
              value={e2bApiKey}
              onChange={(e) => setE2bApiKey(e.target.value)}
              placeholder={cfg?.secret_keys.includes("api_key") ? "Leave blank to keep existing" : "e2b_..."}
              className="rh-input rh-width-full rh-font-mono"
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Saving..." : "Save Runner Config"}
        </Button>
        <Button
          type="button"
          onClick={() => void handleValidate()}
          disabled={testing || !cfg?.id}
        >
          <CheckCircle2 className="h-4 w-4 mr-1.5" />
          {testing ? "Validating..." : "Validate Config"}
        </Button>
      </div>
    </form>
  );
}

export function SandboxRunnerPanel() {
  return (
    <FeatureGate feature="gov.custom_sandbox_driver">
      <SandboxRunnerInner />
    </FeatureGate>
  );
}
