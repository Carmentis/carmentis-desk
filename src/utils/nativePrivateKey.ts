import {
    CryptoEncoderFactory,
    MLDSA65PrivateSignatureKey,
    Secp256k1PrivateSignatureKey,
    SignatureSchemeId,
    type PrivateSignatureKey,
} from '@cmts-dev/carmentis-sdk-core';

/** Native signature schemes a wallet can sign with from an imported private key. */
const SUPPORTED_SCHEMES: Record<number, { label: string; fromBytes: (bytes: Uint8Array) => PrivateSignatureKey }> = {
    [SignatureSchemeId.SECP256K1]: {label: 'Secp256k1', fromBytes: (bytes) => new Secp256k1PrivateSignatureKey(bytes)},
    [SignatureSchemeId.ML_DSA_65]: {label: 'MLDSA65', fromBytes: (bytes) => new MLDSA65PrivateSignatureKey(bytes)},
};

/** Size of the raw private key (Secp256k1 scalar, ML-DSA-65 seed). */
const RAW_KEY_LENGTH = 32;

/** Current SDK encoding: `sig:<scheme>:sk:<hex>`, decoded with a lowercase prefix. */
const ENCODED_KEY_PATTERN = /^sig:[a-z0-9_]+:sk:/i;
/** Former SDK encoding (HCV): `SIG:<SCHEME>:SK{<hex>}`, decoded with an uppercase header. */
const LEGACY_ENCODED_KEY_PATTERN = /^sig:[a-z0-9_]+:sk\{.*\}$/i;
const RAW_HEX_PATTERN = /^(0x)?[0-9a-f]+$/i;

export type NativePrivateKeyAnalysis =
    | {
        ok: true;
        /** True when the text names its scheme (`sig:<scheme>:sk:…` or `SIG:<SCHEME>:SK{…}`); otherwise the given scheme was used. */
        prefixed: boolean;
        schemeId: number;
        schemeLabel: string;
        /** The key in its canonical encoding, the one stored in the vault. */
        encodedPrivateKey: string;
        encodedPublicKey: string;
    }
    | { ok: false; prefixed: boolean; error: string };

/** A text that is not shaped like a private key; its message is meant for the user. */
class PrivateKeyFormatError extends Error {}

const hexToBytes = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (byte) => parseInt(byte, 16));

/** True when the text names its signature scheme, so no scheme has to be chosen. */
export function isEncodedPrivateKey(text: string): boolean {
    return normalizeEncodedPrivateKey(text.replace(/\s+/g, '')) !== undefined;
}

/**
 * Puts an encoded key in the case the SDK decoders expect: they match the header case-sensitively.
 * The hexadecimal part is kept as is (it is read in any case). Undefined when the text is not an encoded key.
 */
function normalizeEncodedPrivateKey(compact: string): string | undefined {
    if (LEGACY_ENCODED_KEY_PATTERN.test(compact)) {
        const headerLength = compact.indexOf('{');
        return compact.slice(0, headerLength).toUpperCase() + compact.slice(headerLength);
    }
    if (ENCODED_KEY_PATTERN.test(compact)) {
        const prefixLength = compact.lastIndexOf(':') + 1;
        return compact.slice(0, prefixLength).toLowerCase() + compact.slice(prefixLength);
    }
    return undefined;
}

/**
 * Decodes a native Carmentis private signature key.
 *
 * Accepted forms: the SDK encoding `sig:<scheme>:sk:<hex>`, the former SDK encoding `SIG:<SCHEME>:SK{<hex>}`,
 * or the bare key as 32 bytes in hexadecimal (optionally prefixed by `0x`), read with `schemeId`.
 */
export async function decodeNativePrivateKey(text: string, schemeId: number): Promise<PrivateSignatureKey> {
    const compact = text.replace(/\s+/g, '');
    const encoded = normalizeEncodedPrivateKey(compact);
    let key: PrivateSignatureKey;
    if (encoded) {
        key = await CryptoEncoderFactory.defaultStringSignatureEncoder().decodePrivateKey(encoded);
    } else {
        if (!RAW_HEX_PATTERN.test(compact)) {
            throw new PrivateKeyFormatError('This is not a private key: expected sig:<scheme>:sk:<hex>, SIG:<SCHEME>:SK{<hex>}, or hexadecimal.');
        }
        const hex = compact.replace(/^0x/i, '');
        if (hex.length !== RAW_KEY_LENGTH * 2) {
            throw new PrivateKeyFormatError(`A private key is ${RAW_KEY_LENGTH} bytes (${RAW_KEY_LENGTH * 2} hexadecimal characters): got ${hex.length} characters.`);
        }
        const scheme = SUPPORTED_SCHEMES[schemeId];
        if (!scheme) throw new PrivateKeyFormatError('This signature algorithm is not supported.');
        key = scheme.fromBytes(hexToBytes(hex));
    }
    if (!SUPPORTED_SCHEMES[key.getSignatureSchemeId()]) {
        throw new PrivateKeyFormatError('This signature algorithm cannot be used for a wallet stored on this device.');
    }
    // fails for a value that is not a valid key of the scheme (e.g. out of the Secp256k1 range)
    await key.getPublicKey();
    return key;
}

/** Re-encodes a private key the canonical way (current SDK encoding), to store it. */
export function encodeNativePrivateKey(key: PrivateSignatureKey): Promise<string> {
    return CryptoEncoderFactory.defaultStringSignatureEncoder().encodePrivateKey(key);
}

/**
 * Checks that a text is a native private key the wallet can sign with, and says what it is.
 * Returns `null` for an empty text, which is not an error.
 */
export async function analyzeNativePrivateKey(text: string, schemeId: number): Promise<NativePrivateKeyAnalysis | null> {
    if (!text.trim()) return null;
    const prefixed = isEncodedPrivateKey(text);
    try {
        const key = await decodeNativePrivateKey(text, schemeId);
        const encoder = CryptoEncoderFactory.defaultStringSignatureEncoder();
        const id = key.getSignatureSchemeId();
        return {
            ok: true,
            prefixed,
            schemeId: id,
            schemeLabel: SUPPORTED_SCHEMES[id].label,
            encodedPrivateKey: await encoder.encodePrivateKey(key),
            encodedPublicKey: await encoder.encodePublicKey(await key.getPublicKey()),
        };
    } catch (e) {
        const error = e instanceof PrivateKeyFormatError
            ? e.message
            : `This private key cannot be used: ${e instanceof Error ? e.message : String(e)}`;
        return {ok: false, prefixed, error};
    }
}
