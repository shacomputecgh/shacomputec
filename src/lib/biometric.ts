/**
 * Device fingerprint / screen-lock check with WebAuthn.
 * The app never sees or stores fingerprint data. The device checks the finger
 * (or Windows Hello / screen lock) and the app saves only the credential link
 * on this computer and the attendance time in the school record.
 */
const ENROLL_KEY = "sunrise.biometric.v1";

export interface BiometricEnrollment {
  credentialId: string;
  createdAt: string;
}

export interface BiometricSupport {
  supported: boolean;
  reason?: string;
}

export interface BiometricResult {
  ok: boolean;
  error?: string;
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(length));
  crypto.getRandomValues(bytes);
  return bytes;
}

function bytesToB64url(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function utf8Bytes(text: string): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(text);
  const bytes = new Uint8Array(new ArrayBuffer(encoded.length));
  bytes.set(encoded);
  return bytes;
}

function errorName(error: unknown): string {
  if (typeof error === "object" && error !== null && "name" in error) {
    return String((error as { name?: unknown }).name ?? "");
  }
  return "";
}

function friendlyError(error: unknown, action: "enroll" | "verify"): string {
  const name = errorName(error);
  if (name === "NotAllowedError" || name === "AbortError") {
    return action === "enroll"
      ? "Fingerprint setup was cancelled or timed out. Try again."
      : "Fingerprint check was cancelled or timed out. Touch the sensor again.";
  }
  if (name === "InvalidStateError") {
    return "This fingerprint is already set up on this device.";
  }
  if (name === "SecurityError") {
    return "Fingerprint checks are blocked on this address. Use the https site or the installed desktop app.";
  }
  if (name === "NotSupportedError") {
    return "This device cannot use fingerprint or screen-lock checks for the app.";
  }
  if (name === "ConstraintError") {
    return "The fingerprint sensor could not be used. Check that a screen lock or fingerprint is set up on this device.";
  }
  return action === "enroll"
    ? "Fingerprint setup did not finish. Try again."
    : "Fingerprint check did not finish. Try again.";
}

