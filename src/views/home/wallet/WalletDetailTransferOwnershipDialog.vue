<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { CryptoEncoderFactory } from "@cmts-dev/carmentis-sdk-core";
import InputText from "primevue/inputtext";
import Message from "primevue/message";
import Button from "primevue/button";
import { useOnChainActions } from "../../../composables/useOnChainActions.ts";
import { useCurrentWallet } from "../../../composables/useCurrentWallet.ts";
import ResponsiveDialog from "../../../components/ui/ResponsiveDialog.vue";
import FieldNameAndDescription from "../../../components/utils/FieldNameAndDescription.vue";

const isOpen = defineModel<boolean>('isOpen', { default: false });

const { transferAccountOwnership } = useOnChainActions();
const { isAccountFoundByPublicKey } = useCurrentWallet();

const newOwnerPublicKey = ref('');
const isTransferring = ref(false);

/**
 * 'empty': nothing typed, 'invalid': not a public key, 'checking': looking the account up,
 * 'used': the key already has an account, 'free': the key can become the owner.
 */
type KeyStatus = 'empty' | 'invalid' | 'checking' | 'used' | 'free';
const keyStatus = ref<KeyStatus>('empty');

watch(newOwnerPublicKey, async (value) => {
    const key = value.trim();
    if (!key) {
        keyStatus.value = 'empty';
        return;
    }
    keyStatus.value = 'checking';
    try {
        const pk = await CryptoEncoderFactory.defaultStringSignatureEncoder().decodePublicKey(key);
        const found = await isAccountFoundByPublicKey(pk);
        if (newOwnerPublicKey.value.trim() !== key) return; // the user kept typing meanwhile
        keyStatus.value = found === undefined ? 'checking' : found ? 'used' : 'free';
    } catch {
        if (newOwnerPublicKey.value.trim() === key) keyStatus.value = 'invalid';
    }
});

// inline validation, shown once the user tried to submit
const submitted = ref(false);
watch(isOpen, (open) => {
    if (!open) return;
    submitted.value = false;
    newOwnerPublicKey.value = '';
    keyStatus.value = 'empty';
});

const publicKeyError = computed(() => {
    if (keyStatus.value === 'invalid') return 'This is not a valid public key.';
    if (keyStatus.value === 'used') return 'This public key is already associated with an account.';
    if (submitted.value && keyStatus.value === 'empty') return "Enter the new owner's public key.";
    return '';
});

async function submit() {
    submitted.value = true;
    if (keyStatus.value !== 'free') return;

    isTransferring.value = true;
    try {
        await transferAccountOwnership({ newOwnerPublicKey: newOwnerPublicKey.value.trim() });
        isOpen.value = false;
    } catch (e) {
        // already reported with a toast: keep the dialog open
        console.error('Ownership transfer failed:', e);
    } finally {
        isTransferring.value = false;
    }
}
</script>

<template>
    <ResponsiveDialog v-model:visible="isOpen" header="Transfer ownership" :closable="!isTransferring">
        <form id="transfer-ownership-form" class="space-y-5" novalidate @submit.prevent="submit">
            <Message severity="warn" size="small">
                The account, with its balance, will belong to the new public key. This wallet will no longer be
                able to sign for it, and this cannot be undone.
            </Message>

            <div>
                <FieldNameAndDescription
                    name="New owner public key"
                    description="It must not be associated with an account yet."
                    input-id="new-owner-public-key"
                    required
                />
                <InputText
                    id="new-owner-public-key"
                    v-model="newOwnerPublicKey"
                    fluid
                    autocomplete="off"
                    autocapitalize="off"
                    spellcheck="false"
                    placeholder="Paste the public key"
                    class="font-mono text-sm"
                    :invalid="!!publicKeyError"
                    :aria-invalid="!!publicKeyError"
                    aria-describedby="new-owner-public-key-error"
                />
                <p v-if="publicKeyError" id="new-owner-public-key-error" class="mt-1 text-sm text-danger">
                    {{ publicKeyError }}
                </p>
                <p v-else-if="keyStatus === 'free'" class="mt-1 text-sm text-fg-muted">
                    This public key is not associated with any account.
                </p>
            </div>
        </form>

        <template #footer>
            <Button label="Cancel" severity="secondary" outlined :disabled="isTransferring" @click="isOpen = false" />
            <Button
                type="submit"
                form="transfer-ownership-form"
                label="Transfer ownership"
                icon="pi pi-key"
                severity="danger"
                :loading="isTransferring"
                :disabled="keyStatus !== 'free'"
            />
        </template>
    </ResponsiveDialog>
</template>
