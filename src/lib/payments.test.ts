import { describe, it, expect, beforeEach } from "vitest";
import {
  paymentMode,
  mockAuthorize,
  verifyGatewaySignature,
  verifyWebhookSignature,
  verifyCashfreeWebhookSignature,
} from "./payments";

describe("payments", () => {
  beforeEach(() => {
    process.env.AUTH_SECRET = "test-secret";
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
    delete process.env.CASHFREE_CLIENT_ID;
    delete process.env.CASHFREE_CLIENT_SECRET;
  });

  it("wallet mode without gateway keys (UPI deposits top it up)", () => {
    expect(paymentMode()).toBe("wallet");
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

  it("cashfree mode when only cashfree keys are set", () => {
    process.env.CASHFREE_CLIENT_ID = "id";
    process.env.CASHFREE_CLIENT_SECRET = "secret";
    expect(paymentMode()).toBe("cashfree");
  });

  it("verifies a Cashfree webhook signature (documented vector)", () => {
    const body =
      '{"data":{"order":{"order_id":"order_1234"}},"event_time":"2024-01-15T10:30:05+05:30","type":"PAYMENT_SUCCESS_WEBHOOK"}';
    const ts = "1746427759733";
    const sig = "VmRnF962vy35oJ/V8XkNA7dMNiLmlX3uAbHvd0KZeQU=";
    expect(verifyCashfreeWebhookSignature(body, ts, sig, "cashfree-guide-client-secret")).toBe(true);
    expect(verifyCashfreeWebhookSignature(body, ts, "forged", "cashfree-guide-client-secret")).toBe(false);
    expect(verifyCashfreeWebhookSignature(body, ts, sig, undefined)).toBe(false);
  });

  it("webhook needs configured secret", () => {
    expect(verifyWebhookSignature("body", "sig")).toBe(false);
  });
});
