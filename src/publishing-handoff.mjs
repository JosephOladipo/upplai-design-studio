// The sender waits for Publishing to persist and render the media. A DOM event
// alone is synchronous and cannot report failures from its async listener.
export function handoffToPublishing(detail, target = document, { timeoutMs = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timeout = null;
    const settle = callback => value => { if (settled) return; settled = true; if (timeout) clearTimeout(timeout); callback(value); };
    target.dispatchEvent(new CustomEvent('publishing:generated', { detail: { ...detail, completion: { resolve: settle(resolve), reject: settle(reject) } } }));
    if (!settled) timeout = setTimeout(() => settle(reject)(new Error('Publishing did not finish preparing this design. Your original design is unchanged; open Publish and retry, or refresh the page.')), timeoutMs);
  });
}
