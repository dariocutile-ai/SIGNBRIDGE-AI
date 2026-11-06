import { useCallback, useState } from 'react';

/** Estado de un modal que se desmonta tras su animación de salida (200 ms). */
export const useClosableModal = (onClose) => {
  const [open, setOpen] = useState(true);
  const requestClose = useCallback(() => {
    setOpen(false);
    window.setTimeout(onClose, 200);
  }, [onClose]);
  return { open, requestClose };
};
