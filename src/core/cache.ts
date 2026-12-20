/**
 * Looks `key` up in a bounded cache, building and storing it when missing. With `touch`, a hit
 * moves the entry to the back, so the least recently used is evicted first; without, the oldest
 * built is, which is cheaper for parts looked up thousands of times per sector.
 */
export function remember<K, T>(
  cache: Map<K, T>,
  key: K,
  limit: number,
  build: () => T,
  touch = false
): T {
  const found = cache.get(key);
  if (found !== undefined) {
    if (touch) {
      cache.delete(key);
      cache.set(key, found);
    }
    return found;
  }
  const value = build();
  cache.set(key, value);
  if (cache.size > limit) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return value;
}
