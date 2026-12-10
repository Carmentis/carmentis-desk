<script setup lang="ts">
import {computed, ref} from 'vue';
import {useRoute, useRouter} from 'vue-router';
import Button from 'primevue/button';
import type {MenuItem} from 'primevue/menuitem';
import {useTimeoutFn} from '@vueuse/core';
import {useToast} from 'primevue/usetoast';
import {useAppStore} from "../../../stores/appStore.ts";
import {useWalletStore} from "../../../stores/walletStore.ts";
import WalletDetailSync from "./WalletDetailSync.vue";
import WalletDetailBalanceCard from "./WalletDetailBalanceCard.vue";
import WalletDetailAccountCard from "./WalletDetailAccountCard.vue";
import WalletDetailKeysCard from "./WalletDetailKeysCard.vue";
import WalletDetailOrganizationsCard from "./WalletDetailOrganizationsCard.vue";
import WalletDetailConnectivity from "./WalletDetailConnectivity.vue";
import WalletDetailCredentials from "./credentials/WalletDetailCredentials.vue";
import WalletDetailActivity from "./activity/WalletDetailActivity.vue";
import PageHeader from "../../../components/ui/PageHeader.vue";
import NetworkBadge from "../../../components/ui/NetworkBadge.vue";
import SectionTabs from "../../../components/ui/SectionTabs.vue";
import EmptyState from "../../../components/ui/EmptyState.vue";
import SkeletonBlock from "../../../components/ui/SkeletonBlock.vue";
import ConfirmActionDialog from "../../../components/ui/ConfirmActionDialog.vue";
import WalletDetailTransferOwnershipDialog from "./WalletDetailTransferOwnershipDialog.vue";
import WalletPasswordDialog from "../../../components/wallet/WalletPasswordDialog.vue";
import {useWalletFileTransfer} from "../../../composables/useWalletFileTransfer.ts";
import {useKmsWalletDeletion} from "../../../composables/useKmsWalletDeletion.ts";
import {describeKmsError} from "../../../stores/useKmsStore.ts";
import Checkbox from 'primevue/checkbox';
import type {TabItem} from "../../../components/ui/types.ts";

const toast = useToast();
const route = useRoute();
const router = useRouter();
const {deleteWalletById, shouldDisplayOrganizations} = useAppStore();

const walletId = computed(() => Number(route.params.walletId));
const {wallet, isKmsWallet, isExportableWallet, walletKmsInfo} = useWalletStore(walletId.value);
const {deleteWalletWithKms} = useKmsWalletDeletion();

// The wallet arrives asynchronously and a missing wallet looks the same as a loading one:
// show a skeleton for a moment before concluding that it does not exist.
const hasWaited = ref(false);
useTimeoutFn(() => hasWaited.value = true, 1000);

// ---- delete (destructive: in the overflow menu, behind a confirmation naming the wallet) ----
const showDeleteDialog = ref(false);
const isDeleting = ref(false);

// ---- export (encrypted .ecw file) ----
const {exportWallet} = useWalletFileTransfer();
const showExportDialog = ref(false);
const isExporting = ref(false);
const exportError = ref('');

async function exportToFile(password: string) {
    isExporting.value = true;
    exportError.value = '';
    try {
        const path = await exportWallet(walletId.value, password);
        if (!path) return; // the user cancelled the file dialog
        showExportDialog.value = false;
        toast.add({severity: 'success', summary: 'Wallet exported', detail: path, life: 5000});
    } catch (e) {
        console.error('Failed to export wallet:', e);
        exportError.value = 'The wallet could not be exported.';
    } finally {
        isExporting.value = false;
    }
}

// ---- transfer ownership of the account ----
const showTransferOwnershipDialog = ref(false);

// the private key of a KMS wallet, or one imported as a raw private key, can't be put in a file
const menuItems = computed<MenuItem[]>(() => [
    {
        label: 'Export wallet',
        icon: 'pi pi-download',
        visible: isExportableWallet.value,
        command: () => { exportError.value = ''; showExportDialog.value = true; },
    },
    { label: 'Transfer ownership', icon: 'pi pi-key', command: () => showTransferOwnershipDialog.value = true },
    { label: 'Delete wallet', icon: 'pi pi-trash', class: 'text-danger', command: () => showDeleteDialog.value = true },
]);

// a KMS wallet is also destroyed on the KMS, unless the user wants to keep it there
const alsoDeleteOnKms = ref(true);

