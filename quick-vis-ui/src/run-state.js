let busy = false;

export function tryAcquireRun() {
  if (busy) return false;
  busy = true;
  return true;
}

export function releaseRun() {
  busy = false;
}
