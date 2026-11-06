import * as Tooltip from '@radix-ui/react-tooltip';

/** Ayuda contextual accesible (teclado y puntero) sobre cualquier elemento. */
const Tip = ({ label, children, side = 'top' }) => (
  <Tooltip.Provider delayDuration={250} skipDelayDuration={100}>
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side={side} sideOffset={8} className="tip-content">
          {label}
          <Tooltip.Arrow className="tip-arrow" />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  </Tooltip.Provider>
);

export default Tip;
