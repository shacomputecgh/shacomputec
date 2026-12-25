import type { PayrollMomoNetwork } from "./types";
import { roundMoney } from "./payroll";

/** Paystack bank codes for Ghana mobile money accounts. */
export const PAYSTACK_MOMO_CODES: Record<PayrollMomoNetwork, string> = {
  "MTN MoMo": "MTN",
  "Telecel Cash": "VOD",
  "AT Money": "ATL",
};

export interface PaystackTransferResult {
  status: "success" | "pending" | "otp";
  reference: string;
  transferCode: string;
  message: string;
}

async function paystackRequest(
  secretKey: string,
  path: string,
  body: unknown
): Promise<{ status: boolean; message?: string; data?: Record<string, unknown> }> {
  let response: Response;
  try {
    response = await fetch(`https://api.paystack.co${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Cannot reach Paystack. Check your internet connection and try again.");
  }
  const text = await response.text().catch(() => "");
  let parsed: { status?: boolean; message?: string; data?: Record<string, unknown> } | null = null;
  try {
    parsed = JSON.parse(text) as { status?: boolean; message?: string; data?: Record<string, unknown> };
  } catch {
    parsed = null;
  }
  if (!response.ok || !parsed?.status) {
    throw new Error(parsed?.message || `Paystack answered with status ${response.status}.`);
  }
  return { status: true, message: parsed.message, data: parsed.data };
}

function resultFrom(data: Record<string, unknown> | undefined, fallbackRef: string): PaystackTransferResult {
  const tx = data ?? {};
  const status = String(tx.status || "").toLowerCase();
  const reference = String(tx.reference || fallbackRef);
  const transferCode = String(tx.transfer_code || "");
  if (status === "otp") {
    return {
      status: "otp",
      reference,
      transferCode,
      message: "Paystack sent a one-time code (OTP). Enter it below to finish the payment.",
    };
  }
  if (status === "success") {
    return { status: "success", reference, transferCode, message: "Paystack sent the money." };
  }
  if (status === "pending" || status === "processing") {
    return {
      status: "pending",
      reference,
      transferCode,
      message: "Paystack accepted the transfer and is sending the money now.",
    };
  }
  return { status: "pending", reference, transferCode, message: "Paystack accepted the transfer." };
}

/**
 * Send one salary payment to a Ghana Mobile Money number through the school's
 * own Paystack account (Transfers). Uses the school's saved Paystack secret key.
 */
export async function sendPaystackMomo(args: {
  secretKey: string;
  name: string;
  network: PayrollMomoNetwork;
  number: string;
  amountGhs: number;
  reference: string;
  reason?: string;
}): Promise<PaystackTransferResult> {
  const secretKey = args.secretKey.trim();
  if (!secretKey) throw new Error("Add your school Paystack secret key in Settings first.");
  if (!(args.amountGhs > 0)) throw new Error("The net pay must be above zero to send money.");
  const code = PAYSTACK_MOMO_CODES[args.network];
  if (!code) throw new Error("Choose a Mobile Money network.");

  const recipient = await paystackRequest(secretKey, "/transferrecipient", {
    type: "mobile_money",
    name: args.name,
    account_number: args.number,
    bank_code: code,
    currency: "GHS",
    metadata: { purpose: "Staff salary", staff: args.name },
  });
  const recipientCode = String(recipient.data?.recipient_code || "");
  if (!recipientCode) throw new Error("Paystack did not return a mobile money account.");

  const transfer = await paystackRequest(secretKey, "/transfer", {
    source: "balance",
    amount: Math.round(roundMoney(args.amountGhs) * 100),
    recipient: recipientCode,
    reason: args.reason || "Staff salary",
    reference: args.reference,
    currency: "GHS",
  });
  const status = String(transfer.data?.status || "").toLowerCase();
  if (["failed", "abandoned", "reversed"].includes(status)) {
    throw new Error(transfer.message || `Paystack did not send the money (${status}).`);
  }
  return resultFrom(transfer.data, args.reference);
}

/** Finish a Paystack transfer that asked for a one-time code (OTP). */
export async function finishPaystackOtp(args: {
  secretKey: string;
  transferCode: string;
  otp: string;
}): Promise<PaystackTransferResult> {
  const secretKey = args.secretKey.trim();
  const otp = args.otp.trim();
  if (!secretKey) throw new Error("Add your school Paystack secret key in Settings first.");
  if (!args.transferCode) throw new Error("There is no transfer waiting for a code. Start the payment again.");
  if (!otp) throw new Error("Enter the one-time code from Paystack.");
  const response = await paystackRequest(secretKey, "/transfer/finalize_transfer", {
    transfer_code: args.transferCode,
    otp,
  });
  const status = String(response.data?.status || "").toLowerCase();
  if (["failed", "abandoned", "reversed"].includes(status)) {
    throw new Error(response.message || `Paystack did not finish the transfer (${status}).`);
  }
  return resultFrom(response.data, String(response.data?.reference || ""));
}
