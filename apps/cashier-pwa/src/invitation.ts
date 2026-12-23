export type InvitationRole = "MEMBER" | "CASHIER";
export type Invitation = { token: string; login: string; role: InvitationRole };
export function parseInvitation(value: string, expectedRole: InvitationRole, _currentOrigin?: string): Invitation {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error("This is not a gym invitation QR code."); }
  const data = new URLSearchParams(url.hash.slice(1));
  if (!/^https?:$/.test(url.protocol) || url.username || url.password ||
      !/^\/invitation\/?$/.test(url.pathname))
    throw new Error("Scan a valid gym invitation QR code.");
  const role = data.get("role");
  if (role !== null && role !== expectedRole) throw new Error(`This is not a ${expectedRole.toLowerCase()} invitation.`);
  const token = data.get("token") || "";
  const login = data.get("login") || "";
  if (!/^[A-Za-z0-9_-]{32,256}$/.test(token) || !/^\+[1-9]\d{7,14}$/.test(login))
    throw new Error("The invitation QR code is incomplete or invalid. Ask your gym for a new one.");
  return {token, login, role: expectedRole};
}
export function invitationFromLocation(role: InvitationRole): Invitation | null {
  if (!window.location.hash) return null;
  try { return parseInvitation(window.location.href, role, window.location.origin); } catch { return null; }
}
