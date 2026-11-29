import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';

const tokenHash = 'a'.repeat(56);

function request(origin = 'https://vendor.example.com') {
  return new NextRequest('https://vendor.example.com/api/auth/confirm-email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ tokenHash }),
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('vendor confirmation proxy', () => {
  it('sets the confirmed session as HTTP-only cookies', async () => {
    const accessToken = ['header', Buffer.from(JSON.stringify({
      app_metadata: { vendor_id: 'vendor-1' },
    })).toString('base64url'), 'signature'].join('.');
    const upstream = vi.fn().mockResolvedValue(Response.json({
      data: { accessToken, refreshToken: 'refresh-token' },
    }));
    vi.stubGlobal('fetch', upstream);

    const response = await POST(request());

    expect(upstream).toHaveBeenCalledWith(expect.stringMatching(/\/auth\/vendor\/confirm-email$/),
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ tokenHash }) }));
    expect(response.cookies.get('md_vendor_access')).toMatchObject({ httpOnly: true, value: accessToken });
    expect(response.cookies.get('md_vendor_refresh')).toMatchObject({ httpOnly: true, value: 'refresh-token' });
    expect(await response.json()).toEqual({ data: { authed: true, vendorId: 'vendor-1', user: null } });
  });

  it('preserves the used-link response without creating a session', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({}, { status: 410 })));

    const response = await POST(request());

    expect(response.status).toBe(410);
    expect(response.cookies.getAll()).toEqual([]);
  });

  it('accepts the same origin when Next normalizes the hostname', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({}, { status: 410 })));
    const normalized = new NextRequest('http://localhost:4381/api/auth/confirm-email', {
      method: 'POST',
      headers: { Host: '127.0.0.1:4381', Origin: 'http://127.0.0.1:4381' },
      body: JSON.stringify({ tokenHash }),
    });

    expect((await POST(normalized)).status).toBe(410);
  });

  it('rejects cross-origin submissions before forwarding', async () => {
    const upstream = vi.fn();
    vi.stubGlobal('fetch', upstream);

    expect((await POST(request('https://other.example.com'))).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });
});
