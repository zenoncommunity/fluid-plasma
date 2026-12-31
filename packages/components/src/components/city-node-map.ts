/**
 * Registers `<fp-city-node-map>` and exports the corresponding element class.
 *
 * @module
 */

import { FpIcon } from "@znn/fp-icons";
import { iconArrowsOut } from "@znn/fp-icons/icons/arrows-out.ts";
import { iconMagnifyingGlassMinus } from "@znn/fp-icons/icons/magnifying-glass-minus.ts";
import { iconMagnifyingGlassPlus } from "@znn/fp-icons/icons/magnifying-glass-plus.ts";
import { mountNodeMap, type FpNodeMapOptions, type FpNodePlace } from "../runtime/charts/geo.ts";
import { type FpChartHandle, type FpChartTooltip } from "../runtime/charts/types.ts";
import type { ReactiveProperty } from "../runtime/fp-base.ts";
import { FpBase } from "../runtime/fp-base.ts";
import { FpButtonGroup } from "./button-group.ts";
import { FpIconButton } from "./icon-button.ts";

FpIcon.provide([iconArrowsOut, iconMagnifyingGlassMinus, iconMagnifyingGlassPlus]);
FpButtonGroup.define();
FpIconButton.define();

/**
 * Natural Earth world map plotting public node counts per city as scaled
 * liquid-droplet markers that hold their visual size across zoom levels, with
 * optional country shading, pan/zoom controls and a table alternative.
 *
 * @event chart-hover - Fired when the hovered or focused city changes. `detail.key` is `<country>-<city>` or null.
 * @event chart-select - Fired when a city marker is clicked or activated. `detail.key` is `<country>-<city>`.
 */
export class FpCityNodeMap extends FpBase {
  /** Custom element name used by define(). */
  static override tagName: string = "fp-city-node-map";
  /** Reactive properties Elena observes on this element. */
  static override props: ReactiveProperty[] = [
    "label",
    "shading",
    "interactive",
    "loading",
    "error",
    "empty",
    { name: "data", reflect: false },
  ];

  /** Heading and accessible name of the map. @property */
  label: string = "Nodes by city";
  /** Lightly shades countries that host at least one node behind the markers. @property */
  shading: boolean = true;
  /** Enables pointer, drag pan and keyboard readings. @property */
  interactive: boolean = true;
  /** Shows the loading skeleton and status message. @property */
  loading: boolean = false;
  /** Non-empty text shows the error state as an alert. @property */
  error: string = "";
  /** Message shown when there are no node places. @property */
  empty: string = "No data yet";
  /** Node place records `{ country, city, latitude, longitude, count, versions }`, as an array or JSON attribute. @property */
  data: FpNodePlace[] = [];

  /** Custom tooltip formatter. */
  tooltip?: (key: string, tooltip: FpChartTooltip) => FpChartTooltip;

  #handle: FpChartHandle<FpNodePlace[], FpNodeMapOptions> | null = null;

  /** City key (`<country>-<city>`) being read, or null. */
  get activeKey(): string | null {
    return this.#handle?.activeKey ?? null;
  }

  /** Moves the active reading to the given city key, or clears it with null. */
  hover(key: string | null): void {
    this.#handle?.hover(key);
  }

  /** Initializes the component when the host enters the document. */
  override connectedCallback(): void {
    super.connectedCallback();
    this.#mount();
  }

  /** Releases resources when the host leaves the document. */
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#handle?.dispose();
    this.#handle = null;
  }

  /** Synchronizes the rendered element with its current properties. */
  override updated(): void {
    if (!this.#handle) {
      this.#mount();
      return;
    }
    this.#handle.update({ data: this.#places(), options: this.#options() });
  }

  #places(): FpNodePlace[] {
    return Array.isArray(this.data) ? this.data : [];
  }

  #options(): Partial<FpNodeMapOptions> {
    return {
      label: this.label,
      shading: this.shading,
      interactive: this.interactive,
      loading: this.loading,
      error: this.error,
      empty: this.empty,
      tooltip: this.tooltip,
    };
  }

  #mount(): void {
    if (!this.isConnected || this.#handle) return;
    this.#handle = mountNodeMap(this, "cities", this.#places(), this.#options());
  }
}

FpCityNodeMap.define();
