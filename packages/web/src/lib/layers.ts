/**
 * Named z-index layers of the shared stacking order (S9, docs/DESIGN_SYSTEM.md 3).
 * Components select a layer from this table instead of inventing ad-hoc z-index values.
 */
export const LAYER = {
  base: 0,
  overlay: 10,
  chrome: 20,
  floating: 30,
  drawer: 40,
  popover: 45,
  modal: 50,
  toast: 60,
} as const;
