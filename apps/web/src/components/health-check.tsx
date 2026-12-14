"use client";
import { useState } from "react";
import { getHealth, ApiError } from "@/lib/api-client";
import { Button } from "@/components/ui/button";

/** Phase 1.3 acceptance: one basic API request from the browser. */
export function HealthCheck(): React.JSX.Element {
  const [result, setResult] = useState<string>("Not checked yet.");
  const run = async (): Promise<void> => {
    try {
      const health = await getHealth();
      setResult(`API health: ${health.status} at ${health.timestamp}`);
    } catch (error) {
      setResult(
        error instanceof ApiError
          ? `API error ${error.status} (${error.code}): ${error.message}`
          : "API request failed",
      );
    }
  };
  return (
    <div>
      <Button onClick={() => void run()}>Check API health</Button>
      <p role="status" className="mt-2 text-sm">
        {result}
      </p>
    </div>
  );
}
