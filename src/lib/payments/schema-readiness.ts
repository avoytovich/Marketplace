export function isMissingDatabaseSchemaError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return false;
  }

  return error.code === '42703' || error.code === '42P01';
}
