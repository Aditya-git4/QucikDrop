import React from 'react';
import { BeamTransferAnimation } from './motion/BeamTransferAnimation.jsx';

/**
 * Compact inline transfer animation & honest reminder shown only while
 * at least one file transfer is actively running.
 */
export function KeepTabOpenHint({ activeCount = 0, percent = null }) {
  if (!activeCount || activeCount <= 0) return null;

  return (
    <BeamTransferAnimation
      variant="compact"
      activeCount={activeCount}
      percent={percent}
    />
  );
}
