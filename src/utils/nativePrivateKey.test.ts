import { describe, expect, it } from 'vitest';
import {
    CryptoEncoderFactory,
    MLDSA65HCVSignatureEncoder,
    MLDSA65PrivateSignatureKey,
    Secp256k1HCVSignatureEncoder,
    Secp256k1PrivateSignatureKey,
    SignatureSchemeId,
} from '@cmts-dev/carmentis-sdk-core';
import { analyzeNativePrivateKey, decodeNativePrivateKey, encodeNativePrivateKey } from './nativePrivateKey.ts';

const encoder = CryptoEncoderFactory.defaultStringSignatureEncoder();

async function secp256k1Key() {
    const sk = Secp256k1PrivateSignatureKey.gen();
    const encoded = await encoder.encodePrivateKey(sk);
    return { sk, encoded, hex: encoded.split(':').pop()!, pk: await encoder.encodePublicKey(await sk.getPublicKey()) };
}

describe('analyzeNativePrivateKey', () => {
    it('returns null for an empty text', async () => {
        expect(await analyzeNativePrivateKey('  ', SignatureSchemeId.SECP256K1)).toBeNull();
    });

    it('reads the scheme from an encoded key, ignoring the chosen one', async () => {
        const { encoded, pk } = await secp256k1Key();
        const result = await analyzeNativePrivateKey(encoded, SignatureSchemeId.ML_DSA_65);
        expect(result).toMatchObject({ ok: true, prefixed: true, schemeId: SignatureSchemeId.SECP256K1, encodedPrivateKey: encoded, encodedPublicKey: pk });
    });

    it('accepts an encoded key in upper case', async () => {
        const { encoded, pk } = await secp256k1Key();
        const result = await analyzeNativePrivateKey(encoded.toUpperCase(), SignatureSchemeId.SECP256K1);
        expect(result).toMatchObject({ ok: true, encodedPrivateKey: encoded, encodedPublicKey: pk });
    });

    it('reads an ML-DSA-65 encoded key', async () => {
        const encoded = await encoder.encodePrivateKey(await MLDSA65PrivateSignatureKey.gen());
        const result = await analyzeNativePrivateKey(encoded, SignatureSchemeId.SECP256K1);
        expect(result).toMatchObject({ ok: true, schemeId: SignatureSchemeId.ML_DSA_65, encodedPrivateKey: encoded });
    });

    it.each([
        ['as produced by the SDK', (key: string) => key],
        ['in lower case', (key: string) => key.toLowerCase()],
        ['with an upper-case value', (key: string) => key.toUpperCase()],
    ])('reads a Secp256k1 key in the former SIG:<SCHEME>:SK{<hex>} format, %s', async (_, format) => {
        const { sk, encoded, pk } = await secp256k1Key();
        const legacy = await new Secp256k1HCVSignatureEncoder().encodePrivateKey(sk);
        expect(legacy).toMatch(/^SIG:SECP256K1:SK\{[0-9a-f]+\}$/);
        const result = await analyzeNativePrivateKey(format(legacy), SignatureSchemeId.ML_DSA_65);
        // stored in the current encoding: the same wallet as when the current form is imported
        expect(result).toMatchObject({ ok: true, prefixed: true, schemeId: SignatureSchemeId.SECP256K1, encodedPrivateKey: encoded, encodedPublicKey: pk });
    });

    it('reads an ML-DSA-65 key in the former format', async () => {
        const ml = await MLDSA65PrivateSignatureKey.gen();
        const legacy = await new MLDSA65HCVSignatureEncoder().encodePrivateKey(ml);
        const result = await analyzeNativePrivateKey(legacy, SignatureSchemeId.SECP256K1);
        expect(result).toMatchObject({ ok: true, schemeId: SignatureSchemeId.ML_DSA_65, encodedPrivateKey: await encoder.encodePrivateKey(ml) });
    });

    it.each([
        ['bare', (hex: string) => hex],
        ['0x-prefixed', (hex: string) => `0x${hex}`],
        ['surrounded by spaces', (hex: string) => `  ${hex}\n`],
    ])('reads a %s hexadecimal key with the chosen scheme', async (_, format) => {
        const { encoded, hex, pk } = await secp256k1Key();
        const result = await analyzeNativePrivateKey(format(hex), SignatureSchemeId.SECP256K1);
        expect(result).toMatchObject({ ok: true, prefixed: false, encodedPrivateKey: encoded, encodedPublicKey: pk });
    });

    it.each([
        ['not hexadecimal', 'zz'],
        ['too short', 'abcd'],
        ['out of the Secp256k1 range', 'f'.repeat(64)],
        ['an encoded key of the wrong length', 'sig:secp256k1:sk:abcd'],
        ['an unknown scheme', `sig:unknown:sk:${'1'.repeat(64)}`],
        ['in the former format with a wrong length', 'SIG:SECP256K1:SK{abcd}'],
        ['in the former format with an unknown scheme', `SIG:UNKNOWN:SK{${'1'.repeat(64)}}`],
    ])('rejects a key %s', async (_, text) => {
        const result = await analyzeNativePrivateKey(text, SignatureSchemeId.SECP256K1);
        expect(result?.ok).toBe(false);
    });
});

describe('stored private key', () => {
    it('signs for the original public key once stored and decoded back', async () => {
        const { sk, encoded, hex } = await secp256k1Key();
        const stored = await encodeNativePrivateKey(await decodeNativePrivateKey(`0x${hex}`, SignatureSchemeId.SECP256K1));
        expect(stored).toBe(encoded);

        const restored = await decodeNativePrivateKey(stored, SignatureSchemeId.ML_DSA_65);
        const message = new TextEncoder().encode('Hello world!');
        expect(await (await sk.getPublicKey()).verify(message, await restored.sign(message))).toBe(true);
    });
});