function readEnrollments(): Record<string, BiometricEnrollment> {
  try {
    const raw = localStorage.getItem(ENROLL_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, BiometricEnrollment>) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeEnrollments(all: Record<string, BiometricEnrollment>): void {
  localStorage.setItem(ENROLL_KEY, JSON.stringify(all));
}

export function getBiometricEnrollment(teacherId: string): BiometricEnrollment | null {
  const found = readEnrollments()[teacherId];
  return found?.credentialId ? found : null;
}

/** Remove only the app's link to the device credential. The device may still keep the passkey. */
export function removeBiometricEnrollment(teacherId: string): void {
  const all = readEnrollments();
  delete all[teacherId];
  writeEnrollments(all);
}

/** True for a numeric address such as 127.0.0.1 or [::1]. The device blocks fingerprint checks on these. */
function isIpHost(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":");
}

/** Check that this browser/app and device can ask for a fingerprint or screen lock. */
export async function getBiometricSupport(): Promise<BiometricSupport> {
  if (
    typeof window === "undefined" ||
    typeof navigator === "undefined" ||
    !navigator.credentials ||
    !window.PublicKeyCredential
  ) {
    return { supported: false, reason: "This browser does not support fingerprint or device screen-lock checks." };
  }
  if (window.isSecureContext === false) {
    return { supported: false, reason: "Fingerprint checks need the https site or the installed desktop app." };
  }
  if (isIpHost(window.location.hostname)) {
    return {
      supported: false,
      reason: "Fingerprint checks need the https site or the installed desktop app. Open the web link or the desktop shortcut instead of a number address.",
    };
  }
  try {
    const available = await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (!available) {
      return {
        supported: false,
        reason: "This device has no fingerprint sensor or screen lock ready. Set up Windows Hello or a screen lock, then try again.",
      };
    }
  } catch {
    return { supported: false, reason: "The app could not check for a fingerprint sensor on this device." };
  }
  return { supported: true };
}

/** Ask the device to set up a fingerprint / screen-lock credential for this teacher. */
export async function enrollFingerprint(teacherId: string, displayName: string, accountName: string): Promise<BiometricResult> {
  if (typeof window === "undefined" || !window.PublicKeyCredential || !navigator.credentials) {
    return { ok: false, error: "This browser does not support fingerprint or device screen-lock checks." };
  }
  try {
    const credential = await navigator.credentials.create({
      publicKey: {
        challenge: randomBytes(32),
        rp: { name: "SkulFlow by shacomputec" },
        user: {
          id: utf8Bytes(teacherId),
          name: accountName || teacherId,
          displayName: displayName || teacherId,
        },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          residentKey: "required",
          userVerification: "required",
        },
        timeout: 60000,
        attestation: "none",
      },
    });
    if (!credential || credential.type !== "public-key") {
      return { ok: false, error: "Fingerprint setup did not finish. Try again." };
    }
    const rawId = (credential as PublicKeyCredential).rawId;
    const all = readEnrollments();
    all[teacherId] = { credentialId: bytesToB64url(rawId), createdAt: new Date().toISOString() };
    writeEnrollments(all);
    return { ok: true };
  } catch (error) {
    if (errorName(error) === "InvalidStateError") {
      // The device already holds a passkey for this teacher, but the app lost its
      // local link to it (for example, after the browser data was cleared).
      // Ask the device for the passkey and link it again.
      try {
        const existing = await navigator.credentials.get({
          publicKey: { challenge: randomBytes(32), timeout: 60000, userVerification: "required" },
        });
        if (existing && existing.type === "public-key") {
          const credential = existing as PublicKeyCredential;
          const response = credential.response as AuthenticatorAssertionResponse | undefined;
          const handle = response && "userHandle" in response ? response.userHandle : null;
          if (handle && handle.byteLength > 0 && new TextDecoder().decode(handle) !== teacherId) {
            return { ok: false, error: "This device holds a fingerprint for another teacher. Remove it from the device settings, then try again." };
          }
          const all = readEnrollments();
          all[teacherId] = { credentialId: bytesToB64url(credential.rawId), createdAt: new Date().toISOString() };
          writeEnrollments(all);
          return { ok: true };
        }
        return { ok: false, error: "Fingerprint setup did not finish. Try again." };
      } catch (inner) {
        return { ok: false, error: friendlyError(inner, "enroll") };
      }
    }
    return { ok: false, error: friendlyError(error, "enroll") };
  }
}

/** Ask the device to check the teacher's fingerprint / screen lock before a time is saved. */
export async function verifyFingerprint(teacherId: string): Promise<BiometricResult> {
  if (typeof window === "undefined" || !window.PublicKeyCredential || !navigator.credentials) {
    return { ok: false, error: "This browser does not support fingerprint or device screen-lock checks." };
  }
  const enrollment = getBiometricEnrollment(teacherId);
  try {
    const publicKey: PublicKeyCredentialRequestOptions = {
      challenge: randomBytes(32),
      timeout: 60000,
      userVerification: "required",
    };
    if (enrollment) {
      publicKey.allowCredentials = [
        {
          type: "public-key",
          id: b64urlToBytes(enrollment.credentialId),
          transports: ["internal"],
        },
      ];
    }
    const assertion = await navigator.credentials.get({ publicKey });
    if (!assertion || assertion.type !== "public-key") {
      return { ok: false, error: "Fingerprint check did not finish. Try again." };
    }
    const response = (assertion as PublicKeyCredential).response as AuthenticatorAssertionResponse | undefined;
    const userHandle = response && "userHandle" in response ? response.userHandle : null;
    if (userHandle && userHandle.byteLength > 0) {
      const owner = new TextDecoder().decode(userHandle);
      if (owner !== teacherId) {
        return { ok: false, error: "This fingerprint is set up for another teacher on this device." };
      }
    } else if (!enrollment) {
      return { ok: false, error: "No fingerprint is set up for you on this device. Press Set up fingerprint first." };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: friendlyError(error, "verify") };
  }
}
