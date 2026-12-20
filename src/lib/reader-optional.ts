export async function loadOptionalReaderData<T>(
  label: string,
  load: () => Promise<T>,
  fallback: T,
): Promise<{ data: T; ok: boolean }> {
  try {
    return { data: await load(), ok: true };
  } catch (error) {
    console.error(`Optional reader query failed: ${label}`, error);
    return { data: fallback, ok: false };
  }
}
