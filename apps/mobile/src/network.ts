export async function timedFetch(input: string | URL | Request, init?: RequestInit, timeout = 20000) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (init?.signal?.aborted) controller.abort();
  init?.signal?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(cancel, timeout);
  try { return await fetch(input, { ...init, signal: controller.signal }); }
  finally { clearTimeout(timer); init?.signal?.removeEventListener("abort", cancel); }
}
