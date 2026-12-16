import { useHousehold } from "@/data/household";
import { GROUP_ORDER } from "@/lib/categories";
import { Chevron, usePulse } from "./motion";

/** The category list; the box pulses once when a category is picked, so the choice is seen to land. */
export function CategoryPicker({
  value,
  onChange,
  allowNone = true,
  placeholder,
  id,
}: {
  value: string | null;
  onChange: (categoryId: string | null) => void;
  allowNone?: boolean;
  placeholder?: string;
  id?: string;
}) {
  const { categories, groupLabels } = useHousehold();
  const [pulse, fire] = usePulse();

  return (
    <div className="relative">
      <select
        id={id}
        className={`input appearance-none pr-10 ${value == null ? "text-tinta/50 dark:text-creme/50" : ""} ${pulse}`}
        value={value ?? ""}
        onChange={(e) => {
          onChange(e.target.value || null);
          fire();
        }}
      >
        {allowNone ? (
          <option value="">Sem categoria</option>
        ) : (
          value == null && (
            <option value="" disabled>
              {placeholder ?? "Escolher categoria…"}
            </option>
          )
        )}
        {GROUP_ORDER.map((grp) => {
          const inGroup = categories.filter((c) => c.grp === grp);
          if (inGroup.length === 0) return null;
          return (
            <optgroup key={grp} label={groupLabels[grp]}>
              {inGroup.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          );
        })}
      </select>
      <Chevron
        open={false}
        className="pointer-events-none absolute right-4 top-1/2 -mt-2 w-4 h-4 text-tinta/50 dark:text-creme/50"
      />
    </div>
  );
}
