import React from 'react';
import { MonitorSmartphone } from 'lucide-react';

/**
 * Quiet, honest notice shown only while at least one file transfer is actively running.
 * Reminds desktop and mobile users not to close or background the tab mid-stream.
 */
export function KeepTabOpenHint({ activeCount = 0 }) {
  if (!activeCount || activeCount <= 0) return null;

  return (
    <div className="keep-tab-open-hint" role="status" aria-live="polite">
      <MonitorSmartphone size={14} strokeWidth={2} aria-hidden="true" />
      <span>
        {activeCount === 1
          ? 'Keep this tab open until the transfer finishes.'
          : `Keep this tab open until all ${activeCount} transfers finish.`}
      </span>
    </div>
  );
}
