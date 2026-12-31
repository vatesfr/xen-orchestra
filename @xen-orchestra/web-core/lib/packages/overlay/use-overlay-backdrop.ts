export function useOverlayBackdrop(handler: () => void) {
  let isPressedOnBackdrop = false

  function handleMousedown(event: MouseEvent) {
    isPressedOnBackdrop = event.target === event.currentTarget
  }

  function handleClick() {
    if (isPressedOnBackdrop) {
      handler()
    }
  }

  return { handleMousedown, handleClick }
}
