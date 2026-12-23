/**
 * Fixed app-wide background: warm ivory gradient + the Bat & Ball artwork
 * as a faint repeating pattern under a soft veil. Purely decorative —
 * pointer-events none, z-index -1, animation disabled under
 * prefers-reduced-motion. Mounted once per layout shell.
 */
export function AppBackground() {
  return (
    <div className="app-bg" aria-hidden="true">
      <div className="app-bg__pattern" />
      <div className="app-bg__veil" />
    </div>
  )
}
