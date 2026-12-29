import { NextRequest, NextResponse } from 'next/server';
import { ObjectId } from 'mongodb';
import { getAdminFromRequest } from './admin-auth';
import { requireSameOrigin } from './csrf';

export async function authorizeAdmin(request: NextRequest, mutation = false) {
  if (mutation && !requireSameOrigin(request)) return { admin: null, response: NextResponse.json({ error: 'Cross-origin request rejected.' }, { status: 403 }) };
  const admin = await getAdminFromRequest(request);
  if (!admin) return { admin: null, response: NextResponse.json({ error: 'Authentication required.' }, { status: 401 }) };
  return { admin, response: null };
}

export function parseObjectId(value: string) {
  return /^[a-f\d]{24}$/i.test(value) ? new ObjectId(value) : null;
}

export function pagination(url: URL) {
  const page = Math.max(1, Math.min(10000, Number.parseInt(url.searchParams.get('page') || '1', 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(url.searchParams.get('limit') || '20', 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
}

export async function readJson(request: Request) {
  return request.json().catch(() => null) as Promise<Record<string, unknown> | null>;
}

export function invalid(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export function badRequestId() {
  return invalid('Record not found.', 404);
}
