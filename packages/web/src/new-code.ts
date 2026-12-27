/** Verlorener Anmeldecode: Der Stammtisch gibt gemeinsam einen neuen frei (Regeln und Speicher: server/neuer-code.ts). */
import { type Account, liga, saveAccount } from './account';
import { normServer } from './beta';
import type { CodeStatus, CodeTicket } from './net/new-code-rules';
import { readJson, writeJson } from './storage';

/** Laufende Anfrage auf diesem Gerät. */
export interface PendingCode extends CodeTicket {
  server: string;
  name: string;
}

const KEY = 'doppelkopf.neuer-code.v1';

export function pendingCode(server: string): PendingCode | null {
  const p = readJson<PendingCode>(KEY);
  return typeof p?.ticket === 'string' && typeof p.number === 'string' && typeof p.name === 'string' && p.server === normServer(server) ? p : null;
}

export async function requestCode(server: string, name: string, code: string): Promise<PendingCode> {
  const p = { ...(await liga<CodeTicket>(server, 'code-anfragen', { name, code })), server: normServer(server), name: name.trim() };
  writeJson(KEY, p);
  return p;
}

export const codeStatus = (p: PendingCode) => liga<CodeStatus>(p.server, 'code-stand', { ticket: p.ticket });

export const forgetCode = (): void => writeJson(KEY, null);

export async function withdrawCode(p: PendingCode): Promise<void> {
  await liga(p.server, 'code-zurueckziehen', { ticket: p.ticket });
  forgetCode();
}

/** Neuen Code abholen und hier anmelden. */
export async function claimCode(p: PendingCode): Promise<Account> {
  const a = { ...(await liga<{ id: string; name: string; secret: string }>(p.server, 'code-holen', { ticket: p.ticket })), server: p.server };
  saveAccount(a);
  forgetCode();
  return a;
}
