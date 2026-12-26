/* Security keys and passkeys, for signing in and for adding one to an account. */
const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const text = (b: ArrayBuffer | null | undefined) =>
  btoa(String.fromCharCode(...new Uint8Array(b ?? new ArrayBuffer(0))));
export const canUseKeys = () => typeof PublicKeyCredential !== 'undefined' && !!navigator.credentials;

function why(e: unknown): never {
  const name = (e as Error)?.name;
  if (name === 'NotAllowedError' || name === 'AbortError')
    throw new Error('The security key was not used. Try again, and touch the key when it blinks.');
  if (name === 'InvalidStateError') throw new Error('This security key is already on the account.');
  if (name === 'SecurityError') throw new Error('Security keys only work on the server address they were added on.');
  throw new Error((e as Error)?.message || 'The security key could not be used.');
}
interface Ask {
  keyIds?: string[];
  timeout?: number;
  challenge: string;
  userVerification?: UserVerificationRequirement;
}
/** Signs the server's challenge. Gives back what the sign-in form sends. */
export async function askKey(challenge: unknown, signal?: AbortSignal): Promise<string> {
  const c = challenge as Ask;
  const got = (await navigator.credentials
    .get({
      signal,
      publicKey: {
        challenge: bytes(c.challenge),
        timeout: c.timeout ?? 60000,
        userVerification: c.userVerification,
        allowCredentials: (c.keyIds ?? []).map(id => ({
          id: bytes(id),
          type: 'public-key',
          transports: ['usb', 'ble', 'nfc', 'internal', 'hybrid'],
        })),
      },
    })
    .catch(why)) as PublicKeyCredential | null;
  if (!got) throw new Error('The security key was not used.');
  const r = got.response as AuthenticatorAssertionResponse;
  return JSON.stringify({
    id: text(got.rawId),
    clientDataJSON: text(r.clientDataJSON),
    userHandle: text(r.userHandle),
    signature: text(r.signature),
    authenticatorData: text(r.authenticatorData),
  });
}
/** Makes a new key on the device for the server's request. */
export async function makeKey(request: any): Promise<unknown> {
  // The server puts userVerification at the top, where browsers do not look for it.
  const { userVerification, ...rest } = request,
    publicKey: PublicKeyCredentialCreationOptions = {
      ...rest,
      ...(userVerification ? { authenticatorSelection: { ...request.authenticatorSelection, userVerification } } : {}),
      challenge: bytes(request.challenge),
      user: { ...request.user, id: bytes(request.user.id) },
      ...(request.excludeCredentials
        ? { excludeCredentials: request.excludeCredentials.map((k: { id: string }) => ({ ...k, id: bytes(k.id) })) }
        : {}),
    };
  const got = (await navigator.credentials.create({ publicKey }).catch(why)) as PublicKeyCredential | null;
  if (!got) throw new Error('No security key was added.');
  const r = got.response as AuthenticatorAttestationResponse;
  return {
    rawId: text(got.rawId),
    response: { attestationObject: text(r.attestationObject), clientDataJSON: text(r.clientDataJSON) },
    type: got.type,
  };
}
