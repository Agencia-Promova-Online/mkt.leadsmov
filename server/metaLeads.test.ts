import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildMetaLeadOAuthUrl, callbackUrl, getLeadContact, saveMetaAppCredentials, verifyMetaWebhookSignature } from "./metaLeads";

describe("Meta Leads Ads integration", () => {
  it("builds the server-side OAuth URL with least required lead scopes and CSRF state", () => {
    const result = new URL(buildMetaLeadOAuthUrl("app-123", "https://crm.example/api/meta-leads/oauth/callback", "random-state"));
    expect(result.hostname).toBe("www.facebook.com");
    expect(result.searchParams.get("client_id")).toBe("app-123");
    expect(result.searchParams.get("redirect_uri")).toBe("https://crm.example/api/meta-leads/oauth/callback");
    expect(result.searchParams.get("response_type")).toBe("code");
    expect(result.searchParams.get("state")).toBe("random-state");
    expect(result.searchParams.get("scope")?.split(",")).toContain("leads_retrieval");
    expect(result.searchParams.get("scope")?.split(",")).toContain("pages_manage_metadata");
  });

  it("normalizes Meta field_data into contact details and retains custom answers", () => {
    const contact = getLeadContact([
      { name: "full_name", values: ["Natanael Alves"] },
      { name: "email", values: ["natanael@example.com"] },
      { name: "phone_number", values: ["+55 11 99999-0000"] },
      { name: "interesse", values: ["Imóvel rural"] },
    ]);
    expect(contact).toMatchObject({ name: "Natanael Alves", email: "natanael@example.com", phone: "+55 11 99999-0000" });
    expect(contact.fields.interesse).toBe("Imóvel rural");
  });

  it("accepts a genuine Meta HMAC signature and rejects absent, malformed or altered bodies", () => {
    const secret = "only-a-test-secret";
    const rawBody = Buffer.from('{"object":"page","entry":[]}');
    const signature = `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
    expect(verifyMetaWebhookSignature(rawBody, signature, secret)).toBe(true);
    expect(verifyMetaWebhookSignature(Buffer.from("{}"), signature, secret)).toBe(false);
    expect(verifyMetaWebhookSignature(rawBody, undefined, secret)).toBe(false);
    expect(verifyMetaWebhookSignature(rawBody, "sha256=invalid", secret)).toBe(false);
  });

  it("rejects an incorrect credential-edit password before database persistence", async () => {
    const previous = process.env.META_CREDENTIALS_EDIT_PASSWORD;
    process.env.META_CREDENTIALS_EDIT_PASSWORD = "test-only-admin-password-123";
    try {
      await expect(saveMetaAppCredentials("test-owner", { appId: "123456789", appSecret: "test-only-app-secret-value-123456", editPassword: "wrong-password-value" })).rejects.toThrow("Senha de autorização incorreta.");
    } finally {
      if (previous === undefined) delete process.env.META_CREDENTIALS_EDIT_PASSWORD;
      else process.env.META_CREDENTIALS_EDIT_PASSWORD = previous;
    }
  });

  it("uses the public HTTPS browser origin for the Meta callback and rejects localhost", () => {
    const makeRequest = (headers: Record<string, string>, host: string, secure = false) => ({ headers, secure, get: (name: string) => name.toLowerCase() === "host" ? host : headers[name.toLowerCase()] }) as never;
    expect(callbackUrl(makeRequest({ origin: "https://commandcenter.example" }, "127.0.0.1:3000"))).toBe("https://commandcenter.example/api/meta-leads/oauth/callback");
    expect(() => callbackUrl(makeRequest({ "x-forwarded-proto": "http" }, "127.0.0.1:3000"))).toThrow("origem HTTPS pública");
  });
});
