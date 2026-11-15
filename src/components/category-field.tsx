import { Field, inputClass } from "@/components/ui";
import type { CategoryRow } from "@/lib/data/expenses";

/**
 * A writable combobox: the existing categories are suggestions, and a
 * new name is saved as a category when the form is submitted.
 */
export function CategoryField({
  categories,
  defaultValue,
  id = "categoryName",
  listId = "expense-categories",
  label = "Category",
  hint = "Pick one or type a new name. A new name is saved for next time.",
}: {
  categories: CategoryRow[];
  defaultValue?: string;
  id?: string;
  listId?: string;
  label?: string;
  hint?: string;
}) {
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <input
        id={id}
        name="categoryName"
        list={listId}
        defaultValue={defaultValue}
        required
        autoComplete="off"
        placeholder="Kiryana Purchase"
        className={inputClass}
      />
      <datalist id={listId}>
        {categories.map((category) => (
          <option key={category.id} value={category.name} />
        ))}
      </datalist>
    </Field>
  );
}
