import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

export type FilterField =
  | { kind: "select"; name: string; label: string; value?: string; options: { value: string; label: string }[] }
  | { kind: "text"; name: string; label: string; value?: string; placeholder?: string };

/** GET form: filters live in the URL, so lists are shareable and work without JavaScript. */
export function FilterBar({ action, fields, hidden }: { action: string; fields: FilterField[]; hidden?: Record<string, string | undefined> }) {
  return (
    <form action={action} method="get" role="search" className="flex flex-wrap items-end gap-gutter-sm rounded-sm border border-border bg-surface-low p-gutter-sm">
      {Object.entries(hidden ?? {}).map(([name, value]) => (value ? <input key={name} type="hidden" name={name} value={value} /> : null))}
      {fields.map((field) => (
        <div key={field.name} className="flex min-w-36 flex-1 flex-col gap-gutter-xs sm:flex-none">
          <Label htmlFor={`filter-${field.name}`} className="font-label text-label-md text-on-surface-variant">
            {field.label}
          </Label>
          {field.kind === "select" ? (
            <NativeSelect id={`filter-${field.name}`} name={field.name} defaultValue={field.value ?? ""} className="w-full [&_select]:h-9 [&_select]:rounded-sm [&_select]:bg-surface-lowest">
              <NativeSelectOption value="">すべて</NativeSelectOption>
              {field.options.map((option) => (
                <NativeSelectOption key={option.value} value={option.value}>
                  {option.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          ) : (
            <Input
              id={`filter-${field.name}`}
              name={field.name}
              defaultValue={field.value}
              placeholder={field.placeholder}
              className="h-9 rounded-sm bg-surface-lowest sm:w-60"
            />
          )}
        </div>
      ))}
      <Button type="submit" className="h-9">
        絞り込む
      </Button>
    </form>
  );
}

/** First value of a search param, ignoring arrays and empty strings. */
export function param(value: string | string[] | undefined): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  return first ? first : undefined;
}