async function deleteWallet() {
    isDeleting.value = true;
    try {
        if (isKmsWallet.value && walletKmsInfo.value?.canAdministrate && alsoDeleteOnKms.value) {
            await deleteWalletWithKms(walletId.value);
        } else {
            await deleteWalletById(walletId.value);
        }
        toast.add({
            severity: 'success',
            summary: 'Wallet deleted',
            detail: 'Wallet deleted successfully',
            life: 3000,
        });
        await router.push('/');
    } catch (e) {
        console.error('Failed to delete wallet:', e);
        toast.add({ severity: 'error', summary: 'Wallet not deleted', detail: describeKmsError(e), life: 6000 });
    } finally {
        isDeleting.value = false;
    }
}

// ---- tabs: a single level ----
const tab = ref('overview');
const tabs = computed<TabItem[]>(() => [
    { value: 'overview', label: 'Overview', icon: 'pi-wallet' },
    { value: 'organizations', label: 'Organizations', icon: 'pi-building', hidden: !shouldDisplayOrganizations.value },
    { value: 'credentials', label: 'Credentials', icon: 'pi-id-card' },
    { value: 'activity', label: 'Activity', icon: 'pi-history' },
    { value: 'connectivity', label: 'Connectivity', icon: 'pi-server' },
]);
</script>

<template>
    <div v-if="wallet" class="space-y-6">
        <PageHeader :title="wallet.name" :menu-items="menuItems">
            <template #meta>
                <NetworkBadge :network-name="wallet.network.networkName" />
            </template>
        </PageHeader>

        <WalletDetailSync/>

        <SectionTabs
            v-model="tab"
            :tabs="tabs"
            ariaLabel="Wallet sections"
            :persist-key="`walletDetailTab:${walletId}`"
        >
            <template #default="{ active }">
                <div v-if="active === 'overview'" class="space-y-4">
                    <div class="grid gap-4 lg:grid-cols-2 lg:items-start">
                        <WalletDetailBalanceCard/>
                        <WalletDetailAccountCard/>
                    </div>
                    <WalletDetailKeysCard/>
                </div>
                <WalletDetailOrganizationsCard v-else-if="active === 'organizations'"/>
                <WalletDetailCredentials v-else-if="active === 'credentials'"/>
                <WalletDetailActivity v-else-if="active === 'activity'"/>
                <WalletDetailConnectivity v-else-if="active === 'connectivity'"/>
            </template>
        </SectionTabs>

        <WalletDetailTransferOwnershipDialog v-model:isOpen="showTransferOwnershipDialog" />

        <WalletPasswordDialog
            v-model:visible="showExportDialog"
            mode="export"
            :loading="isExporting"
            :error="exportError"
            @submit="exportToFile"
        />

        <ConfirmActionDialog
            v-model:visible="showDeleteDialog"
            title="Delete wallet"
            :item-name="wallet.name"
            message="This will also delete all its organizations, nodes and applications from this device. This action cannot be undone."
            :loading="isDeleting"
            @confirm="deleteWallet"
        >
            <div v-if="isKmsWallet && walletKmsInfo?.canAdministrate" class="flex items-start gap-3">
                <Checkbox v-model="alsoDeleteOnKms" input-id="delete-on-kms" binary :disabled="isDeleting" />
                <label for="delete-on-kms" class="text-sm">
                    <span class="block font-medium text-fg">Also destroy the wallet on the KMS</span>
                    <span class="block text-fg-muted">
                        Its private key is destroyed on {{ walletKmsInfo?.serverUrl }}. Without this, the KMS keeps
                        the wallet, but this device loses its access to it.
                    </span>
                </label>
            </div>
            <p v-else-if="isKmsWallet" class="text-sm text-fg-muted">
                This wallet was created by the KMS administrator: it stays on the KMS, only this device loses its access.
            </p>
        </ConfirmActionDialog>
    </div>

    <SkeletonBlock v-else-if="!hasWaited" :lines="4" />

    <!-- Not Found State -->
    <div v-else class="rounded-card border border-line bg-surface shadow-card">
        <EmptyState
            icon="pi-exclamation-triangle"
            title="Wallet not found"
            description="The wallet you are looking for does not exist."
        >
            <Button label="Back to wallets" icon="pi pi-home" @click="router.push('/')" />
        </EmptyState>
    </div>
</template>
