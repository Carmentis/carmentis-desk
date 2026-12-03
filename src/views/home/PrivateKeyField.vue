<script setup lang="ts">
import { computed, watch } from 'vue';
import { computedAsync } from '@vueuse/core';
import Password from 'primevue/password';
import Select from 'primevue/select';
import StatusBadge from '../../components/ui/StatusBadge.vue';
import FieldNameAndDescription from '../../components/utils/FieldNameAndDescription.vue';
import { analyzeNativePrivateKey, isEncodedPrivateKey } from '../../utils/nativePrivateKey.ts';
import { SIGNATURE_SCHEME_OPTIONS } from '../../composables/useWalletCreationWizard.ts';

/**
 * A native Carmentis private signature key, pasted either encoded (`sig:<scheme>:sk:<hex>`, or the former
 * `SIG:<SCHEME>:SK{<hex>}`) or as bare hexadecimal, in which case its signature algorithm is asked.
 */
const model = defineModel<string>({ default: '' });
/** True once the key is one the wallet can sign with. */
const valid = defineModel<boolean>('valid', { default: false });
/** Signature algorithm used to read a bare hexadecimal key. */
const schemeId = defineModel<number>('schemeId', { required: true });
/** Name of the signature algorithm of the decoded key. */
const schemeLabel = defineModel<string>('schemeLabel', { default: '' });

const analysis = computedAsync(() => analyzeNativePrivateKey(model.value, schemeId.value), null);
watch(analysis, (result) => {
    valid.value = result?.ok === true;
    schemeLabel.value = result?.ok ? result.schemeLabel : '';
}, { immediate: true });

// a bare key does not say which algorithm it belongs to
const needsScheme = computed(() => model.value.trim() !== '' && !isEncodedPrivateKey(model.value));
</script>

<template>
    <div class="space-y-5">
        <div class="space-y-2">
            <FieldNameAndDescription
                name="Private key"
                description="Paste the key as sig:<algorithm>:sk:<hex>, in the former SIG:<ALGORITHM>:SK{<hex>} format, or as 32 bytes in hexadecimal."
                input-id="private-key"
                required
            />
            <Password
                v-model="model"
                input-id="private-key"
                :input-props="{ autocomplete: 'off', spellcheck: false, autocapitalize: 'off' }"
                :input-class="'font-mono'"
                placeholder="sig:secp256k1:sk:…"
                :feedback="false"
                :invalid="analysis?.ok === false"
                toggleMask
                fluid
            />

            <!-- What it is: not secret, so shown even when the key is hidden -->
            <div v-if="analysis?.ok" class="flex flex-wrap gap-2">
                <StatusBadge tone="success" :label="analysis.schemeLabel" icon="pi-check-circle" />
            </div>
            <p v-if="analysis?.ok" class="break-all font-mono text-xs text-fg-muted">
                Public key: {{ analysis.encodedPublicKey }}
            </p>
            <p v-else-if="analysis?.ok === false" role="alert" class="flex items-start gap-2 text-sm text-danger">
                <i class="pi pi-exclamation-circle mt-0.5" aria-hidden="true" />
                {{ analysis.error }}
            </p>
        </div>

        <div v-if="needsScheme">
            <FieldNameAndDescription
                name="Signature algorithm"
                description="A hexadecimal key does not say which algorithm it belongs to: choose the one it was generated for."
                input-id="private-key-scheme"
            />
            <Select
                v-model="schemeId"
                input-id="private-key-scheme"
                :options="SIGNATURE_SCHEME_OPTIONS"
                optionLabel="label"
                optionValue="value"
                fluid
            />
        </div>

        <p class="flex items-start gap-2 text-sm text-fg-muted">
            <i class="pi pi-info-circle mt-0.5" aria-hidden="true" />
            Check that the public key above is the one you expect. Keep a safe backup of the private key:
            this wallet cannot be exported to a wallet file.
        </p>
    </div>
</template>
