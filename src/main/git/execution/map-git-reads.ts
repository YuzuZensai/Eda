export async function mapGitReads<T, R>(
  items: readonly T[],
  read: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  const pending = items.entries();
  let failed = false;

  const worker = async () => {
    for (const [index, item] of pending) {
      if (failed) return;

      results[index] = await read(item);
    }
  };

  try {
    await Promise.all(Array.from({ length: Math.min(4, items.length) }, worker));
  } catch (error) {
    failed = true;
    throw error;
  }

  return results;
}
