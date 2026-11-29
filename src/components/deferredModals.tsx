// Copyright the original author or authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ComponentType,
} from 'react';

import {
  changelogModalStore,
  inputModalsStore,
  type ChangelogModule,
  type DeferredModuleStore,
  type InputModalsModule,
} from '../utils/deferredModules';
import ModalLoadingDialog, { type DialogTransitionSlotProps } from './ui/ModalLoadingDialog';

const SKIP_ENTER_TRANSITION_SLOT_PROPS: DialogTransitionSlotProps = {
  transition: { appear: false },
  backdrop: { slotProps: { transition: { appear: false } } },
};

interface ModalProps {
  open: boolean;
  onClose: () => void;
  transitionSlotProps?: DialogTransitionSlotProps | undefined;
}

/**
 * Wraps a deferred modal module without `React.lazy` + `Suspense`:
 * - When the module has already finished background-loading, renders the real
 *   dialog synchronously on the click render so zero loading UI appears.
 * - While still downloading, avoids React's 300 ms `FALLBACK_THROTTLE_MS` so
 *   fast fetches swap in before `ModalLoadingDialog`'s 150 ms spinner delay.
 * - When `ModalLoadingDialog` actually appeared, passes `transitionSlotProps`
 *   so the real dialog replaces it at `opacity: 1` without a backdrop flash.
 */
function createDeferredModal<TModule, P extends ModalProps>(
  store: DeferredModuleStore<TModule>,
  selectComponent: (mod: TModule) => ComponentType<P>,
  loadingAriaLabel: string,
  dialogMaxWidth: 'sm' | 'md' | number,
  displayName: string,
): ComponentType<P> {
  function DeferredModal(props: P) {
    const mod = useSyncExternalStore(store.subscribe, store.getSnapshot);
    const [loadingWasShown, setLoadingWasShown] = useState(false);
    const handleLoadingShown = useCallback(() => setLoadingWasShown(true), []);

    useEffect(() => {
      if (props.open && !mod) {
        store.request();
      } else if (!props.open && !mod && loadingWasShown) {
        setLoadingWasShown(false);
      }
    }, [props.open, mod, loadingWasShown]);

    if (!mod) {
      return props.open ? (
        <ModalLoadingDialog
          onClose={props.onClose}
          ariaLabel={loadingAriaLabel}
          maxWidth={dialogMaxWidth}
          onShown={handleLoadingShown}
        />
      ) : null;
    }

    const Modal = selectComponent(mod);
    return (
      <Modal
        {...props}
        transitionSlotProps={loadingWasShown ? SKIP_ENTER_TRANSITION_SLOT_PROPS : undefined}
      />
    );
  }

  DeferredModal.displayName = displayName;
  return DeferredModal;
}

function createDeferredInputModal<K extends keyof InputModalsModule>(
  exportName: K,
  loadingAriaLabel: string,
  dialogMaxWidth: 'sm' | 'md' | number,
) {
  return createDeferredModal<InputModalsModule, ComponentProps<InputModalsModule[K]>>(
    inputModalsStore,
    mod => mod[exportName] as ComponentType<ComponentProps<InputModalsModule[K]>>,
    loadingAriaLabel,
    dialogMaxWidth,
    exportName,
  );
}

export const AdditionalDeductionsModal = createDeferredInputModal(
  'AdditionalDeductionsModal',
  'Loading additional deductions dialog',
  'sm',
);

export const DependentsModal = createDeferredInputModal(
  'DependentsModal',
  'Loading dependents dialog',
  'md',
);

export const IncomeDetailsModal = createDeferredInputModal(
  'IncomeDetailsModal',
  'Loading income details dialog',
  'sm',
);

export const ChangelogModal = createDeferredModal<
  ChangelogModule,
  ComponentProps<ChangelogModule['default']>
>(changelogModalStore, mod => mod.default, 'Loading changelog', 720, 'ChangelogModal');
