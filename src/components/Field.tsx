export const inputClass =
  "w-full rounded-lg border border-gray-300 px-3 py-2.5 outline-none focus:border-gray-900 focus:ring-1 focus:ring-gray-900";

export function Field({
  label,
  name,
  errors,
  children,
  hint,
}: {
  label: string;
  name: string;
  errors?: string[];
  children: React.ReactNode;
  hint?: string;
}) {
  // The label wraps its control, so they are linked without ids (a form can appear several times on a page).
  return (
    <div data-field={name}>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">{label}</span>
        {children}
      </label>
      {hint && !errors?.length && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
      {errors?.map((e) => (
        <p key={e} className="mt-1 text-sm text-red-600">
          {e}
        </p>
      ))}
    </div>
  );
}
