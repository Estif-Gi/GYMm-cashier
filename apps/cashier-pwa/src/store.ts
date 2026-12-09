import { create } from "zustand";
import type { CashierGym, GymAffiliation } from "./domain";

interface CashierAppState {
  selectedGymId: string | null;
  gym: CashierGym | null;
  eligibleGyms: GymAffiliation[];
  gymGeneration: number;
  paymentDirty: boolean;
  pendingGymSwitchId: string | null;
  cameraStopHandler: (() => void) | null;

  setEligibleGyms: (gyms: GymAffiliation[]) => void;
  setSelectedGym: (gymId: string | null, gym: CashierGym | null) => void;
  setPaymentDirty: (dirty: boolean) => void;
  setCameraStopHandler: (handler: (() => void) | null) => void;
  stopCamera: () => void;
  requestGymSwitch: (targetGymId: string) => boolean;
  cancelGymSwitch: () => void;
  confirmGymSwitch: () => string | null;
  clearGymState: () => void;
}

export const useCashierStore = create<CashierAppState>((set, get) => ({
  selectedGymId: null,
  gym: null,
  eligibleGyms: [],
  gymGeneration: 0,
  paymentDirty: false,
  pendingGymSwitchId: null,
  cameraStopHandler: null,

  setEligibleGyms: (eligibleGyms) => set({ eligibleGyms }),

  setSelectedGym: (selectedGymId, gym) =>
    set((s) => ({
      selectedGymId,
      gym,
      gymGeneration: s.gymGeneration + 1,
      paymentDirty: false,
      pendingGymSwitchId: null,
    })),

  setPaymentDirty: (paymentDirty) => set({ paymentDirty }),

  setCameraStopHandler: (cameraStopHandler) => set({ cameraStopHandler }),

  stopCamera: () => {
    const handler = get().cameraStopHandler;
    if (handler) {
      try {
        handler();
      } catch {
        // Ignore camera cleanup errors
      }
    }
  },

  requestGymSwitch: (targetGymId) => {
    const { selectedGymId, paymentDirty, stopCamera } = get();
    if (targetGymId === selectedGymId) return false;
    stopCamera();
    if (paymentDirty) {
      set({ pendingGymSwitchId: targetGymId });
      return false;
    }
    return true;
  },

  cancelGymSwitch: () => set({ pendingGymSwitchId: null }),

  confirmGymSwitch: () => {
    const target = get().pendingGymSwitchId;
    set({ pendingGymSwitchId: null, paymentDirty: false });
    return target;
  },

  clearGymState: () => {
    get().stopCamera();
    set((s) => ({
      selectedGymId: null,
      gym: null,
      eligibleGyms: [],
      gymGeneration: s.gymGeneration + 1,
      paymentDirty: false,
      pendingGymSwitchId: null,
    }));
  },
}));
