import { describe, it, expect, beforeEach } from "vitest";
import { paymentMode, mockAuthorize, verifyGatewaySignature, verifyWebhookSignature } from "./payments";

describe("payments", () => {
  beforeEach(() => {
    process.env.AUTH_SECRET = "test-secret";
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
  });

  it("mock mode without keys in non-production", () => {
    expect(paymentMode()).toBe("mock");
  });

  it("razorpay mode with keys", () => {
    process.env.RAZORPAY_KEY_ID = "k";
    process.env.RAZORPAY_KEY_SECRET = "s";
    expect(paymentMode()).toBe("razorpay");
  });

  it("mock signature round-trips", () => {
    const { paymentId, signature } = mockAuthorize("order_mock_x");
    expect(verifyGatewaySignature({ gateway: "mock", orderId: "order_mock_x", paymentId, signature })).toBe(true);
    expect(verifyGatewaySignature({ gateway: "mock", orderId: "order_mock_x", paymentId, signature: "forged" })).toBe(false);
  });

  it("rejects tampered order", () => {
    const { paymentId, signature } = mockAuthorize("order_a");
    expect(verifyGatewaySignature({ gateway: "mock", orderId: "order_b", paymentId, signature })).toBe(false);
  });

  it("webhook needs configured secret", () => {
    expect(verifyWebhookSignature("body", "sig")).toBe(false);
  });
});
