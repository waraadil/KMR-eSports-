/**
 * UPI deposit details. The receiving address is KMR's own UPI ID (override
 * with NEXT_PUBLIC_DEPOSIT_UPI) and every payment carries a remark like
 * KMRI(500)#A7F2 so a deposit can be matched to its bank entry.
 */
export const DEPOSIT_UPI = process.env.NEXT_PUBLIC_DEPOSIT_UPI || "9797000781@ibl";
export const DEPOSIT_PAYEE_NAME = "KMR eSports";

/** `KMRI(500)#A7F2` — amount in rupees + a short reference. */
export function depositRemark(amountPaise: number, ref: string): string {
  const rupees =
    amountPaise % 100 === 0 ? String(amountPaise / 100) : (amountPaise / 100).toFixed(2);
  return `KMRI(${rupees})#${ref}`;
}

/** Short random reference, generated once per deposit popup. */
export function newRemarkRef(): string {
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}

export type UpiApp = "gpay" | "phonepe" | "paytm" | "any";

export const UPI_APPS: { id: UpiApp; label: string }[] = [
  { id: "gpay", label: "Google Pay" },
  { id: "phonepe", label: "PhonePe" },
  { id: "paytm", label: "Paytm" },
  { id: "any", label: "Other UPI app" },
];

/**
 * UPI payment intent: amount, payee and remark pre-filled. App-specific
 * schemes open that app directly where they're stable; PhonePe uses the
 * standard intent (its custom scheme is unreliable) and "any" shows the
 * system UPI chooser.
 */
export function upiPaymentUri(opts: { app: UpiApp; amountPaise: number; remark: string }): string {
  const query = [
    `pa=${encodeURIComponent(DEPOSIT_UPI)}`,
    `pn=${encodeURIComponent(DEPOSIT_PAYEE_NAME)}`,
    "cu=INR",
    opts.amountPaise > 0 ? `am=${(opts.amountPaise / 100).toFixed(2)}` : "",
    `tn=${encodeURIComponent(opts.remark)}`,
  ]
    .filter(Boolean)
    .join("&");
  const base =
    opts.app === "gpay"
      ? "tez://upi/pay"
      : opts.app === "paytm"
        ? "paytmmp://pay"
        : "upi://pay";
  return `${base}?${query}`;
}
