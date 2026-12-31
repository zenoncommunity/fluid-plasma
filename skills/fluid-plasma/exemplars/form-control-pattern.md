# Exemplar: production form control pattern

Source: `packages/components/src/components/checkbox.ts` (shipped). Read the
full file when implementing a form control; this excerpt shows the decisions
worth copying.

```ts
export class FpCheckbox extends FpBase {
  static override tagName = "fp-checkbox";
  static override props = ["checked", "indeterminate", "disabled", "required", "value", "label"];

  override updated(): void {
    // One sync point per render: states, form value, and validity together.
    syncBinaryFormControl(this, {
      checked: this.checked,
      disabled: this.disabled,
      indeterminate: this.indeterminate,
      required: this.required,
      value: this.value,
      anchor: this.element ?? undefined,
    });
  }
}
```

Why it is good:

- Single render-sync funnel (`syncBinaryFormControl`) keeps `:state(...)`
  custom states, `setFormValue`, and `setValidity` consistent — no drift
  between visual state and form state.
- `anchor` passes the visible control to `setValidity` so browser
  validation UI points at the right element.
- All styling binds `var(--fp-*, fallback)`; the checked fill uses
  `var(--fp-color-accent-default, var(--fp-accent, currentColor))` —
  semantic hook first, emitted token fallback, currentColor last resort.

Anti-exemplar (what not to do): setting `aria-checked` ad hoc in event
handlers, or writing `background: #006a05` because "it matches the accent".
Both drifted in review rounds; the funnel + token binding prevent it.
