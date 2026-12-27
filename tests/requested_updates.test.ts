import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createServerApp } from '../src/server/app.ts';
import { calculateStandardSipOrLumpsum } from '../src/lib/standardSip.ts';
import { buildWhatsAppClickToChatUrl } from '../src/lib/whatsappTemplates.ts';

async function startCommonLoginServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iyojana-common-login-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const { app, db } = createServerApp({
    dbPath,
    seedDemo: false,
    requireCommonLogin: true,
  });
  const server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const addr = server.address() as { port: number };
  return {
    baseUrl: `http://127.0.0.1:${addr.port}`,
    async close() {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

test('Common login (IYOJANA / IYOJANA123) enforces auth and unlocks protected routes', async () => {
  const srv = await startCommonLoginServer();
  try {
    // 1. Auth status confirms common login lock is active
    const statusRes = await fetch(`${srv.baseUrl}/api/auth/status`);
    assert.equal(statusRes.status, 200);
    const status = (await statusRes.json()) as {
      authLocked: boolean;
      commonLoginEnabled: boolean;
      needsSetup: boolean;
    };
    assert.equal(status.authLocked, true);
    assert.equal(status.commonLoginEnabled, true);
    assert.equal(status.needsSetup, false);

    // 2. Passwordless session endpoints and protected APIs are blocked
    const getSessRes = await fetch(`${srv.baseUrl}/api/session`);
    assert.equal(getSessRes.status, 401);

    const postSessRes = await fetch(`${srv.baseUrl}/api/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ employeeId: 'EMP-08' }),
    });
    assert.equal(postSessRes.status, 401);

    const stateUnauthRes = await fetch(`${srv.baseUrl}/api/state`);
    assert.equal(stateUnauthRes.status, 401);

    // 3. Invalid username or password rejected
    const badUserRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'WRONG', password: 'IYOJANA123' }),
    });
    assert.equal(badUserRes.status, 401);

    const badPassRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'IYOJANA', password: 'WRONG' }),
    });
    assert.equal(badPassRes.status, 401);

    // 4. Valid common login succeeds (case-insensitive username) and grants Bearer token
    const okRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: '  iyojana ', password: 'IYOJANA123' }),
    });
    assert.equal(okRes.status, 200);
    const okData = (await okRes.json()) as {
      token: string;
      actor: { employeeId: string; accessRole: string };
    };
    assert.ok(okData.token);
    assert.equal(okData.actor.employeeId, 'EMP-08');
    assert.equal(okData.actor.accessRole, 'Admin');

    // 5. Protected state loads cleanly with token
    const stateRes = await fetch(`${srv.baseUrl}/api/state`, {
      headers: { Authorization: `Bearer ${okData.token}` },
    });
    assert.equal(stateRes.status, 200);

    // 6. Choosing a specific team member at login works cleanly
    const rmRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'IYOJANA', password: 'IYOJANA123', employeeId: 'EMP-04' }),
    });
    assert.equal(rmRes.status, 200);
    const rmData = (await rmRes.json()) as { actor: { employeeId: string; name: string } };
    assert.equal(rmData.actor.employeeId, 'EMP-04');
    assert.equal(rmData.actor.name, 'Devashree Naik');

    // 7. Environment password override takes precedence over default
    const prevEnv = process.env.CRM_LOGIN_PASSWORD;
    try {
      process.env.CRM_LOGIN_PASSWORD = 'CUSTOM_TEST_PASSWORD';
      const oldPwRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'IYOJANA', password: 'IYOJANA123' }),
      });
      assert.equal(oldPwRes.status, 401);

      const newPwRes = await fetch(`${srv.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'IYOJANA', password: 'CUSTOM_TEST_PASSWORD' }),
      });
      assert.equal(newPwRes.status, 200);
    } finally {
      if (prevEnv === undefined) delete process.env.CRM_LOGIN_PASSWORD;
      else process.env.CRM_LOGIN_PASSWORD = prevEnv;
    }
  } finally {
    await srv.close();
  }
});

test('Standard SIP & Lumpsum calculator matches Google / Groww formulas', () => {
  // ₹10,000/mo @ 12% p.a. for 10 years
  const sip10 = calculateStandardSipOrLumpsum({
    mode: 'sip',
    amount: 10000,
    annualReturnPct: 12,
    years: 10,
  });
  assert.equal(sip10.investedAmount, 1200000);
  assert.equal(sip10.totalValue, 2323391);
  assert.equal(sip10.estimatedReturns, 1123391);
  assert.equal(sip10.rows.length, 10);

  // ₹25,000/mo @ 12% p.a. for 15 years
  const sip15 = calculateStandardSipOrLumpsum({
    mode: 'sip',
    amount: 25000,
    annualReturnPct: 12,
    years: 15,
  });
  assert.equal(sip15.investedAmount, 4500000);
  assert.equal(sip15.totalValue, 12614400);

  // Step-up SIP grows higher than flat SIP
  const stepUp = calculateStandardSipOrLumpsum({
    mode: 'sip',
    amount: 10000,
    annualReturnPct: 12,
    years: 10,
    stepUpPct: 10,
  });
  assert.ok(stepUp.investedAmount > sip10.investedAmount);
  assert.ok(stepUp.totalValue > sip10.totalValue);

  // Lumpsum ₹1,00,000 @ 12% p.a. for 10 years
  const lump = calculateStandardSipOrLumpsum({
    mode: 'lumpsum',
    amount: 100000,
    annualReturnPct: 12,
    years: 10,
  });
  assert.equal(lump.investedAmount, 100000);
  assert.equal(lump.totalValue, 310585);
  assert.equal(lump.estimatedReturns, 210585);

  // 0% return safety check
  const zero = calculateStandardSipOrLumpsum({
    mode: 'sip',
    amount: 5000,
    annualReturnPct: 0,
    years: 3,
  });
  assert.equal(zero.investedAmount, 180000);
  assert.equal(zero.estimatedReturns, 0);
  assert.equal(zero.totalValue, 180000);
});

test('Client Profile WhatsApp Click-to-Chat URL handles Indian numbers cleanly', () => {
  const url = buildWhatsAppClickToChatUrl('9876543210', 'Hello from iYojana CRM');
  assert.ok(url);
  assert.ok(url!.startsWith('https://wa.me/919876543210?text='));
  assert.equal(buildWhatsAppClickToChatUrl('', 'Hello'), null);
});
