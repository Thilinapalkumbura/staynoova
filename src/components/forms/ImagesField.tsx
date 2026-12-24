import { Field, inputClass } from "../Field";

/** Photo upload + image URL list. Server reads "imageFiles" and "images". */
export function ImagesField({
  defaultUrls,
  errors,
  single = false,
  label = "Photos",
}: {
  defaultUrls: string;
  errors?: string[];
  single?: boolean;
  label?: string;
}) {
  const current = defaultUrls.split("\n").filter(Boolean);
  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">{label}</p>
      {current.length > 0 && (
        <div className="flex gap-2 overflow-x-auto">
          {current.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src + i} src={src} alt="" className="h-16 w-24 shrink-0 rounded-lg bg-gray-100 object-cover" />
          ))}
        </div>
      )}
      <Field
        label={single ? "Upload a photo" : "Upload photos"}
        name="imageFiles"
        errors={errors}
        hint={`JPG, PNG, WebP or GIF, up to 5 MB${single ? "" : " each"}.${single ? " Replaces the current image." : " Added after the URLs below."}`}
      >
        <input
          id="imageFiles"
          name="imageFiles"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple={!single}
          className="block w-full text-sm file:mr-4 file:rounded-lg file:border-0 file:bg-gray-900 file:px-4 file:py-2 file:font-semibold file:text-white hover:file:bg-black"
        />
      </Field>
      <Field
        label={single ? "…or image URL" : "Image URLs"}
        name="images"
        hint={single ? undefined : "One per line. The first image is the cover photo. Delete a line to remove that photo."}
      >
        {single ? (
          <input id="images" name="images" defaultValue={defaultUrls} className={inputClass} placeholder="https://…" />
        ) : (
          <textarea id="images" name="images" rows={4} defaultValue={defaultUrls} className={`${inputClass} font-mono text-xs`} placeholder="https://…" />
        )}
      </Field>
    </div>
  );
}
