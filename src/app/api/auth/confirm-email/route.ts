import { NextRequest, NextResponse } from 'next/server';

import { forwardAuth } from '@/src/lib/server/auth-response';

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  // Next can normalize the hostname in nextUrl (for example, 127.0.0.1 to
  // localhost). Compare against the host the browser actually requested.
  const host = request.headers.get('host') ?? request.nextUrl.host;
  const originHost = origin && URL.canParse(origin) ? new URL(origin).host : undefined;
  if (origin && originHost !== host) {
    return NextResponse.json({ error: { message: 'Cross-origin request rejected.' } }, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  if (typeof body?.tokenHash !== 'string' || !body.tokenHash || body.tokenHash.length > 128) {
    return NextResponse.json({ error: { message: 'The confirmation link is incomplete.' } }, { status: 400 });
  }
  return forwardAuth('/auth/vendor/confirm-email', { tokenHash: body.tokenHash });
}
