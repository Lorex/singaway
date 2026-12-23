import { useLayoutEffect, useRef } from 'react';

/** Close while the dialog is still mounted so the browser restores the opener's focus. */
export function useModal() {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return dialog;
}
