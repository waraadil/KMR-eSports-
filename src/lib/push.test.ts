import { describe, it, expect, afterEach } from "vitest";
import { pushEnabled, buildFcmMessage, classifyFcmFailure } from "./push";

afterEach(() => {
  delete process.env.FCM_SERVICE_ACCOUNT;
});

describe("pushEnabled", () => {
  it("is off until a service account is configured", () => {
    delete process.env.FCM_SERVICE_ACCOUNT;
    expect(pushEnabled()).toBe(false);
  });

  it("is off for malformed credentials instead of throwing later", () => {
    process.env.FCM_SERVICE_ACCOUNT = "{not json";
    expect(pushEnabled()).toBe(false);
    process.env.FCM_SERVICE_ACCOUNT = JSON.stringify({ project_id: "p" }); // incomplete
    expect(pushEnabled()).toBe(false);
  });

  it("is on with a complete service account", () => {
    process.env.FCM_SERVICE_ACCOUNT = JSON.stringify({
      project_id: "kmr-123",
      client_email: "firebase-adminsdk@kmr-123.iam.gserviceaccount.com",
      private_key: "-----BEGIN KEY-----\nfake\n-----END KEY-----",
    });
    expect(pushEnabled()).toBe(true);
  });
});

describe("buildFcmMessage", () => {
  it("builds an HTTP v1 body with notification and high-priority Android", () => {
    const msg = buildFcmMessage("tok_abc", { title: "Match live", body: "Booyah time", data: { kind: "match" } });
    expect(msg.message.token).toBe("tok_abc");
    expect(msg.message.notification).toEqual({ title: "Match live", body: "Booyah time" });
    expect(msg.message.data).toEqual({ kind: "match" });
    expect(msg.message.android.priority).toBe("high");
  });

  it("omits data when none is given (FCM rejects non-string values anyway)", () => {
    const msg = buildFcmMessage("tok_abc", { title: "Hi", body: "There" });
    expect("data" in msg.message).toBe(false);
  });

  it("targets the channel the Android shell creates, or the tray drops it", () => {
    const msg = buildFcmMessage("tok_abc", { title: "Hi", body: "There" });
    expect(msg.message.android.notification.channel_id).toBe("kmr_updates");
  });
});

describe("classifyFcmFailure", () => {
  it("prunes tokens FCM reports as gone", () => {
    expect(classifyFcmFailure("NOT_FOUND", "Requested entity was not found.")).toBe("prune");
    expect(classifyFcmFailure("UNREGISTERED", "")).toBe("prune");
    expect(classifyFcmFailure("INVALID_ARGUMENT", "The registration token is not valid")).toBe("prune");
  });

  it("keeps tokens on transient or unrelated errors", () => {
    expect(classifyFcmFailure("INTERNAL", "Internal error")).toBe("retry");
    expect(classifyFcmFailure("UNAVAILABLE", "try again")).toBe("retry");
    expect(classifyFcmFailure("", "quota exceeded")).toBe("retry");
  });
});
