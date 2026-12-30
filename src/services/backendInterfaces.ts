/**
 * Backend-ready service interfaces for future FastAPI / external integrations.
 * Unsupported capabilities remain explicitly marked unavailable until connected.
 */

export interface BackendServiceStatus<T> {
  available: boolean;
  reason?: string;
  data?: T;
}

export interface ReminderSyncService {
  syncReminders(accountId: string): Promise<BackendServiceStatus<number>>;
}

export interface PushNotificationService {
  schedulePush(
    accountId: string,
    title: string,
    dueAtIso: string
  ): Promise<BackendServiceStatus<string>>;
}

export interface VerifiedMedicineInfoService {
  fetchVerifiedRecord(query: string): Promise<BackendServiceStatus<unknown>>;
}

export interface PharmacyInventoryService {
  checkLocalStock(
    medicineName: string,
    cityOrPin: string
  ): Promise<BackendServiceStatus<unknown>>;
}

export interface PriceComparisonService {
  compareAuthorizedPrices(
    medicineName: string
  ): Promise<BackendServiceStatus<unknown>>;
}

export interface OrderIntegrationService {
  createVerifiedCheckoutSession(): Promise<BackendServiceStatus<never>>;
}

export const unavailableBackendServices = {
  reminderSync: {
    async syncReminders(): Promise<BackendServiceStatus<number>> {
      return {
        available: false,
        reason: 'Cloud reminder sync requires FastAPI + database backend connection.',
      };
    },
  } satisfies ReminderSyncService,
  pushNotifications: {
    async schedulePush(): Promise<BackendServiceStatus<string>> {
      return {
        available: false,
        reason:
          'Background push notifications when the browser is closed require a backend Web Push service.',
      };
    },
  } satisfies PushNotificationService,
  pharmacyInventory: {
    async checkLocalStock(): Promise<BackendServiceStatus<unknown>> {
      return {
        available: false,
        reason: 'Live pharmacy inventory is unavailable. Contact pharmacy to confirm availability.',
      };
    },
  } satisfies PharmacyInventoryService,
  priceComparison: {
    async compareAuthorizedPrices(): Promise<BackendServiceStatus<unknown>> {
      return {
        available: false,
        reason: 'Live pharmacy price feeds are not connected.',
      };
    },
  } satisfies PriceComparisonService,
};
