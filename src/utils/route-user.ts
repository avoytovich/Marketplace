import type { NextRequest } from 'next/server';

export function getRouteUserId(request: NextRequest): number | null {
  const value = request.headers.get('user-id');
  if (!value || !/^\d+$/.test(value)) return null;

  const userId = Number(value);
  return Number.isSafeInteger(userId) && userId > 0 ? userId : null;
}

export function getRouteUserRole(request: NextRequest): string | null {
  const role = request.headers.get('user-role');
  return role && /^[a-z]+$/.test(role) ? role : null;
}
