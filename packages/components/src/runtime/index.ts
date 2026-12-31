/**
 * Shared element bases, form helpers, token formatting, overlay positioning and motion utilities for Fluid Plasma.
 *
 * @module
 */

export {
  MAX_TOKEN_DECIMALS,
  QSR_TOKEN_STANDARD,
  ZNN_TOKEN_STANDARD,
  formatAmount,
  isNativeToken,
  shortTokenStandard,
  type AmountFormat,
} from "./amount.ts";
export { cn, type CnValue } from "./cn.ts";
export { hydrate, serializeOpenDsd, serializeShadowRoot } from "./dsd.ts";
export { emit, type EmitOptions } from "./events.ts";
export { FpChoiceControl, FpFormControl } from "./form-control.ts";
export {
  FP_DATA_COMPONENT,
  FP_DATA_PART,
  FP_DATA_STATE,
  FP_HYDRATED,
  FpBase,
  devWarn,
  type ComponentConstructor,
  type ReactiveProperty,
} from "./fp-base.ts";
export {
  checkValidity,
  internals,
  reportValidity,
  setFormValue,
  setValidity,
  toggleCustomState,
} from "./internals.ts";
export {
  createDigitRoll,
  createLiquidDropsHost,
  createVisibilityLoop,
  ensureTopLightFilter,
  getMotionSpeed,
  mountBlobSpinner,
  mountCardStack,
  mountDropPopover,
  mountLiquidButton,
  mountLiquidChips,
  mountLiquidInputGroup,
  mountLiquidOutline,
  mountLiquidProgress,
  prefersReducedMotion,
  readColorRgb,
  readTokenRgb,
  squirclePath,
  watchReducedMotion,
  watchTheme,
  type BlobSpinnerHandle,
  type BlobSpinnerOptions,
  type BlobSpinnerTone,
  type BlobSpinnerVariant,
  type CardStackHandle,
  type CardStackOptions,
  type DigitRoll,
  type DropPopoverHandle,
  type DropPopoverOptions,
  type DropPopoverVariant,
  type LiquidActionShape,
  type LiquidButtonHandle,
  type LiquidButtonOptions,
  type LiquidButtonState,
  type LiquidChip,
  type LiquidChipsHandle,
  type LiquidChipsOptions,
  type LiquidDropsHost,
  type LiquidFill,
  type LiquidInputGroupHandle,
  type LiquidInputGroupOptions,
  type LiquidInputPhase,
  type LiquidOutlineHandle,
  type LiquidOutlineOptions,
  type LiquidProgressHandle,
  type LiquidProgressOptions,
  type LiquidProgressVariant,
  type LoopTick,
  type Rgb,
  type VisibilityLoop,
} from "./motion/index.ts";
export {
  OVERLAY_SIDES,
  computeOverlayPosition,
  isOverlayPlacement,
  overlayAvailableHeight,
  parseOverlayPlacement,
  type OverlayAlign,
  type OverlayPlacement,
  type OverlayPosition,
  type OverlayPositionOptions,
  type OverlaySide,
  type ParsedPlacement,
} from "./overlay-position.ts";
export {
  createStreamingText,
  snapToGraphemeBoundary,
  type StreamingTextHandle,
  type StreamingTextOptions,
  type StreamingTextSpeed,
} from "./streaming-text.ts";
