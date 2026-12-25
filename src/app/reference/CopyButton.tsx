"use client";

import { useState } from "react";
import { Button } from "@repohive/ui-components";

export function CopyButton({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [feedback, setFeedback] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback("Copied");
    } catch {
      setFeedback("Copy failed");
    }
    window.setTimeout(() => setFeedback(""), 1500);
  }
  return (
    <Button className={className} type="button" onClick={copy} aria-label={label + " " + text}>
      {feedback || label}
    </Button>
  );
}

export function DownloadJsonButton({ data, filename, label = "Download JSON" }: { data: unknown; filename: string; label?: string }) {
  function download() {
    const file = new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <Button variant="primary" type="button" onClick={download}>{label}</Button>;
}
