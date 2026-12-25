import { NextRequest, NextResponse } from 'next/server';
import { getAdminFromRequest } from '@/lib/admin-auth';
export async function GET(request: NextRequest) { const admin = await getAdminFromRequest(request); return NextResponse.json({ authenticated: Boolean(admin), user: admin || null }, { status: admin ? 200 : 401, headers: { 'Cache-Control': 'no-store' } }); }
