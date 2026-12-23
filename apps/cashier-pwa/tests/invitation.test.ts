import { describe, expect, test } from "bun:test";
import { parseInvitation } from "../src/invitation";
const token = "a".repeat(64);
const member = `https://gymm-member-frontend.vercel.app/invitation#${new URLSearchParams({token,login:"+254712345678",role:"MEMBER"})}`;
const cashier = `https://gym-cashier.vercel.app/invitation#${new URLSearchParams({token,login:"+254712345679",role:"CASHIER"})}`;
describe("QR invitation parsing", () => {
 test("accepts the correct role and preserves phone and secret", () => {
  expect(parseInvitation(member,"MEMBER")).toEqual({token,login:"+254712345678",role:"MEMBER"});
  expect(parseInvitation(cashier,"CASHIER").login).toBe("+254712345679");
 });
 test("rejects wrong roles, attendance tokens and broken codes", () => {
  expect(()=>parseInvitation(cashier,"MEMBER")).toThrow();
  expect(()=>parseInvitation(member,"CASHIER")).toThrow();
  expect(()=>parseInvitation(token,"MEMBER")).toThrow();
  expect(()=>parseInvitation(member.replace("role=MEMBER","role=CASHIER"),"MEMBER")).toThrow();
  expect(()=>parseInvitation(member.replace(token,"short"),"MEMBER")).toThrow();
  expect(()=>parseInvitation(member.replace("/invitation#","/check-in#"),"MEMBER")).toThrow();
 });
});

test("reads legacy QR fragments without depending on the base URL or role field", () => {
 const data = new URLSearchParams({token, login:"+251912345678"});
 for (const base of ["http://localhost:4174", "https://old.example.com"]) {
  for (const role of ["MEMBER", "CASHIER"] as const) {
   expect(parseInvitation(base + "/invitation#" + data, role)).toEqual({token, login:"+251912345678", role});
  }
 }
});
