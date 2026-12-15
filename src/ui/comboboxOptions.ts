import { isValidElement, type ReactNode } from 'react';

export function optionText(label: ReactNode): string {
  if (typeof label === 'string' || typeof label === 'number') return String(label);
  if (Array.isArray(label)) return label.map(optionText).join(' ');
  if (isValidElement<{ children?: ReactNode }>(label)) return optionText(label.props.children);
  return '';
}

export type ComboboxFilterOption = {
  label: string;
  value: string;
};

/** Headless UI registers and sorts each mounted option. On large collections,
 * mount just the rows in view without dropping any values from keyboard search.
 * Keep grouped headers outside options and preserve their reading order. */
export function virtualChoices<T extends { value: string; disabled?: boolean; group?: string }>(
  options: readonly T[],
  visible: readonly T[],
) {
  // An empty result must still update the virtual collection. Dropping the
  // prop leaves the preceding option active for Enter or Tab in Headless UI.
  if (options.length < 256 || options.some((option) => option.group)) return;
  // The virtualizer can request rows from the preceding query for one render
  // while updating its scroll position. Keep those labels available.
  const byValue = new Map(options.map((option) => [option.value, option]));
  return {
    config: {
      options: visible.map((option) => option.value),
      disabled: (value: string) => Boolean(byValue.get(value)?.disabled),
    },
    row: (value: string) => byValue.get(value) ?? { value, label: value, disabled: true },
  };
}

export function groupedChoices<T extends { group?: string }>(options: readonly T[]) {
  const groups: Array<{ group?: string; options: T[] }> = [];
  for (const option of options) {
    const current = groups[groups.length - 1];
    if (current && current.group === option.group) current.options.push(option);
    else groups.push({ group: option.group, options: [option] });
  }
  return groups;
}

// The runtime can replace a menu while it is open. Only a visible, enabled
// row may change. Leave every other saved multi-selection untouched.
export function selectableChange(
  visible: readonly { value: string; disabled?: boolean }[],
  selected: readonly string[],
  next: string | string[],
) {
  const value = Array.isArray(next)
    ? (next.find((key) => !selected.includes(key)) ?? selected.find((key) => !next.includes(key)))
    : next;
  return visible.some((option) => option.value === value && !option.disabled);
}

export function visibleModiffComboboxOptions<T extends ComboboxFilterOption>(
  options: readonly T[],
  query: string,
  selectedValues: readonly string[],
  multiple: boolean,
  editing = false,
) {
  const normalizedQuery = query.trim().toLowerCase();
  const selectedLabel =
    !multiple && selectedValues[0]
      ? (options.find((option) => option.value === selectedValues[0])?.label ?? selectedValues[0])
      : '';
  // Free-form fields persist each keystroke. Their query can equal the selected
  // value while the user is still typing; reopening every option lets Tab
  // silently commit the first unrelated model instead of the entered repository.
  const queryIsSelectedValue = !editing && !multiple && normalizedQuery === selectedLabel.trim().toLowerCase();
  return normalizedQuery && !queryIsSelectedValue
    ? options.filter((option) => option.label.toLowerCase().includes(normalizedQuery))
    : options;
}
